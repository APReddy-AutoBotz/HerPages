import { redirect } from "next/navigation";
import { readSession } from "@/server/session";
import { readFactors } from "./factors";
import { CodeForm, SetUpForm } from "./form";

export default async function SecondStep() {
  const token = await readSession();
  if (!token) redirect("/work/sign-in");
  const factors = await readFactors(token);
  if (!factors) redirect("/work/sign-in");
  const ready = factors.find((factor) => factor.status === "verified");
  return (
    <div className="reading">
      <h1>{ready ? "Confirm it is you" : "Add a second step"}</h1>
      <p className="lead">Editing, checking and reading applications affects other people, so an email alone is not enough. You also need a code from an authenticator app on your phone.</p>
      {ready ? <CodeForm /> : <SetUpForm />}
    </div>
  );
}
