import type { ListingState } from "@herpages/catalog";
import { View } from "react-native";
import { copy } from "@/copy";
import { useTheme } from "@/theme/theme";
import { Icon } from "@/ui/icon";
import { Txt } from "@/ui/kit";

const LOOK = {
  open: { tone: "success", icon: "check" },
  closing_soon: { tone: "warning", icon: "alert" },
  expired: { tone: "mutedText", icon: "close" },
  suspended: { tone: "danger", icon: "alert" },
  needs_recheck: { tone: "warning", icon: "alert" },
} as const;

export function StateLabel({ state }: { state: ListingState }) {
  const { colors } = useTheme();
  const { tone, icon } = LOOK[state];
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
      <Icon name={icon} size={18} color={colors[tone]} />
      <Txt variant="small" tone={tone} style={{ fontWeight: "600", flexShrink: 1 }}>{copy.opportunity.state[state]}</Txt>
    </View>
  );
}
