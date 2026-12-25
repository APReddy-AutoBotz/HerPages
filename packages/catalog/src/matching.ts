import type { Activity } from "./activities.js";
import { interestLabel } from "./interests.js";
import type { Listing } from "./opportunities.js";

/** Listings not rechecked within this window stop being actionable. */
export const MAX_VERIFICATION_AGE_DAYS = 30;
const DAY = 86_400_000;

export type ListingState = "open" | "closing_soon" | "expired" | "suspended" | "needs_recheck";

/** Computed from the record every time, so a stale cache cannot keep a listing open. */
export function listingState(listing: Listing, now: Date): ListingState {
  if (listing.status === "expired" || listing.status === "archived") return "expired";
  if (listing.deadline !== null && Date.parse(listing.deadline) <= now.getTime()) return "expired";
  if (listing.status !== "published") return "suspended";
  const verified = listing.verified_at === null ? NaN : Date.parse(listing.verified_at);
  if (!(now.getTime() - verified <= MAX_VERIFICATION_AGE_DAYS * DAY)) return "needs_recheck";
  if (listing.deadline !== null && Date.parse(listing.deadline) - now.getTime() <= 7 * DAY) return "closing_soon";
  return "open";
}

export function isActionable(state: ListingState): boolean {
  return state === "open" || state === "closing_soon";
}

export type AgeFit = "fits" | "outside" | "not_published" | "age_not_given";

export function ageFit(listing: Listing, age: number | null): AgeFit {
  const { min_age, max_age } = listing.eligibility;
  if (min_age === null && max_age === null) return "not_published";
  if (age === null) return "age_not_given";
  return (min_age === null || age >= min_age) && (max_age === null || age <= max_age) ? "fits" : "outside";
}

export interface Preferences {
  interests: readonly string[];
  age: number | null;
}

export interface Filters {
  query?: string;
  category?: Listing["category"];
  remoteOnly?: boolean;
  freeOnly?: boolean;
}

export interface Match {
  listing: Listing;
  state: ListingState;
  ageFit: AgeFit;
  /** Plain sentences naming only what the person chose. */
  reasons: string[];
}

function matches(listing: Listing, filters: Filters): boolean {
  if (filters.category && listing.category !== filters.category) return false;
  if (filters.remoteOnly && listing.mode === "onsite") return false;
  // An unknown cost is not free.
  if (filters.freeOnly && listing.cost_status !== "free") return false;
  const terms = (filters.query ?? "").toLocaleLowerCase("en").split(/\s+/).filter(Boolean);
  const text = [listing.title, listing.summary, listing.organizer, ...listing.interests.map(interestLabel)].join(" ").toLocaleLowerCase("en");
  return terms.every((term) => text.includes(term));
}

/** Runs on the device. Nothing about the person is sent anywhere. */
export function browseListings(listings: readonly Listing[], prefs: Preferences, filters: Filters, now: Date): Match[] {
  return listings
    .filter((listing) => matches(listing, filters))
    .map((listing) => {
      const state = listingState(listing, now);
      const fit = ageFit(listing, prefs.age);
      const shared = listing.interests.filter((id) => prefs.interests.includes(id));
      const reasons = shared.map((id) => `You chose ${interestLabel(id)}`);
      if (fit === "fits") reasons.push("Your age is within the published range");
      return { listing, state, ageFit: fit, reasons };
    })
    .sort((a, b) => rank(a, prefs) - rank(b, prefs) || deadlineOf(a) - deadlineOf(b) || a.listing.title.localeCompare(b.listing.title));
}

function rank(match: Match, prefs: Preferences): number {
  if (!isActionable(match.state)) return 100;
  if (match.ageFit === "outside") return 50;
  return match.listing.interests.some((id) => prefs.interests.includes(id)) ? 0 : 10;
}

function deadlineOf(match: Match): number {
  return match.listing.deadline === null ? Number.MAX_SAFE_INTEGER : Date.parse(match.listing.deadline);
}

/** Only listings that can be acted on, fit, and share a chosen interest. */
export function suggestListings(listings: readonly Listing[], prefs: Preferences, now: Date): Match[] {
  return browseListings(listings, prefs, {}, now).filter((match) => rank(match, prefs) === 0);
}

export interface ActivitySuggestion {
  activity: Activity;
  reason: string | null;
}

/** Without an age, only activities open to adults with no upper limit are offered. */
export function suggestActivities(
  activities: readonly Activity[],
  prefs: Preferences,
  chosen: ReadonlyMap<string, "done" | "skipped">,
): ActivitySuggestion[] {
  return activities
    .filter((a) => (prefs.age === null ? a.maxAge === null : prefs.age >= a.minAge && (a.maxAge === null || prefs.age <= a.maxAge)))
    .filter((a) => !chosen.has(a.id))
    .map((activity) => {
      const shared = activity.interests.find((id) => prefs.interests.includes(id));
      return { activity, reason: shared ? `You chose ${interestLabel(shared)}` : null };
    })
    .sort((a, b) => Number(b.reason !== null) - Number(a.reason !== null));
}

export type Handoff =
  | { allowed: true; host: string; url: string }
  | { allowed: false; why: "not_actionable" | "demo" | "unsafe_address" };

/**
 * The address of a public site: https, a name with a dot in it, no sign-in details and no
 * unusual port. The service database holds listings to the same rule.
 */
export function publicSite(address: string): URL | null {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return null;
  }
  const named = /^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]([a-z0-9-]*[a-z0-9])$/i.test(url.hostname);
  return url.protocol === "https:" && named && !url.username && !url.password && !url.port ? url : null;
}

/** Decides whether an application site may be opened, and names the exact host shown to the person. */
export function handoffFor(listing: Listing, now: Date): Handoff {
  if (!isActionable(listingState(listing, now))) return { allowed: false, why: "not_actionable" };
  const url = publicSite(listing.application_url);
  if (listing.is_demo || url?.hostname.endsWith(".invalid")) return { allowed: false, why: "demo" };
  if (!url) return { allowed: false, why: "unsafe_address" };
  return { allowed: true, host: url.hostname, url: url.href };
}
