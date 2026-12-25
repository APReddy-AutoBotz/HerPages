import { copy } from "@/copy";
import { HelpList } from "@/features/help-list";
import { Screen, Txt } from "@/ui/kit";

export default function HelpTab() {
  return (
    <Screen
      tab
      head={
        <>
          <Txt variant="display">{copy.help.title}</Txt>
          <Txt>{copy.help.intro}</Txt>
        </>
      }
    >
      <HelpList />
    </Screen>
  );
}
