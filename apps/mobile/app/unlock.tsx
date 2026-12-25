import { useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { copy } from "@/copy";
import { Button, Notice, RowLink, Screen, Txt } from "@/ui/kit";
import { LifeEdges } from "@/ui/book";
import { useVault } from "@/vault/vault-provider";

export default function Unlock() {
  const router = useRouter();
  const { unlock } = useVault();
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
  const tryUnlock = async () => {
    setState("busy");
    if (!(await unlock())) setState("failed");
  };
  return (
    <Screen
      marble={{ space: 230, play: true }}
      cover={
        <View style={{ gap: 18, paddingVertical: 4 }}>
          <Txt variant="hersGreeting" tone="onCover" style={{ maxWidth: 300 }}>{copy.unlock.title}</Txt>
          <Button onCover label={copy.unlock.action} icon="lock" busy={state === "busy"} onPress={() => void tryUnlock()} />
        </View>
      }
      underCover={<LifeEdges thickness={10} />}
    >
      {state === "failed" ? <Notice tone="info">{copy.unlock.failed}</Notice> : null}
      <RowLink icon="phone" label={copy.welcome.help} onPress={() => router.push("/help-now")} />
    </Screen>
  );
}
