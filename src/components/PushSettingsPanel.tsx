import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  BellOff,
  CheckCircle2,
  Send,
  Smartphone,
  Trash2,
} from 'lucide-react';
import { formatIstDateTime } from '../lib/datetime';
import {
  getPushDiagnostics,
  PushDiagnostics,
  subscribeCurrentDeviceToPush,
  unsubscribeCurrentDevice,
} from '../lib/push';
import { supabase } from '../lib/supabase';
import type { PushSubscriptionRecord } from '../types/database';

interface PushSettingsPanelProps {
  userId: string;
  onSubscriptionChanged: () => void;
}

export function PushSettingsPanel({ userId, onSubscriptionChanged }: PushSettingsPanelProps) {
  const [diag, setDiag] = useState<PushDiagnostics | null>(null);
  const [devices, setDevices] = useState<PushSubscriptionRecord[]>([]);
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const refreshState = useCallback(async () => {
    const [d, { data }] = await Promise.all([
      getPushDiagnostics(),
      supabase
        .from('push_subscriptions')
        .select('id, user_id, endpoint, device_label, last_success_at, created_at')
        .order('created_at', { ascending: false }),
    ]);
    setDiag(d);
    setDevices((data ?? []) as PushSubscriptionRecord[]);
  }, []);

  useEffect(() => {
    refreshState();
  }, [refreshState]);

  async function handleEnablePush() {
    setMessage(null);
    setBusy(true);
    try {
      await subscribeCurrentDeviceToPush(userId);
      await refreshState();
      onSubscriptionChanged();
      setMessage({
        kind: 'ok',
        text: 'Notifications enabled on this device! Now click "Send Test Notification" to verify.',
      });
    } catch (err) {
      setMessage({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to enable notifications.',
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleDisablePush() {
    setMessage(null);
    setBusy(true);
    try {
      await unsubscribeCurrentDevice();
      await refreshState();
      onSubscriptionChanged();
      setMessage({ kind: 'ok', text: 'Push notifications disabled for this browser.' });
    } catch (err) {
      setMessage({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to unsubscribe.',
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleSendTest() {
    setMessage(null);
    setTesting(true);
    try {
      const { data, error } = await supabase.functions.invoke('send-test-push');
      if (error) {
        throw new Error(error.message || 'Test push invocation failed');
      }
      if (!data?.ok) {
        throw new Error(data?.error || data?.errors?.join('; ') || 'No test notification sent');
      }
      await refreshState();
      setMessage({
        kind: 'ok',
        text: `Test notification sent to ${data.sent} device${data.sent === 1 ? '' : 's'}!`,
      });
    } catch (err) {
      setMessage({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Could not send test notification.',
      });
    } finally {
      setTesting(false);
    }
  }

  async function handleRemoveDevice(id: string) {
    await supabase.from('push_subscriptions').delete().eq('id', id);
    await refreshState();
    onSubscriptionChanged();
  }

  const iosNeedsInstall = Boolean(diag?.isIos && !diag.isStandalonePwa);

  return (
    <div className="space-y-6">
      {iosNeedsInstall && (
        <div className="rounded-2xl border-2 border-amber-400 bg-amber-100 p-5">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-800" />
            <div className="space-y-2 text-sm text-slate-900">
              <p className="font-bold">iPhone / iPad Push Requires Home Screen Install</p>
              <p className="text-xs leading-relaxed text-slate-700">
                Apple only allows Web Push notifications when Sticknotes is installed as a Home Screen
                app (iOS 16.4+):
              </p>
              <ol className="list-decimal space-y-1 pl-4 text-xs font-medium text-slate-800">
                <li>
                  Open this page in <strong>Safari</strong> (not Chrome/in-app browser).
                </li>
                <li>
                  Tap the <strong>Share</strong> icon (square with arrow pointing up).
                </li>
                <li>
                  Tap <strong>Add to Home Screen</strong> → <strong>Add</strong>.
                </li>
                <li>
                  Close Safari, open the new <strong>Sticknotes</strong> icon on your Home Screen, sign
                  in, and tap <strong>Enable Notifications</strong> below.
                </li>
              </ol>
            </div>
          </div>
        </div>
      )}

      <div className="rounded-2xl border border-amber-200 bg-white/95 p-6 shadow-xs space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Push Notifications (Web Push)</h2>
            <p className="mt-1 text-xs text-slate-600">
              Server-scheduled via Supabase pg_cron + VAPID so alerts arrive even when the app is closed.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {diag?.isSubscribedLocally ? (
              <button
                type="button"
                disabled={busy}
                onClick={handleDisablePush}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
              >
                <BellOff className="h-4 w-4" />
                Disable on This Device
              </button>
            ) : (
              <button
                type="button"
                disabled={busy || iosNeedsInstall}
                onClick={handleEnablePush}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                <Bell className="h-4 w-4" />
                {busy ? 'Enabling...' : 'Enable Notifications'}
              </button>
            )}

            <button
              type="button"
              disabled={testing || devices.length === 0}
              onClick={handleSendTest}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-bold text-slate-900 hover:bg-amber-300 disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
              {testing ? 'Sending...' : 'Send Test Notification'}
            </button>
          </div>
        </div>

        {message && (
          <div
            className={`rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
              message.kind === 'ok'
                ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                : 'border-rose-300 bg-rose-50 text-rose-800'
            }`}
          >
            {message.text}
          </div>
        )}

        {diag && (
          <div className="grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl bg-amber-50/80 p-3">
              <span className="text-slate-500">Permission</span>
              <p className="mt-0.5 font-bold capitalize text-slate-900">{diag.permission}</p>
            </div>
            <div className="rounded-xl bg-amber-50/80 p-3">
              <span className="text-slate-500">This Device Subscribed</span>
              <p className="mt-0.5 font-bold text-slate-900">
                {diag.isSubscribedLocally ? 'Yes (Active)' : 'Not yet'}
              </p>
            </div>
            <div className="rounded-xl bg-amber-50/80 p-3">
              <span className="text-slate-500">VAPID Public Key</span>
              <p className="mt-0.5 font-bold text-slate-900">
                {diag.hasVapidKey ? 'Configured' : 'Missing'}
              </p>
            </div>
            <div className="rounded-xl bg-amber-50/80 p-3">
              <span className="text-slate-500">Notification Buttons</span>
              <p className="mt-0.5 font-bold text-slate-900">
                {diag.maxNotificationActions >= 3
                  ? 'All 3 buttons'
                  : diag.maxNotificationActions >= 1
                    ? `Up to ${diag.maxNotificationActions} buttons`
                    : 'Tap opens answer screen'}
              </p>
            </div>
          </div>
        )}

        <p className="text-xs leading-relaxed text-slate-500">
          Device note: Chrome on Desktop and Android supports up to 2 notification action buttons
          (&ldquo;Yes, done&rdquo; + &ldquo;Not yet / Skip&rdquo;), while iOS Safari Home Screen PWAs
          do not render notification action buttons at all—tapping the notification opens the Sticknotes
          answer screen directly.
        </p>
      </div>

      {/* Registered Devices List */}
      <div className="rounded-2xl border border-amber-200 bg-white/95 p-6 shadow-xs">
        <h3 className="text-sm font-bold text-slate-900">
          Synced Notification Devices ({devices.length})
        </h3>
        {devices.length === 0 ? (
          <p className="mt-2 text-xs text-slate-500">
            No devices registered yet. Enable notifications on each phone and desktop you want to receive
            reminders on.
          </p>
        ) : (
          <div className="mt-3 space-y-2">
            {devices.map((dev) => {
              const isCurrent = diag?.currentEndpoint === dev.endpoint;
              return (
                <div
                  key={dev.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs"
                >
                  <div className="flex items-center gap-2.5">
                    <Smartphone className="h-4 w-4 text-slate-500" />
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-slate-900">{dev.device_label}</span>
                        {isCurrent && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                            <CheckCircle2 className="h-3 w-3" /> This device
                          </span>
                        )}
                      </div>
                      <p className="text-slate-500">
                        Added {formatIstDateTime(dev.created_at)} IST
                        {dev.last_success_at
                          ? ` · Last push ${formatIstDateTime(dev.last_success_at)} IST`
                          : ''}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveDevice(dev.id)}
                    title="Remove device"
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
