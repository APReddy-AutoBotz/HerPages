import { copy } from "@/copy";
import { HelpList } from "@/features/help-list";
import { Screen, Txt } from "@/ui/kit";

export default function HelpNow() {
  return <Screen back title={copy.help.title}><Txt>{copy.help.intro}</Txt><HelpList /></Screen>;
}
