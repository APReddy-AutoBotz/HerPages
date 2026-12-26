"use server";
import { publicSite } from "@herpages/catalog";
import { instantOf } from "@herpages/domain";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { type FormState, send } from "@/server/api";
import { askProvider, forgetSession, readSession } from "@/server/session";
import type { WorkListing } from "@/server/types";

const text = (form: FormData, name: string) => String(form.get(name) ?? "").trim();
const number = (form: FormData, name: string) => (text(form, name) === "" ? null : Number(text(form, name)));
const at = (id: string) => encodeURIComponent(id);

export async function signOut() {
  const token = await readSession();
  // The sign-in is forgotten here even if the sign-in service cannot be reached.
  if (token) await askProvider("/logout?scope=local", { token }).catch(() => undefined);
  await forgetSession();
  redirect("/work/sign-in");
}

export async function registerOrganization(_: FormState, form: FormData): Promise<FormState> {
  const result = await send<{ id: string }>("/v1/organizations", form, { name: text(form, "name") });
  if ("refused" in result) return result.refused;
  redirect(`/work/organizations/${result.answer.id}`);
}

export async function setMember(org: string, _: FormState, form: FormData): Promise<FormState> {
  const member = text(form, "member");
  if (!/^[0-9a-f-]{36}$/i.test(member)) return { problem: "That is not an account code. Ask your colleague to copy theirs from their workspace." };
  const result = await send(`/v1/organizations/${at(org)}/members/${at(member)}`, form, { role: text(form, "role") }, "PUT");
  if ("refused" in result) return result.refused;
  revalidatePath(`/work/organizations/${org}`);
  return { done: "Added." };
}

export async function removeMember(org: string, member: string, _: FormState, form: FormData): Promise<FormState> {
  const result = await send(`/v1/organizations/${at(org)}/members/${at(member)}/revoke`, form);
  if ("refused" in result) return result.refused;
  revalidatePath(`/work/organizations/${org}`);
  return { done: "Removed. Their access has ended." };
}

export async function decideOrganization(org: string, _: FormState, form: FormData): Promise<FormState> {
  const result = await send(`/v1/organizations/${at(org)}/decide`, form, { decision: text(form, "decision") });
  if ("refused" in result) return result.refused;
  revalidatePath("/work/editorial");
  return { done: "Saved." };
}

// ---------------------------------------------------------------- listings
function readListing(form: FormData): { listing: object; deadline: string | null } | { refused: FormState } {
  const timezone = text(form, "timezone");
  let deadline: string | null = null;
  if (form.get("has_deadline") === "yes") {
    const instant = instantOf(text(form, "deadline"), timezone);
    if (!instant) return { refused: { problem: "The deadline is not a real date and time.", fields: ["deadline"] } };
    deadline = instant.toISOString();
  }
  // The service checks all of this again. Here it is so that the answer can name the field.
  for (const name of ["source_url", "application_url"]) {
    if (!publicSite(text(form, name))) {
      return { refused: { problem: `${name === "source_url" ? "The page with the rules" : "The page where people apply"} needs the full address of a public website, starting with https://.` } };
    }
  }
  const countries = text(form, "countries").toUpperCase().split(/[\s,]+/).filter(Boolean);
  if (countries.length === 0 || countries.some((code) => !/^[A-Z]{2}$/.test(code))) {
    return { refused: { problem: "Write each country as two letters, such as IN for India." } };
  }
  const [youngest, oldest] = [number(form, "min_age"), number(form, "max_age")];
  if (youngest !== null && oldest !== null && youngest > oldest) {
    return { refused: { problem: "The youngest age is higher than the oldest age." } };
  }
  return {
    deadline,
    listing: {
      title: text(form, "title"), organizer: text(form, "organizer"), source_url: text(form, "source_url"),
      application_url: text(form, "application_url"), category: text(form, "category"), countries, mode: text(form, "mode"),
      eligibility: { min_age: youngest, max_age: oldest, description: text(form, "eligibility") },
      cost_status: text(form, "cost_status"), deadline, timezone, is_demo: form.get("is_demo") === "yes",
    },
  };
}

export async function createListing(org: string | null, _: FormState, form: FormData): Promise<FormState> {
  const read = readListing(form);
  if ("refused" in read) return read.refused;
  if (read.deadline && Date.parse(read.deadline) <= Date.now()) return { problem: "That deadline has already passed." };
  const result = await send<{ id: string }>(org ? `/v1/organizations/${at(org)}/opportunities` : "/v1/editorial/opportunities", form, read.listing);
  if ("refused" in result) return result.refused;
  redirect(`/work/listings/${result.answer.id}`);
}

export async function changeListing(id: string, revision: number, _: FormState, form: FormData): Promise<FormState> {
  const read = readListing(form);
  if ("refused" in read) return read.refused;
  const result = await send<WorkListing>(`/v1/opportunities/${at(id)}`, form, { expected_revision: revision, listing: read.listing }, "PUT");
  if ("refused" in result) return result.refused;
  revalidatePath(`/work/listings/${id}`);
  return { done: result.answer.status === "under_review" ? "Saved. It is out of the public list until an editor has looked again." : "Saved." };
}

