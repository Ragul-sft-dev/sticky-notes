export type NoteColor = 'butter' | 'mint' | 'sky' | 'peach' | 'lavender' | 'rose';

export type RepeatType = 'none' | 'daily' | 'weekly';

export type CheckinStatus =
  | 'waiting_checkin'
  | 'nudged'
  | 'snoozed'
  | 'done'
  | 'skipped'
  | 'unanswered';

export interface StickyNote {
  id: string;
  user_id: string;
  title: string;
  body: string;
  color: NoteColor;
  reminder_at: string | null;
  reminder_dispatched_at: string | null;
  repeat_type: RepeatType;
  checkin_delay_minutes: number;
  is_done: boolean;
  done_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface CheckinItem {
  id: string;
  user_id: string;
  note_id: string | null;
  task_title: string;
  note_color: NoteColor;
  scheduled_for: string;
  reminder_sent_at: string | null;
  next_checkin_at: string | null;
  checkin_sent_at: string | null;
  nudge_count: number;
  status: CheckinStatus;
  skip_reason: string | null;
  snooze_until: string | null;
  action_token: string;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface PushSubscriptionRecord {
  id: string;
  user_id: string;
  endpoint: string;
  device_label: string;
  last_success_at: string | null;
  created_at: string;
}
