import { HELP_RESOURCES, isReviewOverdue, type HelpResource } from "@herpages/catalog";
import { civilDateOf } from "@herpages/domain";
import { useState } from "react";
import { Linking, Platform, View } from "react-native";
import { copy, longDate } from "@/copy";
import { Button, Card, Dialog, Notice, Txt } from "@/ui/kit";

/** Bundled, free and reachable while locked or logged out. Calling only opens the dialler. */
export function HelpList() {
  const t = copy.help;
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
      {HELP_RESOURCES.map((resource) => (
        <Card key={resource.id}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 16 }}>
            <Txt variant="numeral">{resource.number}</Txt>
            <Txt variant="heading" style={{ flexShrink: 1 }}>{t.numbers[resource.id]!.name}</Txt>
          </View>
          <Txt>{t.numbers[resource.id]!.description}</Txt>
          <Button kind={resource.emergency ? "primary" : "secondary"} icon="phone" label={t.call(resource.number)} accessibilityLabel={`${t.call(resource.number)}, ${t.numbers[resource.id]!.name}`} onPress={() => setChosen(resource)} style={resource.emergency ? undefined : { alignSelf: "flex-start" }} />
          <Txt variant="small" tone="mutedText">{t.source(resource.sourceName, longDate(resource.checkedOn))}</Txt>
          {isReviewOverdue(resource, today) ? <Txt variant="small" tone="warning">{t.overdue}</Txt> : null}
        </Card>
      ))}
      <Txt variant="small" tone="mutedText">{t.offline}</Txt>
      <Dialog
        open={chosen !== null}
        title={chosen ? `${t.numbers[chosen.id]!.name}. ${t.handoffTitle(chosen.number)}` : ""}
        body={t.handoffBody}
        confirm={chosen ? t.call(chosen.number) : ""}
        onClose={() => setChosen(null)}
        onConfirm={() => chosen && void call(chosen.number)}
      />
    </>
  );
}
