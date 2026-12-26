import { PublishedActivity } from "@herpages/contracts";
import type { InterestId } from "./interests.js";

export interface Activity {
  id: string;
  title: string;
  purpose: string;
  interests: InterestId[];
  minAge: number;
  maxAge: number | null;
  minutes: number;
  materials: string;
  steps: string[];
  adaptations: string;
  safety: string | null;
  source: string;
  /** "demo" for those that ship with the app. Only the service hands out reviewed ones (FR-026), and it never says who reviewed them. */
  review: { state: "demo" } | { state: "reviewed"; reviewedOn: string; nextReviewOn: string };
}

const demo = { source: "Written for the HerPages demo", review: { state: "demo" } } as const;

export const DEMO_ACTIVITIES: readonly Activity[] = [
  {
    id: "act-small-map", title: "Draw a map of a place you know well", interests: ["art", "nature"], minAge: 6, maxAge: null, minutes: 30,
    purpose: "Notice detail in somewhere familiar.", materials: "Paper and anything that makes a mark.",
    steps: ["Pick a place: a room, a lane, a garden.", "Mark three things most people walk past.", "Name one spot after a memory."],
    adaptations: "Describe the map aloud and record it, or build it with objects on a table.", safety: null, ...demo,
  },
  {
    id: "act-recipe-story", title: "Write down a recipe the way it is told", interests: ["cooking", "writing"], minAge: 10, maxAge: null, minutes: 40,
    purpose: "Keep a family dish, including the parts that are never measured.", materials: "Someone who knows the dish, or your own memory.",
    steps: ["Ask how it is made and write the exact words.", "Note who taught it and where.", "Cook it, or plan when you will."],
    adaptations: "Record a voice call and write it up later.", safety: "Cooking with heat or knives needs an adult nearby for anyone under 13.", ...demo,
  },
  {
    id: "act-shadow-clock", title: "Make a shadow clock", interests: ["science"], minAge: 8, maxAge: 15, minutes: 45,
    purpose: "See the Sun's path without any equipment.", materials: "A stick, stones and a sunny spot.",
    steps: ["Stand the stick upright.", "Mark the tip of its shadow every hour.", "Guess where the next stone will go before you look."],
    adaptations: "Use a bottle on a windowsill if going outside is difficult.", safety: "Never look straight at the Sun.", ...demo,
  },
  {
    id: "act-ten-lines", title: "Write ten lines about today, then keep one", interests: ["writing"], minAge: 10, maxAge: null, minutes: 15,
    purpose: "Find the sentence that matters.", materials: "Nothing but this app or a notebook.",
    steps: ["Write ten short lines without stopping.", "Read them once.", "Save the one you would miss."],
    adaptations: "Say the lines aloud instead of typing.", safety: null, ...demo,
  },
  {
    id: "act-talk-to-someone", title: "Ask someone what their working day is like", interests: ["work", "business"], minAge: 16, maxAge: null, minutes: 30,
    purpose: "Learn about a job from a person, not a title.", materials: "Someone you already know and trust.",
    steps: ["Choose one person whose work you are curious about.", "Ask what they did yesterday, hour by hour.", "Write down what surprised you."],
    adaptations: "Send three questions by message if a call is tiring.", safety: null, ...demo,
  },
  {
    id: "act-skill-list", title: "List what you can already do", interests: ["work"], minAge: 18, maxAge: null, minutes: 25,
    purpose: "Give yourself credit before writing a CV or trying something new.", materials: "A blank Page.",
    steps: ["Write what you did in the last year, paid or not.", "Name the skill behind each one.", "Circle two you want to use more."],
    adaptations: "Ask a friend to list them for you and compare.", safety: null, ...demo,
  },
  {
    id: "act-tiny-shop", title: "Sketch a very small business", interests: ["business"], minAge: 14, maxAge: null, minutes: 40,
    purpose: "Test an idea on paper, where mistakes are free.", materials: "One sheet of paper.",
    steps: ["Say who it helps and with what.", "Write what one sale would cost you and earn you.", "List the first three people you would ask."],
    adaptations: "Do it as a conversation and let someone else write.", safety: null, ...demo,
  },
  {
    id: "act-new-words", title: "Learn five words from a language near you", interests: ["languages"], minAge: 6, maxAge: null, minutes: 20,
    purpose: "Start with words you can use this week.", materials: "A neighbour, a friend or a shop sign.",
    steps: ["Choose five things you see every day.", "Learn how each is said.", "Use one in a real conversation."],
    adaptations: "Learn them as signs if you use sign language.", safety: null, ...demo,
  },
  {
    id: "act-kitchen-music", title: "Make a rhythm from kitchen sounds", interests: ["music"], minAge: 5, maxAge: null, minutes: 15,
    purpose: "Play without needing an instrument.", materials: "Spoons, lids, boxes.",
    steps: ["Find three different sounds.", "Repeat a pattern of four beats.", "Change one sound and listen again."],
    adaptations: "Feel the beat by tapping a table if sound is not useful to you.", safety: null, ...demo,
  },
  {
    id: "act-slow-walk", title: "Take a slow walk and collect five colours", interests: ["nature", "sport"], minAge: 5, maxAge: null, minutes: 30,
    purpose: "Move gently and look closely.", materials: "Comfortable shoes.",
    steps: ["Choose a short route.", "Find five different natural colours.", "Save the best one as a Page."],
    adaptations: "Do it from a chair, a balcony or a window.", safety: "Choose a place and time you feel safe in, and tell someone if you are going alone.", ...demo,
  },
  {
    id: "act-explain-tech", title: "Teach someone one thing on their phone", interests: ["technology", "volunteering"], minAge: 13, maxAge: null, minutes: 30,
    purpose: "Teaching shows you what you know.", materials: "A phone and a patient friend.",
    steps: ["Ask what they find annoying.", "Let them hold the phone the whole time.", "Write the steps down for them."],
    adaptations: "Do it over a call and describe each step.", safety: "Never ask for or type in someone else's password.", ...demo,
  },
  {
    id: "act-plant-again", title: "Grow something from a kitchen scrap", interests: ["nature", "cooking", "science"], minAge: 6, maxAge: null, minutes: 20,
    purpose: "Watch slow change over two weeks.", materials: "Spring onion ends or mint stems, and a glass of water.",
    steps: ["Stand the cutting in water.", "Put it in light and change the water every two days.", "Photograph or describe it each week."],
    adaptations: "Put it at a height you can reach without bending.", safety: null, ...demo,
  },
  {
    id: "act-turning-point", title: "Tell the story of a turning point", interests: ["writing"], minAge: 18, maxAge: null, minutes: 40,
    purpose: "Keep a story in your own words, for you or for someone you choose later.", materials: "Quiet time.",
    steps: ["Choose one day that changed what came next.", "Write what you saw and heard, not only what happened.", "Decide whether it stays private. It does unless you say otherwise."],
    adaptations: "Tell it in short parts over several days.", safety: "Stop whenever you like. If a memory is heavy, the Help tab lists people you can talk to.", ...demo,
  },
  {
    id: "act-hour-to-give", title: "Offer one hour of something you know", interests: ["volunteering", "work"], minAge: 18, maxAge: null, minutes: 60,
    purpose: "Find out whether you enjoy guiding others.", materials: "One skill and one person who wants it.",
    steps: ["Pick something you can show in an hour.", "Agree a time and what they want from it.", "Ask what helped most."],
    adaptations: "Do it by phone.", safety: "Meet people you do not know well in a public place.", ...demo,
  },
];

/** An activity from the service, checked again here. Null if this app doesn't understand it. */
export function publishedActivity(record: unknown): Activity | null {
  const { success, data: a } = PublishedActivity.safeParse(record);
  return success ? {
    id: a.id, title: a.title, purpose: a.purpose, interests: a.themes, minAge: a.min_age, maxAge: a.max_age, minutes: a.minutes, materials: a.materials,
    steps: a.steps, adaptations: a.adaptations, safety: a.safety, source: a.source, review: { state: "reviewed", reviewedOn: a.verified_at, nextReviewOn: a.next_review_at },
  } : null;
}

/** An old copy on a phone cannot keep an activity going after its next check was due. */
export const activityIsCurrent = ({ review }: Activity, now: Date) => review.state === "demo" || Date.parse(review.nextReviewOn) > now.getTime();
