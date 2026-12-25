import type { Listing } from "@/server/types";

/** The words people see for the values the service uses. */
export const CATEGORY: Record<string, string> = {
  learning: "Learning", scholarship: "Scholarship", career: "Work", event: "Event", volunteering: "Volunteering", mentoring: "Mentoring" };
export const MODE: Record<string, string> = { remote: "From anywhere", onsite: "In person", hybrid: "Partly in person" };
export const COST: Record<string, string> = { free: "Free", paid: "Costs money", unknown: "Cost not stated" };
export const STATUS: Record<string, string> = {
  draft: "Draft", under_review: "With an editor", published: "Published", suspended: "Taken down", expired: "Deadline passed", archived: "Archived" };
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

export function moment(iso: string, timeZone = "Asia/Kolkata", withTime = true): string {
  return new Intl.DateTimeFormat("en-IN", { dateStyle: "long", ...(withTime ? { timeStyle: "short" } : {}), timeZone }).format(new Date(iso));
}
export const day = (iso: string) => moment(iso, "Asia/Kolkata", false);

export const deadline = (l: Pick<Listing, "deadline" | "timezone">) =>
  l.deadline ? `${moment(l.deadline, l.timezone)} (${l.timezone.split("/").at(-1)!.replaceAll("_", " ")} time)` : "No deadline stated";
