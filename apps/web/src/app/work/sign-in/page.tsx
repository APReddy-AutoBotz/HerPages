import { signInProvider } from "@/server/settings";
import { SignInForm } from "./form";

export default async function SignIn() {
  return (
    <div className="reading">
      <h1>Sign in</h1>
      <p className="lead">This workspace is for organizations that list opportunities and for the editors who check them. It has no diaries in it: those never leave the phone.</p>
      {signInProvider() ? <SignInForm /> : <p className="notice plain" role="status">Signing in is not open yet.</p>}
    </div>
  );
}
