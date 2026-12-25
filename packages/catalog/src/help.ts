/**
 * Official help numbers for India, bundled so they work offline, logged out and
 * without payment. Every entry was read on an Indian government page on the
 * date shown. A person must place a test call before public release.
 */
export interface HelpResource {
  id: string;
  number: string;
  name: string;
  description: string;
  emergency: boolean;
  sourceName: string;
  sourceUrl: string;
  checkedOn: string;
}

export const HELP_COUNTRY = "India";
export const HELP_REVIEW_DAYS = 90;

const ncw = { sourceName: "National Commission for Women", sourceUrl: "https://www.ncw.gov.in/other-useful-helplines/", checkedOn: "2026-12-25" };
const depwd = { sourceName: "Department of Empowerment of Persons with Disabilities", sourceUrl: "https://depwd.gov.in/en/others-helplines/", checkedOn: "2026-12-25" };

export const HELP_RESOURCES: readonly HelpResource[] = [
  { id: "in-112", number: "112", name: "Emergency", description: "Police, fire and medical emergencies, anywhere in India.", emergency: true, sourceName: "112 India", sourceUrl: "https://112.gov.in/", checkedOn: "2026-12-25" },
  { id: "in-181", number: "181", name: "Women Helpline", description: "Help for women, day or night. Can connect you to police, hospitals, legal aid and One Stop Centres.", emergency: false, sourceName: "myScheme, Government of India", sourceUrl: "https://www.myscheme.gov.in/schemes/whl-181", checkedOn: "2026-12-25" },
  { id: "in-1098", number: "1098", name: "Child Helpline", description: "For any child who needs help, or anyone worried about a child. Day or night.", emergency: false, ...ncw },
  { id: "in-14490", number: "14490", name: "National Commission for Women", description: "The Commission's helpline for women, day or night.", emergency: false, ...ncw },
  { id: "in-1930", number: "1930", name: "Cyber crime helpline", description: "Report online fraud or cyber crime.", emergency: false, ...ncw },
  { id: "in-14416", number: "14416", name: "Tele-MANAS", description: "Talk to someone about your mental health.", emergency: false, ...depwd },
  { id: "in-14567", number: "14567", name: "Elderly helpline", description: "Health, legal help and protection from abuse for older people.", emergency: false, ...depwd },
];

export function isReviewOverdue(resource: HelpResource, today: string): boolean {
  return Date.parse(today) - Date.parse(resource.checkedOn) > HELP_REVIEW_DAYS * 86_400_000;
}
