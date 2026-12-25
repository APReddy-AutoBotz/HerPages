import { useRouter } from "expo-router";
import { copy } from "@/copy";
import { Button, Notice, Screen, Txt } from "@/ui/kit";

export default function Guardian() {
  const router = useRouter();
  return (
    <Screen back title={copy.guardian.title}>
      <Txt>{copy.guardian.body}</Txt>
      <Notice tone="warning">{copy.guardian.please}</Notice>
      <Button label={copy.guardian.sample} onPress={() => router.push("/sample")} />
    </Screen>
  );
}
