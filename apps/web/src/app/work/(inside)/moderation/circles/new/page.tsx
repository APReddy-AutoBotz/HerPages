import { ActionForm } from "@/ui/form";
import { Back, CommandKey } from "@/ui/kit";
import { createCircle } from "../../../actions";
import { CircleFields } from "../fields";

export default function NewCircle() {
  return (
    <div className="reading">
      <Back href="/work/moderation">Moderators&apos; desk</Back>
      <h1>Start a circle</h1>
      <p>Nobody can see it until you open it.</p>
      <ActionForm action={createCircle}>
        <CommandKey />
        <CircleFields />
        <button className="button">Save</button>
      </ActionForm>
    </div>
  );
}
