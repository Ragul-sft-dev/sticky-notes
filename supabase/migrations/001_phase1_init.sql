-- Sticknotes Phase 1 Database Schema, RLS, and Server-Side Scheduler
-- Target timezone: Asia/Kolkata (IST, UTC+05:30)

-- 1. Extensions
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

-- 2. Private schema for cron configuration (never accessible to anon/authenticated)
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS private.cron_config (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  supabase_url text NOT NULL,
  cron_secret text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

REVOKE ALL ON TABLE private.cron_config FROM PUBLIC, anon, authenticated;

-- Helper function to configure or rotate the Edge Function URL & cron secret
CREATE OR REPLACE FUNCTION private.set_cron_config(p_supabase_url text, p_cron_secret text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = private, public
AS $$
BEGIN
  INSERT INTO private.cron_config (id, supabase_url, cron_secret, updated_at)
  VALUES (1, rtrim(p_supabase_url, '/'), p_cron_secret, now())
  ON CONFLICT (id) DO UPDATE
  SET supabase_url = EXCLUDED.supabase_url,
      cron_secret = EXCLUDED.cron_secret,
      updated_at = now();
END;
$$;

REVOKE ALL ON FUNCTION private.set_cron_config(text, text) FROM PUBLIC, anon, authenticated;

-- 3. Updated-at trigger helper
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- 4. Sticky Notes table
CREATE TABLE IF NOT EXISTS public.notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(trim(title)) > 0),
  body text NOT NULL DEFAULT '',
  color text NOT NULL DEFAULT 'butter'
    CHECK (color IN ('butter', 'mint', 'sky', 'peach', 'lavender', 'rose')),
  reminder_at timestamptz,
  reminder_dispatched_at timestamptz,
  repeat_type text NOT NULL DEFAULT 'none'
    CHECK (repeat_type IN ('none', 'daily', 'weekly')),
  checkin_delay_minutes integer NOT NULL DEFAULT 60
    CHECK (checkin_delay_minutes >= 1 AND checkin_delay_minutes <= 1440),
  is_done boolean NOT NULL DEFAULT false,
  done_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notes_user_created
  ON public.notes (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_notes_due_reminders
  ON public.notes (reminder_at)
  WHERE is_done = false
    AND reminder_at IS NOT NULL
    AND (reminder_dispatched_at IS NULL OR reminder_dispatched_at < reminder_at);

DROP TRIGGER IF EXISTS trg_notes_updated_at ON public.notes;
CREATE TRIGGER trg_notes_updated_at
  BEFORE UPDATE ON public.notes
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.notes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "notes_owner_all" ON public.notes;
CREATE POLICY "notes_owner_all"
  ON public.notes
  FOR ALL
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- 5. Check-ins & Follow-up History table
CREATE TABLE IF NOT EXISTS public.checkins (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  note_id uuid REFERENCES public.notes(id) ON DELETE SET NULL,
  task_title text NOT NULL,
  note_color text NOT NULL DEFAULT 'butter',
  scheduled_for timestamptz NOT NULL,
  reminder_sent_at timestamptz,
  next_checkin_at timestamptz,
  checkin_sent_at timestamptz,
  nudge_count integer NOT NULL DEFAULT 0 CHECK (nudge_count >= 0 AND nudge_count <= 2),
  status text NOT NULL DEFAULT 'waiting_checkin'
    CHECK (status IN ('waiting_checkin', 'nudged', 'snoozed', 'done', 'skipped', 'unanswered')),
  skip_reason text,
  snooze_until timestamptz,
  action_token uuid NOT NULL DEFAULT gen_random_uuid(),
  processing_at timestamptz,
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_checkins_user_scheduled
  ON public.checkins (user_id, scheduled_for DESC);

CREATE INDEX IF NOT EXISTS idx_checkins_due_processing
  ON public.checkins (next_checkin_at)
  WHERE status IN ('waiting_checkin', 'nudged', 'snoozed') AND next_checkin_at IS NOT NULL;

DROP TRIGGER IF EXISTS trg_checkins_updated_at ON public.checkins;
CREATE TRIGGER trg_checkins_updated_at
  BEFORE UPDATE ON public.checkins
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.checkins ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "checkins_owner_all" ON public.checkins;
CREATE POLICY "checkins_owner_all"
  ON public.checkins
  FOR ALL
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- 6. Web Push Subscriptions table (one row per subscribed browser/device)
CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  endpoint text NOT NULL UNIQUE,
  p256dh text NOT NULL,
  auth text NOT NULL,
  device_label text NOT NULL DEFAULT 'Browser',
  user_agent text,
  last_success_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user
  ON public.push_subscriptions (user_id);

DROP TRIGGER IF EXISTS trg_push_subscriptions_updated_at ON public.push_subscriptions;
CREATE TRIGGER trg_push_subscriptions_updated_at
  BEFORE UPDATE ON public.push_subscriptions
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "push_subscriptions_owner_all" ON public.push_subscriptions;
CREATE POLICY "push_subscriptions_owner_all"
  ON public.push_subscriptions
  FOR ALL
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- 7. Cron dispatcher function: only calls Edge Function when work is actually due
CREATE OR REPLACE FUNCTION private.dispatch_due_sticknotes()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = private, public, net
AS $$
DECLARE
  v_has_due boolean;
  v_cfg record;
BEGIN
  SELECT (
    EXISTS (
      SELECT 1
      FROM public.notes
      WHERE is_done = false
        AND reminder_at IS NOT NULL
        AND reminder_at <= now()
        AND (reminder_dispatched_at IS NULL OR reminder_dispatched_at < reminder_at)
    )
    OR EXISTS (
      SELECT 1
      FROM public.checkins
      WHERE status IN ('waiting_checkin', 'nudged', 'snoozed')
        AND next_checkin_at IS NOT NULL
        AND next_checkin_at <= now()
        AND (processing_at IS NULL OR processing_at < now() - interval '2 minutes')
    )
  ) INTO v_has_due;

  IF NOT COALESCE(v_has_due, false) THEN
    RETURN;
  END IF;

  SELECT supabase_url, cron_secret
  INTO v_cfg
  FROM private.cron_config
  WHERE id = 1;

  IF v_cfg IS NULL THEN
    RAISE WARNING 'Sticknotes cron_config not set; skipping dispatch.';
    RETURN;
  END IF;

  PERFORM net.http_post(
    url := rtrim(v_cfg.supabase_url, '/') || '/functions/v1/process-reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', v_cfg.cron_secret
    ),
    body := jsonb_build_object('triggered_at', now())
  );
END;
$$;

REVOKE ALL ON FUNCTION private.dispatch_due_sticknotes() FROM PUBLIC, anon, authenticated;

-- Schedule pg_cron every 1 minute (idempotent re-schedule)
DO $$
DECLARE
  v_job_id bigint;
BEGIN
  SELECT jobid INTO v_job_id
  FROM cron.job
  WHERE jobname = 'sticknotes-reminder-dispatcher';

  IF v_job_id IS NOT NULL THEN
    PERFORM cron.unschedule(v_job_id);
  END IF;

  PERFORM cron.schedule(
    'sticknotes-reminder-dispatcher',
    '* * * * *',
    'SELECT private.dispatch_due_sticknotes();'
  );
END;
$$;
