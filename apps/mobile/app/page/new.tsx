import { useLocalSearchParams } from "expo-router";
import { DEMO_ACTIVITIES } from "@herpages/catalog";
import { PageEditor } from "@/features/page-editor";

export default function NewPage() {
  // Only a catalogue id travels in the address, never anything someone wrote.
  const { activity } = useLocalSearchParams<{ activity?: string }>();
  const title = DEMO_ACTIVITIES.find((a) => a.id === activity)?.title;
  return <PageEditor page={null} start={title ? { title } : undefined} />;
}
