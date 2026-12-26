import { useLocalSearchParams } from "expo-router";
import { PageEditor } from "@/features/page-editor";
import { useActivities } from "@/online/activities";
import { Loading, Screen } from "@/ui/kit";

export default function NewPage() {
  // Only a catalogue id travels in the address, never anything someone wrote.
  const { activity } = useLocalSearchParams<{ activity?: string }>();
  const { activities, find } = useActivities();
  if (activity && !activities) return <Screen back><Loading /></Screen>;
  const title = activity && find(activity)?.title;
  return <PageEditor page={null} start={title ? { title } : undefined} />;
}
