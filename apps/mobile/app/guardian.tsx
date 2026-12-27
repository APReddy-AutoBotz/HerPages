import { useRouter } from "expo-router";
import { serviceSettings } from "@/account/settings";
import { copy } from "@/copy";
import { Button, Notice, Screen, Txt } from "@/ui/kit";

export default function Guardian() {
  const router = useRouter();
  return (
    <Screen back title={serviceSettings ? copy.family.title : copy.guardian.title}>
      <Txt>{serviceSettings ? copy.family.start : copy.guardian.body}</Txt>
      <Notice tone="warning">{copy.guardian.please}</Notice>
      <Button label={copy.guardian.sample} onPress={() => router.push("/sample")} />
    </Screen>
  );
}