export async function submitListing(id: string, revision: number, _: FormState, form: FormData): Promise<FormState> {
  const result = await send(`/v1/opportunities/${at(id)}/submit`, form, { expected_revision: revision });
  if ("refused" in result) return result.refused;
  revalidatePath(`/work/listings/${id}`);
  return { done: "Sent. An editor will compare it with your website." };
}

const CHECKS = ["source", "organizer", "destination", "facts"];

export async function decideListing(id: string, revision: number, _: FormState, form: FormData): Promise<FormState> {
  const decision = text(form, "decision");
  const approving = decision === "published" || decision === "recheck";
  if (approving && CHECKS.some((check) => form.get(`check_${check}`) !== "yes")) {
    return { problem: "Tick every check first. If one of them fails, send the listing back." };
  }
  const reason = text(form, "reason");
  const common = { expected_revision: revision, reason };
  const result = decision === "published" ? await send(`/v1/opportunities/${at(id)}/publish`, form, common)
    : decision === "recheck" ? await send(`/v1/opportunities/${at(id)}/recheck`, form, common)
    : await send(`/v1/opportunities/${at(id)}/decide`, form, { ...common, decision });
  if ("refused" in result) return result.refused;
  revalidatePath(`/work/listings/${id}`);
  revalidatePath("/opportunities");
  return { done: "Your decision is saved." };
}

// -------------------------------------------------------------- activities
function readActivity(form: FormData): { activity: object } | { refused: FormState } {
  const themes = form.getAll("themes").map(String);
  if (themes.length < 1 || themes.length > 4) return { refused: { problem: "Choose one to four things it is about." } };
  const steps = text(form, "steps").split("\n").map((step) => step.trim()).filter(Boolean);
  if (steps.length < 1 || steps.length > 8) return { refused: { problem: "Write one to eight steps, each on its own line." } };
  const [youngest, oldest] = [number(form, "min_age"), number(form, "max_age")];
  if (youngest !== null && oldest !== null && youngest > oldest) return { refused: { problem: "The youngest age is higher than the oldest age." } };
  return {
    activity: {
      title: text(form, "title"), purpose: text(form, "purpose"), themes, min_age: youngest, max_age: oldest, minutes: number(form, "minutes"), materials: text(form, "materials"),
      steps, adaptations: text(form, "adaptations"), safety: text(form, "safety") || null, source: text(form, "source"),
    },
  };
}
const activityPath = (id: string) => `/v1/editorial/activities/${at(id)}`;

export async function createActivity(_: FormState, form: FormData): Promise<FormState> {
  const read = readActivity(form);
  if ("refused" in read) return read.refused;
  const result = await send<{ id: string }>("/v1/editorial/activities", form, read.activity);
  if ("refused" in result) return result.refused;
  redirect(`/work/editorial/activities/${result.answer.id}`);
}

export async function changeActivity(id: string, revision: number, _: FormState, form: FormData): Promise<FormState> {
  const read = readActivity(form);
  if ("refused" in read) return read.refused;
  const result = await send(activityPath(id), form, { expected_revision: revision, activity: read.activity }, "PUT");
  if ("refused" in result) return result.refused;
  revalidatePath(`/work/editorial/activities/${id}`);
  return { done: "Saved." };
}

export async function submitActivity(id: string, revision: number, _: FormState, form: FormData): Promise<FormState> {
  const result = await send(`${activityPath(id)}/submit`, form, { expected_revision: revision });
  if ("refused" in result) return result.refused;
  revalidatePath(`/work/editorial/activities/${id}`);
  return { done: "Sent." };
}

export async function decideActivity(id: string, revision: number, _: FormState, form: FormData): Promise<FormState> {
  const decision = text(form, "decision");
  if ((decision === "published" || decision === "rechecked") && ["steps", "safe", "adapt", "words"].some((check) => form.get(`check_${check}`) !== "yes")) {
    return { problem: "Tick every check first. If one of them fails, send it back." };
  }
  const result = await send(`${activityPath(id)}/decide`, form, { expected_revision: revision, decision, reason: text(form, "reason") });
  if ("refused" in result) return result.refused;
  revalidatePath(`/work/editorial/activities/${id}`);
  return { done: "Your decision is saved." };
}

// ---------------------------------------------------------------- programs
export async function createProgram(org: string, _: FormState, form: FormData): Promise<FormState> {
  const result = await send<{ id: string }>(`/v1/organizations/${at(org)}/programs`, form, {
    title: text(form, "title"), min_age: number(form, "min_age"), max_age: number(form, "max_age"),
    allowed_fields: form.getAll("allowed_fields").map(String), retention_days: Number(text(form, "retention_days")),
  });
  if ("refused" in result) return result.refused;
  redirect(`/work/programs/${result.answer.id}`);
}

export async function setProgramState(id: string, _: FormState, form: FormData): Promise<FormState> {
  const result = await send(`/v1/programs/${at(id)}/state`, form, { state: text(form, "state") });
  if ("refused" in result) return result.refused;
  revalidatePath(`/work/programs/${id}`);
  return { done: "Saved." };
}

