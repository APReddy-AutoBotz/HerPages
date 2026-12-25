"use client";
import { startTransition, useActionState, useEffect, useRef } from "react";
import { signIn, type SignInState } from "./actions";

export function SignInForm() {
  const [state, run, busy] = useActionState<SignInState, FormData>(signIn, { step: "email" });
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (state.step === "code" || state.problem) input.current?.focus();
  }, [state]);
  const byCode = state.step === "code";
  return (
    <form action={run} aria-busy={busy} onSubmit={(event) => {
      event.preventDefault();
      if (busy) return;
      const form = new FormData(event.currentTarget, (event.nativeEvent as SubmitEvent).submitter);
      startTransition(() => run(form));
    }}>
      {state.problem ? <p className="notice danger" role="alert">{state.problem}</p> : null}
      {byCode ? (
        <>
          <p role="status">A code was sent to <strong>{state.email}</strong>. It works for a short time.</p>
          <input type="hidden" name="email" value={state.email} />
          <div className="field">
            <label htmlFor="code">Code from the email</label>
            <input ref={input} id="code" name="code" key="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,12}" required />
          </div>
        </>
      ) : (
        <div className="field">
          <label htmlFor="email">Work email</label>
          <input ref={input} id="email" name="email" key="email" type="email" autoComplete="email" defaultValue={state.email} required />
        </div>
      )}
      <p className="buttons">
        <button className="button" name="step" value={byCode ? "code" : "email"}>{byCode ? "Sign in" : "Email me a code"}</button>
        {byCode ? <button className="button second" name="step" value="restart" formNoValidate>Use another email</button> : null}
      </p>
    </form>
  );
}
