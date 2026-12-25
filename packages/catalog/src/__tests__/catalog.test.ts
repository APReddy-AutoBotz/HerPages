import { Opportunity } from "@herpages/contracts";
import { describe, expect, it } from "vitest";
import {
  DEMO_ACTIVITIES, HELP_RESOURCES, INTERESTS, ageFit, browseListings, demoListings, handoffFor, isActionable, isReviewOverdue,
  listingState, suggestActivities, suggestListings, type Listing,
} from "../index.js";

const now = new Date("2026-12-25T10:00:00Z");
const listings = demoListings(now);
const real = (over: Partial<Listing>): Listing => ({ ...listings[1]!, is_demo: false, application_url: "https://apply.example.org/form", ...over });

describe("TST-028/031: listing records and state", () => {
  it("keeps every demo record inside the published contract and labelled", () => {
    for (const { interests: _i, summary: _s, cost_note: _c, ...record } of listings) {
      expect(Opportunity.parse(record).title).toMatch(/^DEMO: /);
      expect(new URL(record.source_url).hostname).toBe("example.invalid");
    }
    expect(new Set(listings.map((l) => l.id)).size).toBe(listings.length);
  });

  it("closes a listing at its deadline, when suspended and when not rechecked", () => {
    expect(listingState(real({ deadline: "2026-12-25T10:00:00Z" }), now)).toBe("expired");
    expect(listingState(real({ deadline: "2026-12-25T10:00:01Z" }), now)).toBe("closing_soon");
    expect(listingState(real({ status: "suspended" }), now)).toBe("suspended");
    expect(listingState(real({ verified_at: null }), now)).toBe("needs_recheck");
    expect(listingState(real({ verified_at: "2026-11-01T00:00:00Z" }), now)).toBe("needs_recheck");
  });
});

describe("TST-030: local matching", () => {
  it("explains matches only with things the person chose", () => {
    const [first] = suggestListings(listings, { interests: ["work"], age: 58 }, now);
    expect(first!.reasons).toEqual(["You chose Work and career", "Your age is within the published range"]);
  });

  it("never suggests closed, suspended or out-of-range listings", () => {
    for (const age of [12, 17, 30, 72, null]) {
      for (const match of suggestListings(listings, { interests: INTERESTS.map((i) => i.id), age }, now)) {
        expect(isActionable(match.state)).toBe(true);
        expect(match.ageFit).not.toBe("outside");
      }
    }
  });

  it("keeps unknown eligibility and unknown cost unknown", () => {
    const stories = listings.find((l) => l.title.includes("Oral history"))!;
    expect(ageFit(stories, 30)).toBe("not_published");
    expect(ageFit(listings[0]!, null)).toBe("age_not_given");
    const free = browseListings(listings, { interests: [], age: 30 }, { freeOnly: true }, now);
    expect(free.every((m) => m.listing.cost_status === "free")).toBe(true);
  });
});

describe("TST-032: external handoff", () => {
  it("opens only a safe https host and names it", () => {
    expect(handoffFor(real({}), now)).toEqual({ allowed: true, host: "apply.example.org", url: "https://apply.example.org/form" });
    for (const application_url of ["http://apply.example.org", "https://user@evil.org", "https://10.0.0.1/x", "https://localhost/x", "https://2130706433/x", "https://apply.example.org:8443/x", "javascript:alert(1)"]) {
      expect(handoffFor(real({ application_url }), now).allowed).toBe(false);
    }
    expect(handoffFor(listings[1]!, now)).toEqual({ allowed: false, why: "demo" });
    expect(handoffFor(real({ status: "suspended" }), now)).toEqual({ allowed: false, why: "not_actionable" });
  });
});

describe("activities", () => {
  it("shows chosen interests first, hides finished and skipped ones, and respects age", () => {
    const list = suggestActivities(DEMO_ACTIVITIES, { interests: ["music"], age: 8 }, new Map([["act-small-map", "skipped"]]));
    expect(list[0]!.activity.id).toBe("act-kitchen-music");
    expect(list.some((s) => s.activity.id === "act-small-map")).toBe(false);
    expect(list.every((s) => s.activity.minAge <= 8)).toBe(true);
  });

  it("offers something at every age and is marked as unreviewed demo content", () => {
    for (const age of [5, 8, 12, 15, 17, 18, 23, 33, 44, 58, 72, 101, null]) {
      expect(suggestActivities(DEMO_ACTIVITIES, { interests: [], age }, new Map()).length).toBeGreaterThan(0);
    }
    expect(DEMO_ACTIVITIES.every((a) => a.review.state === "demo")).toBe(true);
  });
});

describe("TST-041: help directory", () => {
  it("lists 112 first and shows a government source and date for every number", () => {
    expect(HELP_RESOURCES[0]!.number).toBe("112");
    for (const r of HELP_RESOURCES) {
      expect(new URL(r.sourceUrl).hostname).toMatch(/\.gov\.in$/);
      expect(r.checkedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
    expect(isReviewOverdue(HELP_RESOURCES[0]!, "2027-03-25")).toBe(false);
    expect(isReviewOverdue(HELP_RESOURCES[0]!, "2027-03-26")).toBe(true);
  });
});
