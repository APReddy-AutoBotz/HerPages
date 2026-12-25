"use client";
import { type ReactNode, startTransition, useActionState, useEffect, useRef } from "react";
import type { FormState } from "@/server/api";

/**
 * A form that works before scripts load, keeps what was typed when something is refused,
 * and says what happened where a screen reader hears it.
 */
export function ActionForm({ action, children, className, summary }: { action: (state: FormState, form: FormData) => Promise<FormState>; children: ReactNode; className?: string; /** Folded away under these words until opened. */ summary?: string }) {
  const [state, run, busy] = useActionState(action, {});
  const message = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (state.problem) message.current?.focus();
  }, [state]);
  const form = (
    <form
      action={run}
      className={className}
      aria-busy={busy}
      onSubmit={(event) => {
        event.preventDefault();
        if (busy) return;
        const button = (event.nativeEvent as SubmitEvent).submitter;
        const form = new FormData(event.currentTarget, button);
        startTransition(() => run(form));
      }}
    >
      {state.problem ? (
        <p className="notice danger" role="alert" tabIndex={-1} ref={message}>
          {state.problem}
          {state.fields?.length ? ` Check: ${state.fields.map(fieldName).join(", ")}.` : null}
        </p>
      ) : null}
      {state.done ? <p className="notice success" role="status">{state.done}</p> : null}
      {children}
    </form>
  );
  // Without scripts the page loads again, so it has to come back open to show the answer.
  return summary ? <details open={Boolean(state.problem || state.done)}><summary>{summary}</summary>{form}</details> : form;
}

const fieldName = (path: string) => (path.split(".").at(-1) ?? path).replaceAll("_", " ");
