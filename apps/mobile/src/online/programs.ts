import { copy } from "@/copy";

const t = copy.online.programs;

export interface Program {
  id: string;
  title: string;
  organizer: string;
  min_age: number | null;
  max_age: number | null;
  allowed_fields: string[];
  retention_days: number;
  state: string;
}
export interface Application {
  id: string;
  program_id: string;
  program_title: string;
  organizer: string;
  state: string;
  submitted_at: string;
  retention_until: string;
}

export const ageText = ({ min_age, max_age }: Pick<Program, "min_age" | "max_age">) => (min_age === null && max_age === null ? t.anyAge : t.ages(min_age, max_age));

/** The questions this app knows how to ask an adult, in the program's own order. A guardian's address is not one of them. */
export const askable = (program: Program) => program.allowed_fields.filter((name) => name in t.fields);

/** What would really be sent: only what she filled in, without stray spaces. */
export function answersOf(program: Program, typed: Record<string, string>): Record<string, string> {
  return Object.fromEntries(askable(program).flatMap((name) => {
    const text = (typed[name] ?? "").trim();
    return text ? [[name, text]] : [];
  }));
}
