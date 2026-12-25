import * as Notifications from "expo-notifications";
import { copy } from "@/copy";
import type { PhoneReminders } from "./reminders";

const CHANNEL = "routines";
const t = copy.routines;

// Shown while the app is open too. Never a number on the icon: nothing here is owed.
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
});

let last: Promise<void> = Promise.resolve();
let planned: string | null = null;

/**
 * The phone keeps the plan itself, outside the encrypted store, and shows it on a locked
 * screen. So it is given a weekday and a time and the same sentence for everything.
 */
export const phoneReminders: PhoneReminders = {
  available: true,
  allowed: async () => (await Notifications.getPermissionsAsync()).granted,
  async ask() {
    // Android asks only once there is a channel.
    await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: t.reminderChannel, importance: Notifications.AndroidImportance.DEFAULT, enableVibrate: false, showBadge: false,
    });
    const now = await Notifications.getPermissionsAsync();
    return now.granted || (await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: false, allowBadge: false } })).granted;
  },
  plan(moments) {
    // One plan at a time: two at once could each add their own set.
    last = last.catch(() => undefined).then(async () => {
      // Every saved word brings us here; most change nothing. Travel does.
      const wanted = JSON.stringify([new Date().getTimezoneOffset(), moments]);
      if (wanted === planned) return;
      planned = null;
      await Notifications.cancelAllScheduledNotificationsAsync();
      for (const { weekday, time } of moments) {
        await Notifications.scheduleNotificationAsync({
          identifier: `routine-${weekday}-${time}`,
          content: { title: t.reminderTitle, body: t.reminderText, sound: false },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.WEEKLY, channelId: CHANNEL,
            weekday: weekday + 1, hour: Number(time.slice(0, 2)), minute: Number(time.slice(3)),
          },
        });
      }
      planned = wanted;
    });
    return last;
  },
};
