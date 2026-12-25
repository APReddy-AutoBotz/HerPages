import type { Opportunity } from "@herpages/contracts";
import type { InterestId } from "./interests.js";

/** Catalog view of a listing: the contract record plus editorial taxonomy. */
export interface Listing extends Opportunity {
  interests: InterestId[];
  summary: string;
  /** Exact cost wording from the organizer, or null when it was not stated. */
  cost_note: string | null;
}

const DAY = 86_400_000;
/** The end of a day in India, the way organizers usually state a deadline. */
const at = (now: Date, days: number) => `${new Date(now.getTime() + days * DAY).toISOString().slice(0, 10)}T18:29:00.000Z`;

/**
 * Fictional listings on reserved domains. Dates move with the clock so the demo
 * always shows open, closing-soon, expired and suspended listings.
 */
export function demoListings(now: Date): Listing[] {
  const base = {
    organizer: "Fictional Demo Organization",
    countries: ["IN"],
    timezone: "Asia/Kolkata",
    status: "published" as const,
    verified_at: at(now, -2),
    is_demo: true,
  };
  const make = (n: number, slug: string, rest: Omit<Listing, keyof typeof base | "id" | "source_url" | "application_url"> & Partial<Listing>): Listing => ({
    ...base,
    id: `${String(n).repeat(8)}-${String(n).repeat(4)}-4${String(n).repeat(3)}-8${String(n).repeat(3)}-${String(n).repeat(12)}`,
    source_url: `https://example.invalid/demo/${slug}`,
    application_url: `https://example.invalid/demo/${slug}/apply`,
    ...rest,
  });
  return [
    make(1, "science", { title: "DEMO: Weekend science club, online", summary: "Six Saturday sessions of kitchen-table experiments.", category: "learning", mode: "remote", interests: ["science"], eligibility: { min_age: 10, max_age: 14, description: "Ages 10 to 14, with a guardian's agreement" }, cost_status: "free", cost_note: "Free", deadline: at(now, 24) }),
    make(2, "restart", { title: "DEMO: Back-to-work mentoring circle", summary: "A small group for women returning to paid work after a break.", category: "career", mode: "remote", interests: ["work"], eligibility: { min_age: 18, max_age: null, description: "Women aged 18 and over; no upper limit" }, cost_status: "free", cost_note: "Free", deadline: at(now, 40) }),
    make(3, "scholarship", { title: "DEMO: First-year engineering scholarship", summary: "Tuition support for one year of an engineering degree.", category: "scholarship", mode: "onsite", interests: ["technology", "science"], eligibility: { min_age: 17, max_age: 21, description: "Ages 17 to 21, admitted to an engineering course" }, cost_status: "free", cost_note: "No application fee stated by the organizer", deadline: at(now, 5) }),
    make(4, "code", { title: "DEMO: Learn to code at any age", summary: "Evening classes that start from the very beginning.", category: "learning", mode: "remote", interests: ["technology", "work"], eligibility: { min_age: 18, max_age: null, description: "Adults of any age" }, cost_status: "paid", cost_note: "₹500 for eight weeks", deadline: null }),
    make(5, "stories", { title: "DEMO: Oral history volunteers", summary: "Record the stories of older residents in your district.", category: "volunteering", mode: "hybrid", interests: ["volunteering", "writing"], eligibility: { min_age: null, max_age: null, description: "The organizer has not published an age rule" }, cost_status: "unknown", cost_note: null, deadline: at(now, 60) }),
    make(6, "craft", { title: "DEMO: Craft business starter fair", summary: "Two days of stalls and advice for first-time sellers.", category: "event", mode: "onsite", interests: ["business", "art"], eligibility: { min_age: 18, max_age: null, description: "Adults" }, cost_status: "paid", cost_note: "₹200 per stall", deadline: at(now, 16) }),
    make(7, "mentor", { title: "DEMO: Become a career mentor", summary: "Share an hour a month with women early in their careers.", category: "mentoring", mode: "remote", interests: ["volunteering", "work"], eligibility: { min_age: 30, max_age: null, description: "Aged 30 and over with ten years of any work experience" }, cost_status: "free", cost_note: "Free", deadline: null }),
    make(8, "poetry", { title: "DEMO: Telugu poetry open call", summary: "Submit one unpublished poem in Telugu.", category: "event", mode: "remote", interests: ["writing", "languages"], eligibility: { min_age: 16, max_age: null, description: "Aged 16 and over" }, cost_status: "free", cost_note: "Free", deadline: at(now, -3) }),
    make(9, "abroad", { title: "DEMO: Overseas job placement", summary: "Suspended in this demo because the organizer asked for a deposit.", category: "career", mode: "onsite", interests: ["work"], eligibility: { min_age: 18, max_age: null, description: "Adults" }, cost_status: "unknown", cost_note: null, deadline: at(now, 30), status: "suspended" }),
  ];
}
