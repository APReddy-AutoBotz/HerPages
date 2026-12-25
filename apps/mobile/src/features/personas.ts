import { addDays, resolveStageForAge, type CivilDate } from "@herpages/domain";
import type { GoalArea, PageInput, VaultStore } from "@herpages/vault-core";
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
  /** What she says matters to her. It chooses her plant. */
  matters: GoalArea;
  goal: { title: string; area: GoalArea; reason: string; done: string[]; steps: string[] } | null;
  /** Goals she has reached, with the steps that led there. */
  reached: { title: string; area: GoalArea; steps: string[] }[];
  pages: SamplePage[];
}

const p = (daysAgo: number, title: string, body: string, tags: string[] = [], isMilestone = false): SamplePage => ({ daysAgo, title, body, tags, isMilestone });

export const PERSONAS: readonly Persona[] = [
  { id: "demo-05", age: 5, label: "a five-year-old's story", guardianView: true, matters: "making", interests: ["art", "music"], goal: null,
    reached: [{ title: "Paint a whole page", area: "making", steps: ["Mix a new green", "Fill the sky"] }, { title: "Sing at the school gate", area: "making", steps: ["Learn two lines"] }],
    pages: [
    p(3, "Drew our street", "Every house had a face. Ours was smiling and had a hat.", ["drawing"]),
    p(40, "First day without holding on", "She let go of my hand at the gate and did not look back. I did.", ["school"], true) ] },
  { id: "demo-08", age: 8, label: "an eight-year-old's shared activities", guardianView: true, matters: "learning", interests: ["nature", "science"], goal: { title: "Grow mint on the windowsill", area: "helping", reason: "For lemonade", done: ["Choose the sunny window"], steps: ["Find a glass", "Ask for a stem"] },
    reached: [{ title: "Read a whole book alone", area: "learning", steps: ["Read for ten minutes", "Finish chapter one", "Reach the last page"] }],
    pages: [
    p(1, "Shadow clock", "The stones made a curve, not a line. We argued about why.", ["science"]),
    p(20, "Lost tooth number four", "Swallowed it with a guava.", [], true) ] },
  { id: "demo-12", age: 12, label: "a curious twelve-year-old", guardianView: true, matters: "learning", interests: ["science", "writing"], goal: { title: "Finish my comic", area: "making", reason: "It has been three months", done: ["Draw the robot from the side", "Ink page five"], steps: ["Ink page six"] },
    reached: [{ title: "Ask a question at the science fair", area: "learning", steps: ["Write three questions", "Choose the best one"] }],
    pages: [
    p(2, "Comic, page five", "The robot can cook now but everything tastes of metal.", ["comic"]),
    p(60, "Asked the first question", "In front of everyone at the science fair.", ["school"], true) ] },
  { id: "demo-15", age: 15, label: "a fifteen-year-old finding her voice", guardianView: true, matters: "making", interests: ["music", "languages"], goal: { title: "Sing at the winter evening", area: "making", reason: "I want to know if I can", done: ["Ask Meera to play", "Sing for my aunt"], steps: ["Pick two songs"] },
    reached: [{ title: "Learn four chords", area: "making", steps: ["C and G", "A minor", "Change without looking"] }],
    pages: [
    p(4, "Practice", "My voice cracked on the high part. Meera said keep the crack.", ["music"]) ] },
  { id: "demo-17", age: 17, label: "a seventeen-year-old in Horizon", guardianView: true, matters: "learning", interests: ["technology", "work"], goal: { title: "Choose where to apply", area: "learning", reason: "", done: ["Visit the open day", "Write down what I liked"], steps: ["Compare three courses", "Ask about fees"] },
    reached: [{ title: "Finish the bridge model", area: "learning", steps: ["Cut the sticks", "Test it with books"] }],
    pages: [
    p(6, "Open day", "The labs were loud. I liked that.", ["college"]) ] },
  { id: "demo-18", age: 18, label: "an eighteen-year-old, now independent", guardianView: false, matters: "work", interests: ["technology", "work"], goal: { title: "Open my own bank account", area: "work", reason: "Because it's mine", done: ["Ask which bank is nearest"], steps: ["Gather the documents"] },
    reached: [{ title: "Get my own library card", area: "learning", steps: ["Find the form", "Take a photograph"] }, { title: "Learn to cook three dinners", area: "health", steps: ["Dal", "Lemon rice", "Egg curry"] }],
    pages: [
    p(1, "Eighteen", "Same room, same fan, same me. Different signature.", [], true) ] },
  { id: "demo-23", age: 23, label: "a twenty-three-year-old in her first job", guardianView: false, matters: "work", interests: ["work", "sport"], goal: { title: "Speak up in the Monday meeting", area: "work", reason: "I had the answer last week and stayed quiet", done: ["Read the notes the evening before", "Sit near the front", "Ask one question"], steps: ["Write one point beforehand"] },
    reached: [{ title: "Find a first job", area: "work", steps: ["Rewrite my letter", "Practise with Asha", "Go to two interviews"] }, { title: "Play again", area: "health", steps: ["Buy shuttlecocks"] }],
    pages: [
    p(2, "Badminton again", "Lost all three games. Laughed through the third.", ["friends"]),
    p(90, "First salary", "Bought my mother a pressure cooker. She cried at the shop.", ["work", "family"], true) ] },
  { id: "demo-33", age: 33, label: "a thirty-three-year-old choosing her goals", guardianView: false, matters: "making", interests: ["writing", "nature"], goal: { title: "Write every Sunday", area: "making", reason: "It's the only hour that is mine", done: ["Tell everyone Sunday is taken", "Buy a pen I like"], steps: ["Clear the small table"] },
    reached: [{ title: "Read twelve books in a year", area: "learning", steps: ["Join the library", "Read before sleeping"] }, { title: "Finish one short story", area: "making", steps: ["Write a bad first page", "Write the ending"] }],
    pages: [
    p(5, "The small table", "Moved the ironing. Put a plant there so nobody puts it back.", ["home"]) ] },
  { id: "demo-44", age: 44, label: "a forty-four-year-old starting again", guardianView: false, matters: "work", interests: ["work", "business"], goal: { title: "Go back to paid work", area: "work", reason: "Ten years is a long break, not an ending", done: ["Find my old certificates", "Ask Noor about her office", "Learn the new spreadsheet", "Practise saying what I do"], steps: ["List what I already do", "Talk to Farah about her office"] },
    reached: [{ title: "Learn to drive", area: "people", steps: ["Book the first lesson", "Drive in the rain", "Drive my father home"] }],
    pages: [
    p(3, "The list", "Budgets, transport, two exams, one hospital. That is project management.", ["work"]),
    p(400, "Swam the whole length", "At 43, in a borrowed cap, holding my breath for most of it.", [], true) ] },
  { id: "demo-58", age: 58, label: "a fifty-eight-year-old learning something new", guardianView: false, matters: "learning", interests: ["technology", "volunteering"], goal: { title: "Finish the coding course", area: "learning", reason: "To make my own website for the garden club", done: ["Lesson six", "Lesson seven", "Lesson eight"], steps: ["Lesson nine"] },
    reached: [{ title: "Start the garden club", area: "helping", steps: ["Ask four neighbours", "Clear the corner plot", "Plant the first row"] }],
    pages: [
    p(2, "It printed hello", "Four evenings for one word. Worth it.", ["learning"], true) ] },
  { id: "demo-72", age: 72, label: "a seventy-two-year-old telling her stories", guardianView: false, matters: "people", interests: ["writing", "cooking", "music"], goal: { title: "Write down my mother's pickles", area: "people", reason: "Nobody measured anything", done: ["Find the old jar", "Write down the mango one"], steps: ["Ring my sister about the salt"] },
    reached: [{ title: "Teach my granddaughter to make rotis", area: "people", steps: ["Buy a small rolling pin", "Laugh at the first map-shaped one"] }, { title: "Walk to the lake every week", area: "health", steps: ["Find good shoes"] }],
    pages: [
    p(1, "Salt", "She says a fistful. Whose fist?", ["recipes", "family"]),
    p(18_900, "The night train", "I was twenty and had never slept sitting up. A woman I did not know shared her blanket and her opinions.", ["travel"], true) ] },
];

