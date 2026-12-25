import { civilDateOf } from "@herpages/domain";
import type { Goal, Growth } from "@herpages/vault-core";
import type { PlantLeaf } from "@/ui/plant";
import { copy, longDate } from "@/copy";

/** A Page without a title is known by its day. */
export const growthName = (growth: Growth) => growth.title || `${copy.plant.kinds.page}, ${growthDay(growth)}`;
export const growthDay = ({ day }: Growth) => longDate(day.length > 10 ? civilDateOf(new Date(day)) : day);
export const growthKind = ({ kind, remarkable }: Growth) => copy.plant.kinds[kind === "page" && remarkable ? "milestone" : kind];
export const flowersIn = (grown: readonly { remarkable: boolean }[]) => grown.filter((one) => one.remarkable).length;

/** The leaves of one goal: its finished steps, and a flower once she has reached it. */
export function goalLeaves(goal: Goal): PlantLeaf[] {
  const done = goal.steps.filter((step) => step.doneAt).sort((a, b) => a.doneAt!.localeCompare(b.doneAt!)).map((step) => ({ id: step.id, title: step.title, remarkable: false }));
  return [...done, ...(goal.reachedAt ? [{ id: goal.id, title: goal.title, remarkable: true }] : [])].map((item, i) => ({ number: i + 1, item }));
}
