import { ActionForm } from "@/ui/form";
import { Back, CommandKey, Field } from "@/ui/kit";
import { registerOrganization } from "../../actions";

export default function NewOrganization() {
  return (
    <div className="reading">
      <Back href="/work">Workspace</Back>
      <h1>Register an organization</h1>
      <p className="lead">Anyone can write drafts straight away. Before a listing can go to an editor, someone at HerPages checks that the organization is real and that you speak for it.</p>
      <ActionForm action={registerOrganization}>
        <CommandKey />
        <Field label="Name, as it appears on your website" name="name" required minLength={2} maxLength={120} autoComplete="organization" />
        <button className="button">Register</button>
      </ActionForm>
    </div>
  );
}
