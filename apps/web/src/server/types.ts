import type { ActivityContent } from "@herpages/contracts";

export interface Listing {
  id: string;
  title: string;
  organizer: string;
  source_url: string;
  application_url: string;
  category: string;
  countries: string[];
  mode: string;
  eligibility: { min_age: number | null; max_age: number | null; description: string };
  cost_status: string;
  deadline: string | null;
  timezone: string;
  status: string;
  verified_at: string | null;
  is_demo: boolean;
}
export interface WorkListing extends Listing {
  revision: number;
  org_id: string | null;
  next_review_at: string | null;
  updated_at: string;
  reports?: Record<string, number>;
}
export interface WorkActivity extends ActivityContent {
  id: string;
  status: string;
  revision: number;
  verified_at: string | null;
  next_review_at: string | null;
  updated_at: string;
}
export interface ActivityFile {
  activity: WorkActivity;
  /** The person asking wrote a version of it. */
  yours: boolean;
  revisions: { revision: number; content: ActivityContent; created_at: string }[];
  decisions: History["decisions"];
}
export interface Organization {
  id: string;
  name: string;
  verification_state: "pending" | "verified" | "suspended";
  your_role: "owner" | "author" | "reviewer" | null;
}
export interface Me {
  id: string;
  assurance_status: string;
  staff_roles: { role: string }[];
}
export interface Program {
  id: string;
  org_id: string;
  title: string;
  min_age: number | null;
  max_age: number | null;
  allowed_fields: string[];
  retention_days: number;
  state: "draft" | "open" | "closed";
}
export interface History {
  revisions: { revision: number; content: Partial<Listing>; created_at: string }[];
  decisions: { revision: number; decision: string; reason: string; decided_at: string }[];
}
export interface CaseLine {
  id: string;
  category: string;
  urgent: boolean;
  state: string;
  opened_at: string;
  reports: number;
  yours: boolean;
  escalated: boolean;
}
export interface CaseFile {
  id: string;
  category: string;
  urgent: boolean;
  state: string;
  opened_at: string;
  evidence: string | null;
  circle: string;
  circle_kind: "circle" | "mentoring";
  rules: string;
  alias: string;
  post_state: string;
  reports: Record<string, number>;
  earlier_actions: number;
  action: string | null;
  reason: string | null;
  appeal: string | null;
  escalated: boolean;
}
export interface Circle {
  id: string;
  kind: "circle" | "mentoring";
  name: string;
  about: string;
  rules: string;
  state: "draft" | "open" | "paused" | "closed";
}
export interface MentorProgram {
  id: string;
  org_id: string;
  title: string;
  scope: string;
  boundaries: string;
  weeks: number;
  state: "draft" | "open" | "closed";
}
export interface MentorOffer {
  id: string;
  program_id: string;
  alias: string;
  offers: string;
  places: number;
  checks: { what: string; on: string }[] | null;
  state: "proposed" | "active" | "ended";
  yours: boolean;
}
export interface Operations {
  queue: { waiting: number; dead: number; oldest_waiting_seconds: number };
  safety_checked_at: string | null;
  safety_running: number;
  notifications: { waiting: number; failed_today: number };
  deletions: { open: number; held: number; failed: number; oldest_open_since: string | null; files_waiting: number };
  backups: { finished_today: number; failed_today: number };
  listings: { published: number; recheck_due: number; reports_this_week: number };
  moderation: { staffed: boolean; cover_ends_at: string | null; waiting: number; urgent: number; oldest_waiting_since: string | null };
  assistance: { budget_micros: number; spent_micros: number; answered: number; not_shown: number; failed: number };
  staff: { role: string; people: number; next_expiry: string }[];
  switches: { name: string; on: boolean; gate: string }[];
  connected: { backup_storage: boolean; ai_supplier: string | null };
}