/** How many leaves her plant has: Pages, finished steps and goals she reached. */
export const grownBy = ({ pages, goal, reached }: Persona) => pages.length + (goal?.done.length ?? 0) + reached.reduce((sum, one) => sum + one.steps.length + 1, 0);

/** Adds the steps and finishes the first `done` of them. */
async function addSteps(store: VaultStore, goalId: string, steps: readonly string[], done: number): Promise<void> {
  for (const step of steps) await store.addGoalStep(goalId, step);
  const added = (await store.listGoals()).find((goal) => goal.id === goalId)?.steps ?? [];
  for (const { id } of added.slice(0, done)) await store.setStepDone(id, true);
}

/** Lets the days pass while a sample life is written down, so that it did not all happen in one minute. */
export function sampleClock(now: () => Date): { now: () => Date; stop: () => void } {
  const real = now().getTime(), HOUR = 3_600_000;
  let at: number | null = real - 60 * 24 * HOUR;
  return { now: () => (at === null ? now() : new Date((at = Math.min(real, at + 9 * HOUR)))), stop: () => void (at = null) };
}

export async function fillWithSampleData(store: VaultStore, persona: Persona, today: CivilDate): Promise<void> {
  // A birthday thirty days ago gives exactly the persona's age today.
  const anniversary = addDays(today, -30);
  const birthDate = `${Number(anniversary.slice(0, 4)) - persona.age}${anniversary.slice(4).replace("02-29", "02-28")}`;
  await store.setSetting("profile", { name: "", birthDate });
  await store.setSetting("preferences", { chapter: suggestedChapter(persona.age), matters: persona.matters });
  await store.setInterests(persona.interests);
  for (const { title, area, steps } of persona.reached) {
    const goal = await store.createGoal({ title, area, reason: "", targetDate: null });
    await addSteps(store, goal.id, steps, steps.length);
    await store.setGoalStatus(goal.id, "done");
  }
  // The steps of her goal were taken in the last weeks, so older Pages come before them and new ones after.
  const older = [...persona.pages].reverse().filter((page) => page.daysAgo > 30), newer = [...persona.pages].reverse().filter((page) => page.daysAgo <= 30);
  const write = async (pages: Persona["pages"]) => {
    for (const page of pages) await store.createPage({ title: page.title, body: page.body, tags: page.tags, isMilestone: page.isMilestone ?? false, occurredOn: addDays(today, -page.daysAgo) });
  };
  await write(older);
  if (persona.goal) {
    const goal = await store.createGoal({ title: persona.goal.title, area: persona.goal.area, reason: persona.goal.reason, targetDate: null });
    await addSteps(store, goal.id, [...persona.goal.done, ...persona.goal.steps], persona.goal.done.length);
  }
  await write(newer);
}
