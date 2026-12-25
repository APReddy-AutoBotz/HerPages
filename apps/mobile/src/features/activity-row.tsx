import type { Activity } from "@herpages/catalog";
import { Pressable } from "react-native";
import { copy } from "@/copy";
import { useTheme } from "@/theme/theme";
import { MarginRow, styles, Txt, useFocusRing } from "@/ui/kit";

/** How long it takes stands in the margin, because that is what decides whether there is room for it today. */
export function ActivityRow({ activity, reason, purpose, onPress }: { activity: Activity; reason?: string | null; purpose?: boolean; onPress: () => void }) {
  const { line } = useTheme();
  const { ring, handlers } = useFocusRing();
  return (
    <Pressable
      role="link"
      onPress={onPress}
      {...handlers}
      style={({ pressed }) => [styles.margin, { borderColor: line, opacity: pressed ? 0.7 : 1 }, ring]}
    >
      <MarginRow big={`${activity.minutes}`} small={copy.activity.min}>
        <Txt variant="strong">{activity.title}</Txt>
        {purpose ? <Txt variant="small">{activity.purpose}</Txt> : null}
        {reason ? <Txt variant="small" tone="mutedText">{reason}</Txt> : null}
      </MarginRow>
    </Pressable>
  );
}
