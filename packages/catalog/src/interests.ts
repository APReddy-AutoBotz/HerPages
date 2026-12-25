/** Interests a person may choose. Nothing here is ever inferred from Pages. */
export const INTERESTS = [
  { id: "art", label: "Art and making" },
  { id: "writing", label: "Reading and writing" },
  { id: "science", label: "Science" },
  { id: "technology", label: "Technology" },
  { id: "music", label: "Music and dance" },
  { id: "sport", label: "Sport and movement" },
  { id: "nature", label: "Nature and gardening" },
  { id: "cooking", label: "Cooking" },
  { id: "languages", label: "Languages" },
  { id: "work", label: "Work and career" },
  { id: "business", label: "Starting something" },
  { id: "volunteering", label: "Volunteering" },
] as const;

export type InterestId = (typeof INTERESTS)[number]["id"];

export function interestLabel(id: string): string {
  return INTERESTS.find((interest) => interest.id === id)?.label ?? id;
}
