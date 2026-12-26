import { Opportunity } from "@herpages/contracts";
import type { InterestId } from "./interests.js";
import type { Listing } from "./opportunities.js";

/** Only where the category itself says it. Nothing is guessed from a listing's wording. */
const INTERESTS: Partial<Record<Listing["category"], InterestId[]>> = { career: ["work"], volunteering: ["volunteering"] };
const MOST_PAGES = 10;

const isWebsite = (url: string) => new URL(url).protocol === "https:";

/** A listing from the service, checked again here. Null if this app doesn't understand it or its links aren't websites. */
export function publishedListing(record: unknown): Listing | null {
  const { success, data } = Opportunity.safeParse(record);
  return success && isWebsite(data.source_url) && isWebsite(data.application_url) ? { ...data, interests: INTERESTS[data.category] ?? [], summary: "", cost_note: null } : null;
}

/** The public list, without saying who asks. Throws if any part of it cannot be fetched. */
export async function fetchPublished(apiUrl: string, list: "opportunities" | "activities", fetch: (url: string) => Promise<Response>): Promise<{ open: boolean; items: unknown[] }> {
  const items: unknown[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < MOST_PAGES; page++) {
    const response = await fetch(`${apiUrl}/v1/catalog/${list}${list === "activities" ? "" : `?limit=50${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`}`);
    const answer = (await response.json()) as { items?: unknown[]; next_cursor?: string | null; code?: string };
    if (answer.code === "FEATURE_DISABLED") return { open: false, items: [] };
    if (!response.ok || !Array.isArray(answer.items)) throw new Error(`The list could not be fetched (${response.status})`);
    items.push(...answer.items);
    cursor = answer.next_cursor ?? null;
    if (!cursor) break;
  }
  return { open: true, items };
}
