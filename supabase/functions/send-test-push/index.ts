import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { getVapidConfig, sendPushToUserDevices } from '../_shared/pushHelper.ts';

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
  const authHeader = req.headers.get('Authorization') ?? '';

  if (!supabaseUrl || !serviceRoleKey || !anonKey) {
    return jsonResponse({ error: 'Server misconfigured' }, 500);
  }

  if (!authHeader.startsWith('Bearer ')) {
    return jsonResponse({ error: 'Missing Authorization header' }, 401);
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: userData, error: userErr } = await userClient.auth.getUser();
  if (userErr || !userData.user) {
    return jsonResponse({ error: 'Invalid or expired session' }, 401);
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const vapid = getVapidConfig();
  const result = await sendPushToUserDevices(
    adminClient,
    userData.user.id,
    {
      type: 'test',
      title: 'Sticknotes Test Push',
      body: 'Hey bro, Sticknotes push notifications are working on this device!',
      tag: 'sticknotes-test',
      url: '/',
    },
    vapid,
  );

  if (result.sent === 0 && result.failed === 0 && result.removed === 0) {
    return jsonResponse(
      {
        ok: false,
        error: 'No subscribed devices found. Click "Enable Notifications" on this device first.',
        ...result,
      },
      400,
    );
  }

  return jsonResponse({ ok: result.sent > 0, ...result });
});
