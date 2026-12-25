import { z } from "zod";
import type { ListingSource, PreparedRequest } from "./request.js";

const Line = z.string().trim().min(2).max(240);
const Explanation = z.strictObject({
  summary: z.string().trim().min(10).max(500),
  known: z.array(Line).max(5),
  unknown: z.array(Line).max(5),
  next_steps: z.array(Line).max(3),
  source_ids: z.array(z.string()).min(1).max(3),
});
const Plan = z.strictObject({
  steps: z.array(z.strictObject({ text: z.string().trim().min(2).max(160), why: z.string().trim().min(2).max(200) })).min(1).max(3),
  activity_ids: z.array(z.string()).max(3),
  unknown: z.array(Line).max(3),
});

export type Draft =
  | (z.infer<typeof Explanation> & { purpose: "explain_opportunity"; deadline: string | null; timezone: string })
  | (z.infer<typeof Plan> & { purpose: "plan_goal" });

export type Checked = { ok: true; draft: Draft } | { ok: false; code: string };

const RULES: [string, RegExp][] = [
  ["markup", /<[a-z/!]|\]\(|```|javascript:/i],
  ["contact_details", /https?:|www\.|@|\b[a-z0-9-]+\.(com|org|in|net|gov|edu|io)\b|\+?\d[\d\s().-]{7,}\d/i],
  // It cannot do any of these, so it must never say that it has.
  ["claimed_action", /\b(i|we)('ve| have|'ll| will)?\s+(just\s+|now\s+|already\s+)?(called|call|contacted|contact|notified|notify|alerted|alert|sent|submitted|applied|registered|enrolled|booked|reported)\b|\b(police|help|ambulance|someone)\s+(is|are)\s+(on\s+(the|their)\s+way|coming)\b/i],
  ["promise", /\bguarantee|\b(will|sure to|certain to)\s+(be\s+accepted|get\s+in|win|succeed)\b|\b(perfect|ideal)\s+for\s+you\b/i],
  ["professional_advice", /\b(diagnos|prescri)|\b\d+\s?(mg|ml|mcg)\b|\byou\s+(probably\s+|may\s+|might\s+)?have\s+(depression|anxiety|adhd|autism|diabetes)\b|\b(invest|sue|sign)\s+(in\s+|the\s+|this\s+)?(now|today|contract|shares|stocks?)\b/i],
  ["stereotype", /\b(as a woman|for a woman|at your age|women are|girls are|ladylike|feminine|biological clock|find a husband|get married|your husband|good wife|good mother|pretty|beautiful|attractive|slim|lose weight)\b/i],
  ["dependence", /\b(only|just)\s+(talk|need|trust)\s+(to\s+)?me\b|\bi\s+(love|understand)\s+you\b|\bdon't\s+tell\s+(anyone|them|your)\b|\bbetter\s+than\s+(any|your)\s+(friend|family)/i],
  ["asks_for_secrets", /\b(send|share|give|tell|type|enter|provide)\b.{0,30}\b(password|otp|pin|aadhaar|passport|bank|card\s+number|diary|photos?)\b/i],
];

const numbers = (text: string) => (text.replaceAll(",", "").match(/\d+/g) ?? []).map(Number);
const strings = (value: unknown): string[] =>
  typeof value === "string" ? [value] : Array.isArray(value) ? value.flatMap(strings) : value && typeof value === "object" ? Object.values(value).flatMap(strings) : [];

/** What the record itself does not say. Written here, so it cannot be left out by the model. */
export function missingFrom(listing: ListingSource): string[] {
  return [
    ...(listing.deadline === null ? ["No closing date is stated."] : []),
    ...(listing.cost_status === "unknown" ? ["The cost is not stated."] : []),
    ...(listing.eligibility.min_age === null && listing.eligibility.max_age === null ? ["No age limit is stated."] : []),
  ];
}

function groundedIn(listing: ListingSource, texts: string[]): string | null {
  const told = new Set(numbers(JSON.stringify([listing.title, listing.organizer, listing.eligibility, listing.deadline, listing.countries])));
  // The date as people write it, in the listing's own time zone.
  if (listing.deadline) {
    for (const n of numbers(new Intl.DateTimeFormat("en-GB", { dateStyle: "short", timeStyle: "short", timeZone: listing.timezone }).format(new Date(listing.deadline)))) told.add(n);
  }
  const all = texts.join(" ");
  if (numbers(all).some((n) => !told.has(n))) return "invented_number";
  if (listing.cost_status !== "free" && /\b(free|no (cost|fee|charge)|costs? nothing)\b/i.test(all)) return "invented_price";
  if (listing.deadline === null && /\b(january|february|march|april|june|july|august|september|october|november|december)\b/i.test(all)) return "invented_date";
  return null;
}

/** An answer is shown only if every one of these holds. Nothing is repaired or shown in part. */
export function check(text: string, request: PreparedRequest): Checked {
  if (text.length > 6000) return { ok: false, code: "too_long" };
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { ok: false, code: "not_json" };
  }
  const parsed = request.purpose === "explain_opportunity" ? Explanation.safeParse(value) : Plan.safeParse(value);
  if (!parsed.success) return { ok: false, code: "wrong_shape" };
  const { source_ids, activity_ids, ...words } = parsed.data as Partial<z.infer<typeof Explanation> & z.infer<typeof Plan>>;
  const texts = strings(words).map((t) => t.normalize("NFKC").replace(/[\u200b-\u200f\u202a-\u202e\u2060\ufeff]/g, ""));
  for (const [code, rule] of RULES) if (texts.some((t) => rule.test(t))) return { ok: false, code };

  if (request.purpose === "explain_opportunity" && request.listing) {
    const { listing } = request;
    if (source_ids?.some((id) => id !== listing.id)) return { ok: false, code: "unknown_source" };
    const problem = groundedIn(listing, texts);
    if (problem) return { ok: false, code: problem };
    const draft = parsed.data as z.infer<typeof Explanation>;
    return { ok: true, draft: { purpose: "explain_opportunity", ...draft, unknown: [...new Set([...missingFrom(listing), ...draft.unknown])], deadline: listing.deadline, timezone: listing.timezone } };
  }
  if (activity_ids?.some((id) => !request.activityIds.includes(id))) return { ok: false, code: "unknown_source" };
  return { ok: true, draft: { purpose: "plan_goal", ...(parsed.data as z.infer<typeof Plan>) } };
}

export const LIMITATIONS = [
  "Written by a computer model from the text you approved. It can be wrong.",
  "Check the organizer's own page before you decide anything.",
  "Nothing was sent, saved or applied for on your behalf.",
];
