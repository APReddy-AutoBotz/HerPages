import { copy } from "@/copy";
import { HelpList } from "@/features/help-list";
import { useTheme } from "@/theme/theme";
import { Screen, Txt } from "@/ui/kit";

export default function HelpTab() {
  // Stays open under the other tabs, so it has to be drawn again when she changes the language.
  useTheme();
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
