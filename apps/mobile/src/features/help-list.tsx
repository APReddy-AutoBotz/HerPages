import { HELP_RESOURCES, isReviewOverdue, type HelpResource } from "@herpages/catalog";
import { civilDateOf } from "@herpages/domain";
import { useState } from "react";
import { Linking, Platform, View } from "react-native";
import { copy, longDate } from "@/copy";
import { useTheme } from "@/theme/theme";
import { Button, Dialog, Notice, Txt } from "@/ui/kit";

/** Bundled, free and reachable while locked or logged out. Calling only opens the dialler. */
export function HelpList() {
  const t = copy.help;
  const { line } = useTheme();
  const [chosen, setChosen] = useState<HelpResource | null>(null);
  const [noDialler, setNoDialler] = useState<string | null>(null);
  const today = civilDateOf(new Date());

  const call = async (number: string) => {
    setChosen(null);
    const url = `tel:${number}`;
    try {
      // Desktop browsers accept tel: links and then do nothing, so say so instead.
      if (Platform.OS === "web" && !/Android|iPhone|iPad/.test(navigator.userAgent)) throw new Error("no dialler");
      await Linking.openURL(url);
    } catch {
      setNoDialler(number);
    }
  };

  return (
    <>
      {noDialler ? <Notice tone="warning">{t.cannotCall(noDialler)}</Notice> : null}
      <View style={{ marginTop: -14 }}>
        {HELP_RESOURCES.map((resource) => (
          <View key={resource.id} style={{ gap: 10, paddingVertical: 22, borderBottomWidth: 1, borderColor: line }}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 18 }}>
              <Txt variant="numeral">{resource.number}</Txt>
              <Txt variant="heading" style={{ flexShrink: 1 }}>{resource.name}</Txt>
            </View>
            <Txt>{resource.description}</Txt>
            <Button kind={resource.emergency ? "primary" : "secondary"} icon="phone" label={t.call(resource.number)} accessibilityLabel={`${t.call(resource.number)}, ${resource.name}`} onPress={() => setChosen(resource)} style={resource.emergency ? undefined : { alignSelf: "flex-start" }} />
            <Txt variant="small" tone="mutedText">{t.source(resource.sourceName, longDate(resource.checkedOn))}</Txt>
            {isReviewOverdue(resource, today) ? <Txt variant="small" tone="warning">{t.overdue}</Txt> : null}
          </View>
        ))}
      </View>
      <Txt variant="small" tone="mutedText">{t.offline}</Txt>
      <Dialog
        open={chosen !== null}
        title={chosen ? `${chosen.name}. ${t.handoffTitle(chosen.number)}` : ""}
        body={t.handoffBody}
        confirm={chosen ? t.call(chosen.number) : ""}
        onClose={() => setChosen(null)}
        onConfirm={() => chosen && void call(chosen.number)}
      />
    </>
  );
}
