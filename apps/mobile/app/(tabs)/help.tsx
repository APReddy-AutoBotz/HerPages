import { copy } from "@/copy";
import { HelpList } from "@/features/help-list";
import { Screen, Txt } from "@/ui/kit";

export default function HelpTab() {
  return (
    <Screen
      tab
      cover={
        <>
          <Txt variant="display" tone="onCover">{copy.help.title}</Txt>
          <Txt tone="onCover">{copy.help.intro}</Txt>
        </>
      }
    >
      <HelpList />
    </Screen>
  );
}
