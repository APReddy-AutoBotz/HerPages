import { Pressable, StyleSheet, View } from "react-native";
import type { Page } from "@herpages/vault-core";
import { copy, dayAndShortMonth } from "@/copy";
import { useTheme } from "@/theme/theme";
import { useVault } from "@/vault/vault-provider";
import { Icon, type IconName } from "./icon";
import { MarginRow, styles, Txt, useFocusRing } from "./kit";

/** One line in the contents of her book, under its month unless it stands `alone`: the day stands in the margin, her words carry the weight. */
export function PageEntry({ page, onPress, alone }: { page: Page; onPress: () => void; alone?: boolean }) {
  const { line, cover } = useTheme();
  const { ring, handlers } = useFocusRing();
  const { day, month } = dayAndShortMonth(page.occurredOn);
  const notes = [...(page.isMilestone ? [copy.pages.milestone] : []), ...page.tags];
  return (
    <Pressable
      role="link"
      onPress={onPress}
      {...handlers}
      style={({ pressed }) => [styles.margin, { borderColor: line, opacity: pressed ? 0.7 : 1 }, ring]}
    >
      <MarginRow hers big={day} small={alone ? `${month} ${page.occurredOn.slice(0, 4)}` : month}>
        <Txt variant="hersHeading">{page.title || copy.pages.untitled}</Txt>
        {page.body ? <Txt numberOfLines={2} variant="hersSmall" tone="mutedText">{page.body}</Txt> : null}
        {notes.length > 0 ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            {page.isMilestone ? <Icon name="ribbon" size={15} color={cover.mark} filled /> : null}
            <Txt variant="small" tone="mutedText" style={{ flexShrink: 1 }}>{notes.join(", ")}</Txt>
          </View>
        ) : null}
      </MarginRow>
    </Pressable>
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
