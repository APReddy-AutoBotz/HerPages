import { useState } from "react";
import { View } from "react-native";
import { copy } from "@/copy";
import { chapterLabel, PERSONAS, suggestedChapter, type Persona } from "@/features/personas";
import { BookSwatch } from "@/ui/book";
import { Notice, RowLink, Screen, Txt } from "@/ui/kit";
import { useVault } from "@/vault/vault-provider";

export default function Sample() {
  const { startSample } = useVault();
  const [failed, setFailed] = useState(false);
  const open = (persona: Persona) => startSample(persona).catch(() => setFailed(true));
  return (
    <Screen back title={copy.sample.title}>
      <Txt>{copy.sample.body}</Txt>
      {failed ? <Notice tone="danger">{copy.common.somethingFailed}</Notice> : null}
      <View>
        {PERSONAS.map((persona) => {
          const chapter = suggestedChapter(persona.age);
          return (
            <RowLink
              key={persona.id}
              lead={<BookSwatch chapter={chapter} />}
              label={persona.label.charAt(0).toUpperCase() + persona.label.slice(1)}
              detail={`${chapter ? `${chapterLabel(chapter)} chapter` : ""}${persona.guardianView ? ". Viewed as a guardian" : ""}`}
              onPress={() => void open(persona)}
            />
          );
        })}
      </View>
    </Screen>
  );
}
