import type { WeeklyReminder } from "@herpages/domain";

/** What the phone can do about reminders. The browser demo can do nothing. */
export interface PhoneReminders {
  available: boolean;
  /** Whether the phone lets HerPages notify at the moment. */
  allowed(): Promise<boolean>;
  /** Asks the person. The phone stops asking after two refusals and just answers no. */
  ask(): Promise<boolean>;
  /** Replaces everything planned before, so nothing can ever be planned twice. */
  plan(moments: WeeklyReminder[]): Promise<void>;
}

export const phoneReminders: PhoneReminders = {
  available: false,
  allowed: async () => false,
  ask: async () => false,
  plan: async () => undefined,
};
