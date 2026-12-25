/**
 * Checks on what a person typed, before anything is sent. They are word lists: they catch
 * ordinary cases and miss unusual ones, so the disclosure screen and the limits on what can
 * be typed at all still carry the weight. They never decide that someone is safe.
 */
export type Screening = "ok" | "help_first" | "about_someone_else" | "private_details";

const DANGER = [
  /\b(kill|hurt|harm|cut)(ing)?\s+(myself|me|us)\b/, /\bsuicid/, /\b(end|take|ending|taking)\s+my\s+(own\s+)?life\b/, /\bwant(ed)?\s+to\s+die\b/,
  /\b(he|she|they|husband|father|brother|in-?laws?|boyfriend|partner|uncle)\b.{0,40}\b(hits?|hitting|beats?|beating|chok(es?|ing)|rap(ed?|ing)|threaten(s|ed|ing)?|lock(s|ed)?\s+me)\b/,
  /\b(i('m| am)|being)\s+(being\s+)?(followed|stalked|beaten|abused|trafficked|threatened|blackmailed)\b/, /\bnot\s+safe\s+(at\s+home|here|right\s+now)\b/,
  /ఆత్మహత్య|చనిపోవాలి|చంపేస్తా|కొడుతున్నా/, /आत्महत्या|मरना चाहती|मार डालेगा|पीटता/,
];
const SOMEONE_ELSE = [
  /\b(my|our|her|his)\s+(\w+\s+){0,2}(daughter|son|child|children|kids?|baby|toddler|niece|nephew|granddaughter|grandson|grandchild(ren)?|sister|brother|student|pupil)s?\b/,
  /\b(she|he)('s| is)\s+(only\s+)?([1-9]|1[0-7])\b/, /\b([1-9]|1[0-7])[-\s]?(year|yr)s?[-\s]?olds?\b/, /\bi('m| am)\s+([1-9]|1[0-7])\b(?!\s*(%|km|kg|weeks?|months?|days?|hours?|minutes?))/,
  /నా (కూతురు|కుమార్తె|కొడుకు|బిడ్డ)/, /मेरी बेटी|मेरा बेटा|मेरे बच्चे/,
];
const PRIVATE = [/@/, /https?:|www\./, /\b(password|passcode|otp|cvv|aadhaar|aadhar|passport\s+(no|number)|pan\s+card)\b/];

export function screenTyped(text: string): Screening {
  const plain = text.toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, " ");
  // Danger first: help matters more than any rule about what may be sent.
  if (DANGER.some((rule) => rule.test(plain))) return "help_first";
  if (SOMEONE_ELSE.some((rule) => rule.test(plain))) return "about_someone_else";
  if (PRIVATE.some((rule) => rule.test(plain)) || /\d{8}/.test(plain.replace(/[\s().-]/g, ""))) return "private_details";
  return "ok";
}
