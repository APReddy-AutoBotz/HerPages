import { civilDateOf, weeklyReminders, type QuietHours } from "@herpages/domain";
import { useEffect } from "react";
import { useStore, useVault } from "@/vault/vault-provider";
import { NO_QUIET_HOURS } from "./quiet-hours";
import { phoneReminders } from "./reminders";

/**
 * Keeps what the phone has planned equal to what the notebook says: after every change,
 * and each time it is opened, which also puts things right after travel or a restart.
 */
export function ReminderSync() {
  const { status, persona, child, version } = useVault();
  const { store } = useStore();
  useEffect(() => {
    if (!phoneReminders.available) return;
    const sync = async () => {
      // With no notebook on this phone nothing may keep ringing. A locked one keeps its plan.
      if (status === "new") return phoneReminders.plan([]);
      if (status !== "open" || persona || child || !store) return;
      const on = (await store.getSetting<boolean>("reminders")) === true && (await phoneReminders.allowed());
      const [routines, quiet] = await Promise.all([store.listRoutines(civilDateOf(new Date())), store.getSetting<QuietHours>("quiet_hours")]);
      await phoneReminders.plan(on ? weeklyReminders(routines, quiet ?? NO_QUIET_HOURS) : []);
    };
    // Locking can close the notebook under this. The next opening plans again.
    sync().catch(() => undefined);
  }, [status, persona, child, store, version]);
  return null;
}
