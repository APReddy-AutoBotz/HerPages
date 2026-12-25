import { StyleSheet, View } from "react-native";
import type { Page } from "@herpages/vault-core";
import { copy, dayAndShortMonth } from "@/copy";
import { useTheme } from "@/theme/theme";
import { useVault } from "@/vault/vault-provider";
import { Icon, type IconName } from "./icon";
import { DateTile, RowButton, Txt } from "./kit";
import { Flower } from "./plant";

/** One Page in a list: its day as on a calendar, then her own words. */
export function PageEntry({ page, onPress, alone }: { page: Page; onPress: () => void; alone?: boolean }) {
  const { day, month } = dayAndShortMonth(page.occurredOn);
  const notes = [...(page.isMilestone ? [copy.pages.milestone] : []), ...page.tags];
  return (
    <RowButton onPress={onPress} lead={<DateTile day={day} month={month} {...(alone ? { year: page.occurredOn.slice(0, 4) } : {})} />}>
      <Txt variant="hersHeading">{page.title || copy.pages.untitled}</Txt>
      {page.body ? <Txt numberOfLines={2} variant="hersSmall" tone="mutedText">{page.body}</Txt> : null}
      {notes.length > 0 ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          {page.isMilestone ? <Flower /> : null}
          <Txt variant="small" tone="mutedText" style={{ flexShrink: 1 }}>{notes.join(", ")}</Txt>
        </View>
      ) : null}
    </RowButton>
  );
}

/** Says where an item is, in words. */
export function StorageChip({ label }: { label: keyof typeof copy.labels }) {
  const { colors } = useTheme();
  const { storageKind } = useVault();
  const failed = label === "save_failed" || label === "backup_failed";
  const icon: IconName = failed ? "alert" : "device";
  const text = label === "on_this_device" && storageKind === "demo_memory" ? copy.labelDemo : copy.labels[label];
  return (
    <View style={entry.storage}>
      <Icon name={icon} size={17} color={failed ? colors.danger : colors.mutedText} />
      <Txt variant="small" tone={failed ? "danger" : "mutedText"} live testID="storage-label">{text}</Txt>
    </View>
  );
}

const entry = StyleSheet.create({
  storage: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", gap: 7 },
});
