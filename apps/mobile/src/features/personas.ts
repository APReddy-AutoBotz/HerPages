import { addDays, resolveStageForAge, type CivilDate } from "@herpages/domain";
import type { PageInput, VaultStore } from "@herpages/vault-core";
import type { InterestId } from "@herpages/catalog";
import lifecycle from "../../../../contracts/lifecycle.json";
import type { ChapterId } from "@/theme/theme";

export const CHAPTERS = lifecycle.stages as { id: ChapterId; label: string; minAge: number; maxAge: number | null }[];

export function chapterLabel(id: ChapterId): string {
  return CHAPTERS.find((chapter) => chapter.id === id)?.label ?? id;
}

/** A style suggestion. It never decides what someone may do. */
export function suggestedChapter(age: number | null): ChapterId | null {
  return age === null ? null : resolveStageForAge(age, CHAPTERS);
}

interface SamplePage extends Omit<PageInput, "occurredOn" | "isMilestone"> {
  daysAgo: number;
  isMilestone?: boolean;
}

/** Invented people from docs/fixtures/synthetic-personas.json, with invented Pages. */
export interface Persona {
  id: string;
  age: number;
  label: string;
  /** Shown as a guardian's view of a child, never as the child's own account. */
  guardianView: boolean;
  interests: InterestId[];
  goal: { title: string; reason: string; steps: string[] } | null;
  pages: SamplePage[];
}

const p = (daysAgo: number, title: string, body: string, tags: string[] = [], isMilestone = false): SamplePage => ({ daysAgo, title, body, tags, isMilestone });

export const PERSONAS: readonly Persona[] = [
  { id: "demo-05", age: 5, label: "a five-year-old's story", guardianView: true, interests: ["art", "music"], goal: null, pages: [
    p(3, "Drew our street", "Every house had a face. Ours was smiling and had a hat.", ["drawing"]),
    p(40, "First day without holding on", "She let go of my hand at the gate and did not look back. I did.", ["school"], true) ] },
  { id: "demo-08", age: 8, label: "an eight-year-old's shared activities", guardianView: true, interests: ["nature", "science"], goal: { title: "Grow mint on the windowsill", reason: "For lemonade", steps: ["Find a glass", "Ask for a stem"] }, pages: [
    p(1, "Shadow clock", "The stones made a curve, not a line. We argued about why.", ["science"]),
    p(20, "Lost tooth number four", "Swallowed it with a guava.", [], true) ] },
  { id: "demo-12", age: 12, label: "a curious twelve-year-old", guardianView: true, interests: ["science", "writing"], goal: { title: "Finish my comic", reason: "It has been three months", steps: ["Ink page six"] }, pages: [
    p(2, "Comic, page five", "The robot can cook now but everything tastes of metal.", ["comic"]),
    p(60, "Asked the first question", "In front of everyone at the science fair.", ["school"], true) ] },
  { id: "demo-15", age: 15, label: "a fifteen-year-old finding her voice", guardianView: true, interests: ["music", "languages"], goal: { title: "Sing at the winter evening", reason: "I want to know if I can", steps: ["Pick two songs"] }, pages: [
    p(4, "Practice", "My voice cracked on the high part. Meera said keep the crack.", ["music"]) ] },
  { id: "demo-17", age: 17, label: "a seventeen-year-old in Horizon", guardianView: true, interests: ["technology", "work"], goal: { title: "Choose where to apply", reason: "", steps: ["Compare three courses", "Ask about fees"] }, pages: [
    p(6, "Open day", "The labs were loud. I liked that.", ["college"]) ] },
  { id: "demo-18", age: 18, label: "an eighteen-year-old, now independent", guardianView: false, interests: ["technology", "work"], goal: { title: "Open my own bank account", reason: "Because it's mine", steps: ["Gather the documents"] }, pages: [
    p(1, "Eighteen", "Same room, same fan, same me. Different signature.", [], true) ] },
  { id: "demo-23", age: 23, label: "a twenty-three-year-old in her first job", guardianView: false, interests: ["work", "sport"], goal: { title: "Speak up in the Monday meeting", reason: "I had the answer last week and stayed quiet", steps: ["Write one point beforehand"] }, pages: [
    p(2, "Badminton again", "Lost all three games. Laughed through the third.", ["friends"]),
    p(90, "First salary", "Bought my mother a pressure cooker. She cried at the shop.", ["work", "family"], true) ] },
  { id: "demo-33", age: 33, label: "a thirty-three-year-old choosing her goals", guardianView: false, interests: ["writing", "nature"], goal: { title: "Write every Sunday", reason: "It's the only hour that is mine", steps: ["Clear the small table"] }, pages: [
    p(5, "The small table", "Moved the ironing. Put a plant there so nobody puts it back.", ["home"]) ] },
  { id: "demo-44", age: 44, label: "a forty-four-year-old starting again", guardianView: false, interests: ["work", "business"], goal: { title: "Go back to paid work", reason: "Ten years is a long break, not an ending", steps: ["List what I already do", "Talk to Farah about her office"] }, pages: [
    p(3, "The list", "Budgets, transport, two exams, one hospital. That is project management.", ["work"]),
    p(400, "Learned to drive", "At 43, in the rain, with a very quiet instructor.", [], true) ] },
  { id: "demo-58", age: 58, label: "a fifty-eight-year-old learning something new", guardianView: false, interests: ["technology", "volunteering"], goal: { title: "Finish the coding course", reason: "To make my own website for the garden club", steps: ["Lesson nine"] }, pages: [
    p(2, "It printed hello", "Four evenings for one word. Worth it.", ["learning"], true) ] },
  { id: "demo-72", age: 72, label: "a seventy-two-year-old telling her stories", guardianView: false, interests: ["writing", "cooking", "music"], goal: { title: "Write down my mother's pickles", reason: "Nobody measured anything", steps: ["Ring my sister about the salt"] }, pages: [
    p(1, "Salt", "She says a fistful. Whose fist?", ["recipes", "family"]),
    p(18_900, "The night train", "I was twenty and had never slept sitting up. A woman I did not know shared her blanket and her opinions.", ["travel"], true) ] },
];

export async function fillWithSampleData(store: VaultStore, persona: Persona, today: CivilDate): Promise<void> {
  // A birthday thirty days ago gives exactly the persona's age today.
  const anniversary = addDays(today, -30);
  const birthDate = `${Number(anniversary.slice(0, 4)) - persona.age}${anniversary.slice(4).replace("02-29", "02-28")}`;
  await store.setSetting("profile", { name: "", birthDate });
  await store.setSetting("preferences", { chapter: suggestedChapter(persona.age) });
  await store.setInterests(persona.interests);
  for (const page of [...persona.pages].reverse()) {
    await store.createPage({ title: page.title, body: page.body, tags: page.tags, isMilestone: page.isMilestone ?? false, occurredOn: addDays(today, -page.daysAgo) });
  }
  if (persona.goal) {
    const goal = await store.createGoal({ title: persona.goal.title, reason: persona.goal.reason, targetDate: null });
    for (const step of persona.goal.steps) await store.addGoalStep(goal.id, step);
  }
}