export async function decideApplication(id: string, _: FormState, form: FormData): Promise<FormState> {
  const result = await send(`/v1/applications/${at(id)}/decide`, form, { decision: text(form, "decision") });
  if ("refused" in result) return result.refused;
  revalidatePath(`/work/applications/${id}`);
  return { done: "Saved." };
}

// -------------------------------------------------------------- moderation
const casePath = (id: string) => `/v1/moderation/cases/${at(id)}`;

export async function takeCase(id: string, _: FormState, form: FormData): Promise<FormState> {
  const result = await send(`${casePath(id)}/take`, form);
  if ("refused" in result) return result.refused;
  revalidatePath(`/work/moderation/${id}`);
  return {};
}

export async function releaseCase(id: string, _: FormState, form: FormData): Promise<FormState> {
  const result = await send(`${casePath(id)}/release`, form);
  if ("refused" in result) return result.refused;
  redirect("/work/moderation");
}

export async function escalateCase(id: string, _: FormState, form: FormData): Promise<FormState> {
  const result = await send(`${casePath(id)}/escalate`, form);
  if ("refused" in result) return result.refused;
  revalidatePath(`/work/moderation/${id}`);
  return {};
}

export async function decideCase(id: string, _: FormState, form: FormData): Promise<FormState> {
  const action = text(form, "action");
  const days = number(form, "days");
  if (action === "suspend" && days === null) return { problem: "Say for how many days.", fields: ["days"] };
  const result = await send(`${casePath(id)}/decide`, form, { action, reason: text(form, "reason"), ...(action === "suspend" ? { days } : {}) });
  if ("refused" in result) return result.refused;
  redirect("/work/moderation");
}

export async function decideAppeal(id: string, _: FormState, form: FormData): Promise<FormState> {
  const result = await send(`${casePath(id)}/decide-appeal`, form, { overturn: form.get("overturn") === "yes", reason: text(form, "reason") });
  if ("refused" in result) return result.refused;
  redirect("/work/moderation");
}

const circleOf = (form: FormData) => ({ name: text(form, "name"), about: text(form, "about"), rules: text(form, "rules") });

export async function createCircle(_: FormState, form: FormData): Promise<FormState> {
  const result = await send<{ id: string }>("/v1/circles", form, circleOf(form));
  if ("refused" in result) return result.refused;
  redirect(`/work/moderation/circles/${result.answer.id}`);
}

export async function changeCircle(id: string, _: FormState, form: FormData): Promise<FormState> {
  const result = await send(`/v1/circles/${at(id)}`, form, circleOf(form), "PUT");
  if ("refused" in result) return result.refused;
  revalidatePath(`/work/moderation/circles/${id}`);
  return { done: "Saved." };
}

export async function setCircleState(id: string, _: FormState, form: FormData): Promise<FormState> {
  const result = await send(`/v1/circles/${at(id)}/state`, form, { state: text(form, "state") });
  if ("refused" in result) return result.refused;
  revalidatePath(`/work/moderation/circles/${id}`);
  return { done: "Saved." };
}

// --------------------------------------------------------------- mentoring
export async function createMentorProgram(org: string, _: FormState, form: FormData): Promise<FormState> {
  const result = await send(`/v1/organizations/${at(org)}/mentor-programs`, form, {
    title: text(form, "title"), scope: text(form, "scope"), boundaries: text(form, "boundaries"), weeks: Number(text(form, "weeks")),
  });
  if ("refused" in result) return result.refused;
  revalidatePath(`/work/organizations/${org}/mentoring`);
  return { done: "Saved. Open it when you are ready for mentors." };
}

export async function setMentorProgramState(org: string, id: string, _: FormState, form: FormData): Promise<FormState> {
  const result = await send(`/v1/mentor-programs/${at(id)}/state`, form, { state: text(form, "state") });
  if ("refused" in result) return result.refused;
  revalidatePath(`/work/organizations/${org}/mentoring`);
  return { done: "Saved." };
}

export async function acceptMentor(org: string, id: string, _: FormState, form: FormData): Promise<FormState> {
  const on = text(form, "on");
  const checks = form.getAll("what").map((what) => ({ what: String(what), on }));
  if (checks.length === 0) return { problem: "Tick the checks you have finished." };
  const result = await send(`/v1/mentors/${at(id)}/accept`, form, { checks });
  if ("refused" in result) return result.refused;
  revalidatePath(`/work/organizations/${org}/mentoring`);
  return { done: "Accepted." };
}

export async function endMentor(org: string, id: string, _: FormState, form: FormData): Promise<FormState> {
  const result = await send(`/v1/mentors/${at(id)}/end`, form);
  if ("refused" in result) return result.refused;
  revalidatePath(`/work/organizations/${org}/mentoring`);
  return { done: "Ended. Their conversations are closed." };
}

// -------------------------------------------------------------- operations
export async function stopFeature(feature: "circles" | "assistance", _: FormState, form: FormData): Promise<FormState> {
  const result = await send("/v1/operations/stop", form, { feature, reason: text(form, "reason") });
  if ("refused" in result) return result.refused;
  revalidatePath("/work/operations");
  return { done: "Stopped." };
}
