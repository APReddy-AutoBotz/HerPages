import { copy } from "@/copy";
import { HelpList } from "@/features/help-list";
import { Screen } from "@/ui/kit";

export default function HelpTab() {
  return <Screen tab title={copy.help.title}><HelpList /></Screen>;
}
