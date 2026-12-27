import { en } from "./en";

/** Every agreement the app shows, by the purpose it is recorded under. The service keeps a fingerprint of each. */
export const agreements = {
  encrypted_backup: en.account.notice,
  child_history: en.family.notice,
  program_application: en.online.programs.notice,
  adult_ai_selected: en.online.helper.notice,
  adult_safety_session: en.online.checkIns.notice,
  adult_community: en.online.circles.notice,
};
