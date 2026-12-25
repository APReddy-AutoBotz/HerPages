import type { Activity } from "@herpages/catalog";
import { copy } from "@/copy";
import { Disc, RowButton, Txt } from "@/ui/kit";

/** How long it takes stands right under the name, because that decides whether there is room for it today. */
export function ActivityRow({ activity, reason, purpose, onPress }: { activity: Activity; reason?: string | null; purpose?: boolean; onPress: () => void }) {
  return (
    <RowButton onPress={onPress} lead={<Disc icon="clock" />}>
      <Txt variant="strong">{activity.title}</Txt>
      <Txt variant="small">{copy.activity.minutes(activity.minutes)}</Txt>
      {purpose ? <Txt variant="small" tone="mutedText">{activity.purpose}</Txt> : null}
      {reason ? <Txt variant="small" tone="mutedText">{reason}</Txt> : null}
    </RowButton>
  );
}
