import { z } from "zod";

/** What an activity is about: the same list a person can choose interests from on the phone. */
export const ActivityTheme = z.enum([
  "art", "writing", "science", "technology", "music", "sport", "nature", "cooking", "languages", "work", "business", "volunteering",
]);
export type ActivityTheme = z.infer<typeof ActivityTheme>;

const Age = z.number().int().min(0).max(120);
export const ActivityContent = z.object({
  title: z.string().trim().min(1).max(120),
  purpose: z.string().trim().min(1).max(300),
  themes: z.array(ActivityTheme).min(1).max(4),
  min_age: Age,
  max_age: Age.nullable(),
  minutes: z.number().int().min(1).max(600),
  materials: z.string().trim().min(1).max(500),
  steps: z.array(z.string().trim().min(1).max(300)).min(1).max(8),
  adaptations: z.string().trim().min(1).max(500),
  /** Null where nothing needs care. A second editor confirms that. */
  safety: z.string().trim().min(1).max(500).nullable(),
  source: z.string().trim().min(1).max(500),
});
export type ActivityContent = z.infer<typeof ActivityContent>;

/** As the public sees it. Nothing says who wrote or approved it. */
export const PublishedActivity = ActivityContent.extend({
  id: z.uuid(), verified_at: z.iso.datetime(), next_review_at: z.iso.datetime(),
});
export type PublishedActivity = z.infer<typeof PublishedActivity>;
