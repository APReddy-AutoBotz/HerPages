import { type Activity, activityIsCurrent, DEMO_ACTIVITIES, publishedActivity } from "@herpages/catalog";
import { useMemo } from "react";
import { usePublished } from "./published";

/**
 * The reviewed activities where there are any, otherwise the ones that ship with the app,
 * which say that nobody has reviewed them. Never both side by side.
 */
export function useActivities(): { activities: readonly Activity[] | undefined; find: (id: string) => Activity | undefined } {
  const { kept } = usePublished("activities");
  return useMemo(() => {
    if (kept === undefined) return { activities: undefined, find: () => undefined };
    const fetched = (kept?.items ?? []).flatMap((item) => publishedActivity(item) ?? []);
    const current = fetched.filter((a) => activityIsCurrent(a, new Date()));
    // One she did before can still be opened, whichever list it came from.
    return { activities: current.length > 0 ? current : DEMO_ACTIVITIES, find: (id) => [...fetched, ...DEMO_ACTIVITIES].find((a) => a.id === id) };
  }, [kept]);
}
