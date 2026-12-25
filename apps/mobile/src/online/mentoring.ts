export interface MentorProgram { id: string; title: string; organizer: string; scope: string; boundaries: string; weeks: number; state: string }
export interface Mentor { id: string; alias: string; offers: string; checks: { what: string; on: string }[] | null; checked_by: string; places_left: number }
export interface Offer { id: string; program_id: string; alias: string; offers: string; places: number; state: "proposed" | "active" | "ended"; yours: boolean }
export interface Mentorship {
  id: string; mentor_id: string; program_title: string; organizer: string; mentor_name: string; alias: string;
  state: "requested" | "active" | "declined" | "ended"; circle_id: string | null; ends_at: string | null; you_asked: boolean;
}
