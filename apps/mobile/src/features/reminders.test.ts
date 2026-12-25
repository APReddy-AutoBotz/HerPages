import { beforeEach, expect, it, vi } from "vitest";

const phone = vi.hoisted(() => ({ planned: [] as { identifier: string; content: object; trigger: object }[], broken: false }));
vi.mock("expo-notifications", () => ({
  AndroidImportance: { DEFAULT: 3 },
  SchedulableTriggerInputTypes: { WEEKLY: "weekly" },
  setNotificationHandler: () => undefined,
  cancelAllScheduledNotificationsAsync: async () => void (phone.planned = []),
  scheduleNotificationAsync: async (one: (typeof phone.planned)[number]) => {
    await new Promise((resolve) => setTimeout(resolve, 1));
    if (phone.broken) throw new Error("the phone refused");
    phone.planned.push(one);
  },
}));
const { phoneReminders } = await import("./reminders.native");
const ids = () => phone.planned.map((one) => one.identifier);

beforeEach(async () => {
  phone.broken = false;
  await phoneReminders.plan([]);
});

it("TST-025: replaces the whole plan, even when two changes arrive together", async () => {
  await Promise.all([
    phoneReminders.plan([{ weekday: 1, time: "18:00" }, { weekday: 3, time: "07:30" }]),
    phoneReminders.plan([{ weekday: 3, time: "07:30" }]),
    phoneReminders.plan([{ weekday: 3, time: "07:30" }]),
  ]);
  expect(ids()).toEqual(["routine-3-07:30"]);
  expect(phone.planned[0]!.trigger).toEqual({ type: "weekly", channelId: "routines", weekday: 4, hour: 7, minute: 30 });
  await phoneReminders.plan([]);
  expect(ids()).toEqual([]);
});

it("tries again after the phone refused, and after travel", async () => {
  phone.broken = true;
  await expect(phoneReminders.plan([{ weekday: 0, time: "09:00" }])).rejects.toThrow();
  phone.broken = false;
  await phoneReminders.plan([{ weekday: 0, time: "09:00" }]);
  expect(ids()).toEqual(["routine-0-09:00"]);
  phone.planned = [];
  await phoneReminders.plan([{ weekday: 0, time: "09:00" }]);
  expect(ids()).toEqual([]);
  const offset = vi.spyOn(Date.prototype, "getTimezoneOffset").mockReturnValue(-720);
  await phoneReminders.plan([{ weekday: 0, time: "09:00" }]);
  offset.mockRestore();
  expect(ids()).toEqual(["routine-0-09:00"]);
});
