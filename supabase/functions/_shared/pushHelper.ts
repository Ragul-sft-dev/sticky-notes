import { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import {
  buildPushPayload,
  type PushSubscription,
  type VapidKeys,
} from 'npm:@block65/webcrypto-web-push@2.0.0';

export interface StoredSubscription {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  device_label: string;
}

export function getVapidConfig(): VapidKeys {
  const publicKey = (Deno.env.get('VAPID_PUBLIC_KEY') ?? '').trim();
  const privateKey = (Deno.env.get('VAPID_PRIVATE_KEY') ?? '').trim();
  const subject = (Deno.env.get('VAPID_SUBJECT') || 'mailto:sticknotes@example.com').trim();

  if (!publicKey || !privateKey) {
    throw new Error('Missing VAPID_PUBLIC_KEY or VAPID_PRIVATE_KEY secret');
  }

  return { subject, publicKey, privateKey };
}

export async function sendPushToUserDevices(
  adminClient: SupabaseClient,
  userId: string,
  payload: Record<string, string | number | boolean | null>,
  vapid: VapidKeys,
): Promise<{ sent: number; failed: number; removed: number; errors: string[] }> {
  const { data: subs, error } = await adminClient
    .from('push_subscriptions')
    .select('id, endpoint, p256dh, auth, device_label')
    .eq('user_id', userId);

  if (error) {
    throw new Error(`Failed to load push subscriptions: ${error.message}`);
  }

  const list = (subs ?? []) as StoredSubscription[];
  let sent = 0;
  let failed = 0;
  let removed = 0;
  const errors: string[] = [];

  for (const sub of list) {
    try {
      const subscription: PushSubscription = {
        endpoint: sub.endpoint,
        expirationTime: null,
        keys: { p256dh: sub.p256dh, auth: sub.auth },
      };

      const requestInit = await buildPushPayload(
        {
          data: payload,
          options: { ttl: 86400, urgency: 'high' },
        },
        subscription,
        vapid,
      );

      const response = await fetch(subscription.endpoint, requestInit);

      if (response.ok) {
        sent += 1;
        await adminClient
          .from('push_subscriptions')
          .update({ last_success_at: new Date().toISOString() })
          .eq('id', sub.id);
      } else if (response.status === 404 || response.status === 410) {
        removed += 1;
        await adminClient.from('push_subscriptions').delete().eq('id', sub.id);
      } else {
        failed += 1;
        const errText = await response.text().catch(() => '');
        errors.push(`${sub.device_label}: HTTP ${response.status} ${errText}`.trim());
      }
    } catch (err) {
      failed += 1;
      const msg = err instanceof Error ? err.message : String(err);
      errors.push(`${sub.device_label}: ${msg}`);
    }
  }

  return { sent, failed, removed, errors };
}
