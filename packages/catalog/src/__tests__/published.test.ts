import { describe, expect, it } from "vitest";
import { activityIsCurrent, fetchPublished, publishedActivity, publishedListing } from "../index.js";

const RECORD = {
  id: "0b0c3c1e-52f4-4d0a-9e0a-000000000001", title: "Made-up course", organizer: "Made-up Foundation", source_url: "https://example.com/a", application_url: "https://example.com/a/apply",
  category: "career", countries: ["IN"], mode: "remote", eligibility: { min_age: null, max_age: null, description: "Anyone" }, cost_status: "free", deadline: null, timezone: "Asia/Kolkata",
  status: "published", verified_at: "2026-12-01T00:00:00.000Z", is_demo: true,
};
const pages = (...answers: { status?: number; body: unknown }[]) => {
  const asked: string[] = [];
  return { asked, fetch: async (url: string) => { asked.push(url); const { status = 200, body } = answers.shift()!; return new Response(JSON.stringify(body), { status }); } };
};

describe("a listing from the service", () => {
  it("is checked again on the phone, and nothing is guessed from its wording", () => {
    expect(publishedListing(RECORD)).toMatchObject({ title: "Made-up course", interests: ["work"], summary: "", cost_note: null });
    expect(publishedListing({ ...RECORD, category: "learning" })).toMatchObject({ interests: [] });
    expect(publishedListing({ ...RECORD, application_url: "javascript:alert(1)" })).toBeNull();
    expect(publishedListing({ ...RECORD, title: undefined })).toBeNull();
    expect(publishedListing(null)).toBeNull();
  });
});

describe("an activity from the service", () => {
  const record = {
    id: RECORD.id, title: "Made-up cloud watching", purpose: "Look up.", themes: ["nature"], min_age: 6, max_age: null, minutes: 20, materials: "A window.", steps: ["Choose a cloud."],
    adaptations: "Listen instead.", safety: null, source: "A test", verified_at: "2026-12-01T00:00:00.000Z", next_review_at: "2027-01-01T00:00:00.000Z",
  };
  it("is understood completely or not shown", () => {
    expect(publishedActivity(record)).toMatchObject({ interests: ["nature"], minAge: 6, review: { state: "reviewed" } });
    expect(publishedActivity({ ...record, steps: [] })).toBeNull();
    expect(publishedActivity({ ...record, themes: ["beauty"] })).toBeNull();
  });
  it("is no longer offered from an old copy once its next check was due", () => {
    const activity = publishedActivity(record)!;
    expect(activityIsCurrent(activity, new Date("2026-12-31"))).toBe(true);
    expect(activityIsCurrent(activity, new Date("2027-01-02"))).toBe(false);
  });
});

describe("the public list", () => {
  it("is fetched to the end, with nothing about her in the address", async () => {
    const { fetch, asked } = pages({ body: { items: [1], next_cursor: "a&b" } }, { body: { items: [2], next_cursor: null } });
    expect(await fetchPublished("https://api.example", "opportunities", fetch)).toEqual({ open: true, items: [1, 2] });
    expect(asked).toEqual(["https://api.example/v1/catalog/opportunities?limit=50", "https://api.example/v1/catalog/opportunities?limit=50&cursor=a%26b"]);
  });

  it("says closed when it is switched off, and never passes off half a list as the whole", async () => {
    expect(await fetchPublished("", "opportunities", pages({ status: 503, body: { code: "FEATURE_DISABLED" } }).fetch)).toEqual({ open: false, items: [] });
    await expect(fetchPublished("", "opportunities", pages({ body: { items: [1], next_cursor: "x" } }, { status: 500, body: {} }).fetch)).rejects.toThrow(/500/);
  });
});
