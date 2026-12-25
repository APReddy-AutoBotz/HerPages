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
