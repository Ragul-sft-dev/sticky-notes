import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { getVapidConfig, sendPushToUserDevices } from '../_shared/pushHelper.ts';

const NUDGE_INTERVAL_MS = 30 * 60 * 1000; // 30 minutes between check-in & nudges

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function computeNextRepeatIso(currentReminderIso: string, repeatType: 'daily' | 'weekly', nowMs: number): string {
  const stepMs = repeatType === 'daily' ? 24 * 60 * 60 * 1000 : 7 * 24 * 60 * 60 * 1000;
  let nextMs = new Date(currentReminderIso).getTime() + stepMs;
  // Advance past nowMs if the database/cron had been paused so we don't fire stale backlog repeats
  while (nextMs <= nowMs) {
    nextMs += stepMs;
  }
  return new Date(nextMs).toISOString();
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  const expectedSecret = Deno.env.get('CRON_SECRET') ?? '';
  const providedSecret = req.headers.get('x-cron-secret') ?? '';
  if (!expectedSecret || !timingSafeEqual(providedSecret, expectedSecret)) {
    return jsonResponse({ error: 'Unauthorized' }, 401);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse({ error: 'Missing Supabase service configuration' }, 500);
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const vapid = getVapidConfig();
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const lockStaleBeforeIso = new Date(nowMs - 2 * 60 * 1000).toISOString();

  let remindersSent = 0;
  let checkinsSent = 0;
  let nudgesSent = 0;
  let markedUnanswered = 0;

  // 1. Dispatch due sticky-note reminders
  const { data: candidateNotes, error: notesErr } = await adminClient
    .from('notes')
    .select('id, user_id, title, color, reminder_at, reminder_dispatched_at, repeat_type, checkin_delay_minutes')
    .eq('is_done', false)
    .not('reminder_at', 'is', null)
    .lte('reminder_at', nowIso)
    .order('reminder_at', { ascending: true })
    .limit(50);

  if (notesErr) {
    return jsonResponse({ error: `Notes query failed: ${notesErr.message}` }, 500);
  }

  for (const note of candidateNotes ?? []) {
    if (
      note.reminder_dispatched_at &&
      new Date(note.reminder_dispatched_at).getTime() >= new Date(note.reminder_at).getTime()
    ) {
      continue;
    }

    const updatePayload: Record<string, unknown> = {
      reminder_dispatched_at: note.reminder_at,
    };

    if (note.repeat_type === 'daily' || note.repeat_type === 'weekly') {
      updatePayload.reminder_at = computeNextRepeatIso(note.reminder_at, note.repeat_type, nowMs);
    }

    // Optimistic claim so concurrent cron runs never double-dispatch the same reminder timestamp
    let claimQuery = adminClient
      .from('notes')
      .update(updatePayload)
      .eq('id', note.id)
      .eq('is_done', false)
      .eq('reminder_at', note.reminder_at);

    if (note.reminder_dispatched_at === null) {
      claimQuery = claimQuery.is('reminder_dispatched_at', null);
    } else {
      claimQuery = claimQuery.eq('reminder_dispatched_at', note.reminder_dispatched_at);
    }

    const { data: claimedNote, error: claimErr } = await claimQuery.select('id').maybeSingle();
    if (claimErr || !claimedNote) {
      continue;
    }

    const delayMinutes = Number(note.checkin_delay_minutes ?? 60);
    const nextCheckinIso = new Date(nowMs + delayMinutes * 60 * 1000).toISOString();

    const { data: createdCheckin, error: checkinErr } = await adminClient
      .from('checkins')
      .insert({
        user_id: note.user_id,
        note_id: note.id,
        task_title: note.title,
        note_color: note.color,
        scheduled_for: note.reminder_at,
        reminder_sent_at: nowIso,
        next_checkin_at: nextCheckinIso,
        nudge_count: 0,
        status: 'waiting_checkin',
      })
      .select('id')
      .single();

    if (checkinErr || !createdCheckin) {
      continue;
    }

    await sendPushToUserDevices(
      adminClient,
      note.user_id,
      {
        type: 'reminder',
        title: 'Sticknotes',
        body: `Hey bro, time for: ${note.title}`,
        tag: `reminder-${createdCheckin.id}`,
        noteId: note.id,
        checkinId: createdCheckin.id,
        url: `/?note=${note.id}`,
      },
      vapid,
    );

    remindersSent += 1;
  }

  // 2. Process due check-ins, nudges (up to 2), and unanswered expirations
  const { data: dueCheckins, error: dueErr } = await adminClient
    .from('checkins')
    .select('id, user_id, note_id, task_title, status, nudge_count, action_token, next_checkin_at, processing_at')
    .in('status', ['waiting_checkin', 'nudged', 'snoozed'])
    .not('next_checkin_at', 'is', null)
    .lte('next_checkin_at', nowIso)
    .or(`processing_at.is.null,processing_at.lt.${lockStaleBeforeIso}`)
    .order('next_checkin_at', { ascending: true })
    .limit(50);

  if (dueErr) {
    return jsonResponse({ error: `Checkins query failed: ${dueErr.message}` }, 500);
  }

  for (const checkin of dueCheckins ?? []) {
    // Claim row atomically
    let claimCheckin = adminClient
      .from('checkins')
      .update({ processing_at: nowIso })
      .eq('id', checkin.id)
      .eq('status', checkin.status)
      .eq('nudge_count', checkin.nudge_count);

    if (checkin.processing_at === null) {
      claimCheckin = claimCheckin.is('processing_at', null);
    } else {
      claimCheckin = claimCheckin.eq('processing_at', checkin.processing_at);
    }

    const { data: claimed, error: lockErr } = await claimCheckin.select('id').maybeSingle();
    if (lockErr || !claimed) {
      continue;
    }

    if (checkin.status === 'waiting_checkin' || checkin.status === 'snoozed') {
      await sendPushToUserDevices(
        adminClient,
        checkin.user_id,
        {
          type: 'checkin',
          title: 'Sticknotes Check-in',
          body: `Be honest, did you really complete ${checkin.task_title}? Don't cheat me, it's all for your future, bro.`,
          tag: `checkin-${checkin.id}`,
          checkinId: checkin.id,
          actionToken: checkin.action_token,
          taskTitle: checkin.task_title,
          respondUrl: `${supabaseUrl.replace(/\/$/, '')}/functions/v1/checkin-respond`,
          url: `/?checkin=${checkin.id}`,
        },
        vapid,
      );

      await adminClient
        .from('checkins')
        .update({
          status: 'nudged',
          checkin_sent_at: nowIso,
          nudge_count: 0,
          next_checkin_at: new Date(nowMs + NUDGE_INTERVAL_MS).toISOString(),
          processing_at: null,
        })
        .eq('id', checkin.id);

      checkinsSent += 1;
    } else if (checkin.status === 'nudged' && checkin.nudge_count < 2) {
      const nextNudge = checkin.nudge_count + 1;
      await sendPushToUserDevices(
        adminClient,
        checkin.user_id,
        {
          type: 'checkin',
          title: nextNudge === 2 ? 'Sticknotes · Final Nudge (2/2)' : 'Sticknotes · Nudge (1/2)',
          body: `Be honest, did you really complete ${checkin.task_title}? Don't cheat me, it's all for your future, bro.`,
          tag: `checkin-${checkin.id}`,
          checkinId: checkin.id,
          actionToken: checkin.action_token,
          taskTitle: checkin.task_title,
          nudgeNumber: nextNudge,
          respondUrl: `${supabaseUrl.replace(/\/$/, '')}/functions/v1/checkin-respond`,
          url: `/?checkin=${checkin.id}`,
        },
        vapid,
      );

      await adminClient
        .from('checkins')
        .update({
          nudge_count: nextNudge,
          next_checkin_at: new Date(nowMs + NUDGE_INTERVAL_MS).toISOString(),
          processing_at: null,
        })
        .eq('id', checkin.id);

      nudgesSent += 1;
    } else if (checkin.status === 'nudged' && checkin.nudge_count >= 2) {
      await adminClient
        .from('checkins')
        .update({
          status: 'unanswered',
          next_checkin_at: null,
          resolved_at: nowIso,
          processing_at: null,
        })
        .eq('id', checkin.id);

      markedUnanswered += 1;
    }
  }

  return jsonResponse({
    ok: true,
    processedAt: nowIso,
    remindersSent,
    checkinsSent,
    nudgesSent,
    markedUnanswered,
  });
});
