import { INTERESTS } from "@herpages/catalog";
import { copy } from "@/copy";
import { Button, Chip, ChipRow, Loading, Screen, Txt } from "@/ui/kit";
import { useStore, useVaultData } from "@/vault/vault-provider";

export default function Interests() {
  const t = copy.interests;
  const { run } = useStore();
  const chosen = useVaultData((store) => store.getInterests(), "interests");
  if (!chosen) return <Screen back title={t.title}><Loading /></Screen>;
  const set = (ids: string[]) => void run((store) => store.setInterests(ids));
  return (
    <Screen back title={t.title}>
      <Txt>{t.body}</Txt>
      <ChipRow label={t.title}>
        {INTERESTS.map(({ id, label }) => {
          const selected = chosen.includes(id);
          return <Chip key={id} label={label} selected={selected} onPress={() => set(selected ? chosen.filter((c) => c !== id) : [...chosen, id])} />;
        })}
      </ChipRow>
      {chosen.length > 0 ? <Button kind="secondary" label={t.clear} onPress={() => set([])} /> : null}
    </Screen>
  );
}
