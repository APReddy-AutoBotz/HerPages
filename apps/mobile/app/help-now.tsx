import { copy } from "@/copy";
import { HelpList } from "@/features/help-list";
import { Screen } from "@/ui/kit";

export default function HelpNow() {
  return <Screen back title={copy.help.title}><HelpList /></Screen>;
}
