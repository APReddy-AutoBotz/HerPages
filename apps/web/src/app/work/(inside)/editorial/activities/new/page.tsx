import { DEMO_ACTIVITIES } from "@herpages/catalog";
import { ActionForm } from "@/ui/form";
import { Back } from "@/ui/kit";
import { createActivity } from "../../../actions";
import { ActivityFields } from "../../../activity-fields";

export default async function NewActivity({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  const { from } = await searchParams;
  const a = DEMO_ACTIVITIES.find((one) => one.id === from);
  return (
    <div className="reading">
      <Back href="/work/editorial/activities">Activities</Back>
      <h1>Write an activity</h1>
      <p className="lead">Another editor has to approve it. You cannot publish something you wrote.</p>
      <ActionForm action={createActivity}>
        <ActivityFields activity={a && { ...a, themes: a.interests, min_age: a.minAge, max_age: a.maxAge }} />
        <button className="button">Save as a draft</button>
      </ActionForm>
    </div>
  );
}
