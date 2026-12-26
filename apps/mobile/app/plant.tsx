import { kindOf, plantsOf } from "@herpages/plant";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { copy } from "@/copy";
import { flowersIn, growthDay, growthKind, growthName } from "@/features/growth";
import { useTheme } from "@/theme/theme";
import { Button, Card, Chip, ChipRow, Group, Loading, RowLink, Screen, Txt } from "@/ui/kit";
import { Flower, Plant, useStanding } from "@/ui/plant";
import { useVault, useVaultData } from "@/vault/vault-provider";

/** Her whole plant. Every leaf has the number and the name of what she did, on the plant and again in a list. */
export default function MyPlant() {
  const t = copy.plant;
  const router = useRouter();
  const { width, height } = useWindowDimensions();
  const { preferences } = useVault();
  const grown = useVaultData((store) => store.listGrowth(), "growth");
  const { leaf: asked } = useLocalSearchParams<{ leaf?: string }>();
  const [chosen, setChosen] = useState<number | null>(asked ? Number(asked) : null);
  const [shown, setShown] = useState<number | null>(null);
  const room = { width: Math.min(560, width - 24), height: Math.round(Math.max(300, Math.min(520, height * 0.52))) };
  const plants = plantsOf(kindOf(preferences.matters), (grown ?? []).map((one) => ({ ...one, title: growthName(one) })));
  const at = Math.min(shown ?? plants.length - 1, plants.length - 1), plant = plants[at]!;
  const stand = useStanding(plant.kind, plant.leaves.length, room.width, room.height);
  if (!grown) return <Screen back title={t.title} plant={<View style={{ height: room.height }} />} stand={stand}><Loading /></Screen>;

  const leaf = plant.leaves.find(({ number }) => number === chosen) ?? plant.leaves.at(-1);
  const open = (item: (typeof grown)[number]) => router.push(item.kind === "page" ? `/page/${item.source}` : `/goals/${item.source}`);
  const label = t.label(grown.length, flowersIn(grown));
  return (
    <Screen
      back
      head={
        <>
          <Txt variant="title">{t.title}</Txt>
          <Txt variant="strong">{grown.length === 0 ? t.none : t.count(grown.length, flowersIn(grown))}</Txt>
        </>
      }
      plant={<Plant key={at} motion="always" dew="stay" kind={plant.kind} leaves={plant.leaves} named={leaf?.number ?? null} onChoose={setChosen} label={label} width={room.width} height={room.height} />}
      stand={stand}
    >
      {plants.length > 1 ? (
        <ChipRow radio label={t.plants}>
          {plants.map((_, i) => <Chip key={i} radio label={t.nth(i + 1)} selected={i === at} onPress={() => setShown(i)} />)}
        </ChipRow>
      ) : null}

      {leaf ? (
        <Card>
          <View style={{ gap: 2 }}>
            <Txt variant="small" tone="mutedText">{`${t.leaf(leaf.number)}. ${growthKind(leaf.item)}, ${growthDay(leaf.item)}`}</Txt>
            <Txt variant="hersHeading" live level={2}>{leaf.item.title}</Txt>
          </View>
          <Button kind="secondary" label={leaf.item.kind === "page" ? t.openPage : t.openGoal} onPress={() => open(leaf.item)} style={{ alignSelf: "flex-start" }} />
          <Txt variant="small" tone="mutedText">{t.press}</Txt>
        </Card>
      ) : null}

      {plant.leaves.length > 0 ? (
        <Group title={t.leaves}>
          {[...plant.leaves].reverse().map(({ number, item }) => (
            <RowLink key={item.id} lead={<LeafNumber number={number} flower={item.remarkable} />} label={item.title} detail={`${growthKind(item)}, ${growthDay(item)}`} onPress={() => open(item)} />
          ))}
        </Group>
      ) : null}

      <Card title={t.how}>
        {t.ways.map((way) => <Txt key={way.title}><Txt variant="strong">{way.title}</Txt>{` ${way.body}.`}</Txt>)}
        <Txt>{t.keeps}</Txt>
        {grown.length === 0 ? <Button icon="pen" label={copy.today.write} onPress={() => router.push("/page/new")} /> : null}
      </Card>
      <Group>
        <RowLink icon="heart" label={copy.matters.change} detail={preferences.matters ? copy.matters.areas[preferences.matters].title : copy.matters.none} onPress={() => router.push("/profile")} />
      </Group>
    </Screen>
  );
}

function LeafNumber({ number, flower }: { number: number; flower: boolean }) {
  const { tint } = useTheme();
  return (
    <View style={[row.number, { backgroundColor: tint }]}>
      <Txt variant="strong" plain>{number}</Txt>
      {flower ? <View style={row.flower}><Flower size={24} /></View> : null}
    </View>
  );
}

const row = StyleSheet.create({
  number: { minWidth: 46, minHeight: 46, borderRadius: 23, paddingHorizontal: 8, alignItems: "center", justifyContent: "center" },
  flower: { position: "absolute", right: -7, top: -7 },
});
