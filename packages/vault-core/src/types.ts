import type { CivilDate, RoutineRule } from "@herpages/domain";

export interface PageInput {
  title: string;
  body: string;
  occurredOn: CivilDate;
  tags: string[];
  isMilestone: boolean;
}

export interface Page extends PageInput {
  id: string;
  revision: number;
  createdAt: string;
  updatedAt: string;
}

export interface Draft {
  id: string;
  /** The Page being edited, or null for a new one. */
  pageId: string | null;
  input: PageInput;
  updatedAt: string;
}

/** A photo attached to a Page. The bytes live in their own encrypted file. */
export interface Media {
  id: string;
  pageId: string;
  fileName: string;
  /** Hex key for this one file. The encrypted database is what protects it. */
  dataKey: string;
  mimeType: string;
  byteLength: number;
  altText: string;
  createdAt: string;
}

/** Everything she has done that her plant shows, without the words of a Page. */
export interface Growth {
  id: string;
  kind: "page" | "step" | "goal";
  /** Where to go when it is pressed: the Page or the goal. */
  source: string;
  title: string;
  /** The day a Page is about, or the day a step or goal was done. */
  day: string;
  /** A milestone or a goal she reached. */
  remarkable: boolean;
}

export interface PageFilter {
  query?: string;
  tag?: string;
  milestonesOnly?: boolean;
  limit?: number;
  offset?: number;
}

export type GoalStatus = "active" | "paused" | "done";

/** What a goal is about. Only she says so; it is never guessed from her words. */
export const GOAL_AREAS = ["learning", "work", "health", "making", "people", "helping"] as const;
export type GoalArea = (typeof GOAL_AREAS)[number];

export interface GoalStep {
  id: string;
  title: string;
  doneAt: string | null;
}

export interface Goal {
  id: string;
  title: string;
  reason: string;
  status: GoalStatus;
  area: GoalArea | null;
  targetDate: CivilDate | null;
  /** When she marked it as done. */
  reachedAt: string | null;
  steps: GoalStep[];
  createdAt: string;
  updatedAt: string;
}

export interface GoalInput {
  title: string;
  reason: string;
  area: GoalArea | null;
  targetDate: CivilDate | null;
}

export type ActivityChoice = "done" | "skipped";

export interface RoutineInput {
  title: string;
  rule: RoutineRule;
}

export interface Routine extends RoutineInput {
  id: string;
  enabled: boolean;
  /** Occurrence key to answer. Unanswered days are simply absent, never counted against anyone. */
  answers: Record<CivilDate, ActivityChoice>;
}

export interface SavedOpportunity {
  opportunityId: string;
  savedAt: string;
  note: string;
}

export class ValidationError extends Error {
  constructor(
    readonly field: string,
    readonly code: string,
  ) {
    super(`${field}: ${code}`);
    this.name = "ValidationError";
  }
}

export class StaleRevisionError extends Error {
  constructor() {
    super("This Page changed since it was opened");
    this.name = "StaleRevisionError";
  }
}
