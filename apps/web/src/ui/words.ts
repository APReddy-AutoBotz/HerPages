import type { Listing } from "@/server/types";

/** The words people see for the values the service uses. */
export const CATEGORY: Record<string, string> = {
  learning: "Learning", scholarship: "Scholarship", career: "Work", event: "Event", volunteering: "Volunteering", mentoring: "Mentoring" };
export const MODE: Record<string, string> = { remote: "From anywhere", onsite: "In person", hybrid: "Partly in person" };
export const COST: Record<string, string> = { free: "Free", paid: "Costs money", unknown: "Cost not stated" };
export const STATUS: Record<string, string> = {
  draft: "Draft", under_review: "With an editor", published: "Published", suspended: "Taken down", expired: "Deadline passed", archived: "Archived" };
export const ACTIVITY_STATUS: Record<string, string> = { ...STATUS, under_review: "Waiting for another editor" };
export const DECISION: Record<string, string> = {
  published: "Published", changes_requested: "Sent back", suspended: "Taken down", archived: "Archived", rechecked: "Checked again" };
export const REPORT: Record<string, string> = {
  wrong_information: "Something is wrong", expired: "It has ended", suspicious_fee: "It asks for a suspicious payment",
  unsafe_request: "It asks for something unsafe", other: "Something else" };
export const FIELD: Record<string, string> = {
  display_name: "Name to use", contact_email: "Email", school_or_employer: "School or workplace", field_of_study: "Field of study",
  statement: "Statement", support_needed: "Support needed", guardian_contact_email: "Guardian's email" };
export const APPLICATION: Record<string, string> = {
  submitted: "New", in_review: "Being read", accepted: "Accepted", declined: "Declined", withdrawn: "Withdrawn" };

const country = new Intl.DisplayNames("en", { type: "region" });
export const countries = (codes: string[]) => codes.map((code) => country.of(code) ?? code).join(", ");

export function ages({ min_age, max_age }: Listing["eligibility"]): string {
  if (min_age === null && max_age === null) return "No age limit stated";
  if (min_age === null) return `Up to ${max_age}`;
  return max_age === null ? `${min_age} and older` : `${min_age} to ${max_age}`;
}

export const activityAges = (a: { min_age: number; max_age: number | null }) => (a.max_age === null ? `${a.min_age} and older` : `${a.min_age} to ${a.max_age}`);

export function moment(iso: string, timeZone = "Asia/Kolkata", withTime = true): string {
  return new Intl.DateTimeFormat("en-IN", { dateStyle: "long", ...(withTime ? { timeStyle: "short" } : {}), timeZone }).format(new Date(iso));
}
export const day = (iso: string) => moment(iso, "Asia/Kolkata", false);

export const deadline = (l: Pick<Listing, "deadline" | "timezone">) =>
  l.deadline ? `${moment(l.deadline, l.timezone)} (${l.timezone === "Asia/Kolkata" ? "India" : l.timezone.split("/").at(-1)!.replaceAll("_", " ")} time)` : "No deadline stated";
/** The day or the month of a deadline, on its own, to stand beside a listing. */
export const inCorner = (l: Pick<Listing, "deadline" | "timezone">, part: "day" | "month") =>
  l.deadline ? new Intl.DateTimeFormat("en-IN", { timeZone: l.timezone, ...(part === "day" ? { day: "numeric" } : { month: "short" }) }).format(new Date(l.deadline)) : "";
export const CONCERN: Record<string, string> = {
  harassment: "Harassment", threat: "A threat", sexual: "Sexual content", minor_at_risk: "A child may be at risk", self_harm: "Someone may hurt themselves",
  personal_information: "Someone's private details", impersonation: "Pretending to be someone", scam: "A scam", other: "Something else", contact_details: "Held because it seems to have contact details" };
export const OUTCOME: Record<string, string> = {
  no_action: "Leave the post up", remove_post: "Take the post down", remove_from_circle: "Take the post down and remove the person from this circle",
  suspend: "Take the post down and suspend the person from every circle" };
export const CIRCLE: Record<string, string> = { draft: "Not open yet", open: "Open", paused: "Paused: people can read, not write", closed: "Closed" };
export const MENTOR_CHECK: Record<string, string> = { identity: "Identity", references: "References", training: "Training", interview: "Interview" };
