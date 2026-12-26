import { kindOf } from "@herpages/plant";
import { useState } from "react";
import { copy } from "@/copy";
import { chapterLabel, grownBy, PERSONAS, suggestedChapter, type Persona } from "@/features/personas";
import { Group, Notice, RowLink, Screen, Txt } from "@/ui/kit";
import { SmallPlant } from "@/ui/plant";
import { useVault } from "@/vault/vault-provider";

export default function Sample() {
  const { startSample } = useVault();
  const [failed, setFailed] = useState(false);
  const open = (persona: Persona) => startSample(persona).catch(() => setFailed(true));
  return (
    <Screen back title={copy.sample.title}>
      <Txt>{copy.sample.body}</Txt>
      {failed ? <Notice tone="danger">{copy.common.somethingFailed}</Notice> : null}
      <Group>
        {PERSONAS.map((persona) => {
          const chapter = suggestedChapter(persona.age);
          return (
            <RowLink
              key={persona.id}
              lead={<SmallPlant kind={kindOf(persona.matters)} count={Math.min(15, grownBy(persona))} size={84} />}
              label={persona.label.charAt(0).toUpperCase() + persona.label.slice(1)}
              detail={[chapter ? copy.sample.chapter(chapterLabel(chapter)) : "", persona.guardianView ? copy.sample.asGuardian : ""].filter(Boolean).join(". ")}
              onPress={() => void open(persona)}
            />
          );
        })}
      </Group>
    </Screen>
  );
}
