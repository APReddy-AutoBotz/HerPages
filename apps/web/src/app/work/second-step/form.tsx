"use client";
import { startTransition, useActionState } from "react";
import { secondStep, type SecondStepState } from "./actions";

function useStep() {
  const [state, run, busy] = useActionState<SecondStepState, FormData>(secondStep, {});
  const form = {
    action: run,
    "aria-busy": busy,
    onSubmit: (event: React.FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      if (busy) return;
      const data = new FormData(event.currentTarget, (event.nativeEvent as SubmitEvent).submitter);
      startTransition(() => run(data));
    },
  };
  return { state, form };
}

const Problem = ({ text }: { text?: string | undefined }) => (text ? <p className="notice danger" role="alert">{text}</p> : null);
const Code = () => (
  <>
    <div className="field">
      <label htmlFor="code">Six-digit code from the app</label>
      <input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,8}" required />
    </div>
    <button className="button" name="step" value="code">Confirm</button>
  </>
);

export function CodeForm() {
  const { state, form } = useStep();
  return <form {...form}><Problem text={state.problem} /><Code /></form>;
}

export function SetUpForm() {
  const { state, form } = useStep();
  return (
    <form {...form}>
      <Problem text={state.problem} />
      {state.factor ? (
        <>
          <p>Scan this with an authenticator app such as Google Authenticator, Aegis or 1Password.</p>
          <img className="qr" src={state.picture} alt="Set-up code for an authenticator app. The same code is written below." />
          <p>Or type this into the app:</p>
          <p className="code">{state.secret}</p>
          <p className="hint">Keep that app. If you lose it, an administrator has to check who you are before you can work here again.</p>
          <Code />
        </>
      ) : <button className="button" name="step" value="start">Set it up</button>}
    </form>
  );
}
