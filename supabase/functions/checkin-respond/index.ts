import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';

interface RespondBody {
  checkinId?: string;
  actionToken?: string;
  answer?: 'done' | 'not_yet' | 'skip';
  snoozeUntil?: string;
  skipReason?: string;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';

  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse({ error: 'Server misconfigured' }, 500);
  }

  let body: RespondBody;
  try {
    body = (await req.json()) as RespondBody;
  } catch {
    return jsonResponse({ error: 'Invalid JSON payload' }, 400);
  }

  const { checkinId, actionToken, answer, snoozeUntil, skipReason } = body;
  if (!checkinId || !answer || !['done', 'not_yet', 'skip'].includes(answer)) {
    return jsonResponse({ error: 'checkinId and valid answer are required' }, 400);
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Authenticate either via Bearer JWT (app UI) or per-checkin actionToken (Service Worker notification button)
  let authedUserId: string | null = null;
  const authHeader = req.headers.get('Authorization');
  if (authHeader?.startsWith('Bearer ') && anonKey) {
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: userData } = await userClient.auth.getUser();
    authedUserId = userData.user?.id ?? null;
  }

  const { data: checkin, error: fetchErr } = await adminClient
    .from('checkins')
    .select('id, user_id, note_id, status, action_token')
    .eq('id', checkinId)
    .maybeSingle();

  if (fetchErr || !checkin) {
    return jsonResponse({ error: 'Check-in not found' }, 404);
  }

  const jwtAuthorized = authedUserId !== null && authedUserId === checkin.user_id;
  const tokenAuthorized = Boolean(actionToken && actionToken === checkin.action_token);

  if (!jwtAuthorized && !tokenAuthorized) {
    return jsonResponse({ error: 'Unauthorized' }, 401);
  }

  const nowIso = new Date().toISOString();

  if (answer === 'done') {
    const { error: updErr } = await adminClient
      .from('checkins')
      .update({
        status: 'done',
        next_checkin_at: null,
        snooze_until: null,
        skip_reason: null,
        resolved_at: nowIso,
        processing_at: null,
      })
      .eq('id', checkin.id);

    if (updErr) {
      return jsonResponse({ error: updErr.message }, 500);
    }

    // Mark non-repeating note done automatically when user confirms completion
    if (checkin.note_id) {
      const { data: note } = await adminClient
        .from('notes')
        .select('id, repeat_type')
        .eq('id', checkin.note_id)
        .maybeSingle();

      if (note && note.repeat_type === 'none') {
        await adminClient
          .from('notes')
          .update({ is_done: true, done_at: nowIso })
          .eq('id', note.id);
      }
    }

    return jsonResponse({ ok: true, status: 'done' });
  }

  if (answer === 'not_yet') {
    if (!snoozeUntil || Number.isNaN(new Date(snoozeUntil).getTime())) {
      return jsonResponse({ error: 'Valid snoozeUntil timestamp is required for Not yet' }, 400);
    }
    const targetIso = new Date(snoozeUntil).toISOString();
    const { error: updErr } = await adminClient
      .from('checkins')
      .update({
        status: 'snoozed',
        snooze_until: targetIso,
        next_checkin_at: targetIso,
        nudge_count: 0,
        resolved_at: null,
        processing_at: null,
      })
      .eq('id', checkin.id);

    if (updErr) {
      return jsonResponse({ error: updErr.message }, 500);
    }

    return jsonResponse({ ok: true, status: 'snoozed', snoozeUntil: targetIso });
  }

  // answer === 'skip'
  const cleanedReason = (skipReason ?? '').trim();
  if (!cleanedReason) {
    return jsonResponse({ error: 'Please tell me why you are skipping this task' }, 400);
  }

  const { error: updErr } = await adminClient
    .from('checkins')
    .update({
      status: 'skipped',
      skip_reason: cleanedReason,
      next_checkin_at: null,
      snooze_until: null,
      resolved_at: nowIso,
      processing_at: null,
    })
    .eq('id', checkin.id);

  if (updErr) {
    return jsonResponse({ error: updErr.message }, 500);
  }

  return jsonResponse({ ok: true, status: 'skipped' });
});
