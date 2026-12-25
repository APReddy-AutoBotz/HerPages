import type { Account } from "@herpages/vault-backup";
import { useState } from "react";
import { copy } from "@/copy";
import { Button, Field, Notice, Txt } from "@/ui/kit";
import { accountProblem } from "./account";

const t = copy.account;

export function SignInForm({ account, known, onDone }: { account: Account; known?: string | undefined; onDone: () => void }) {
  const [email, setEmail] = useState(known ?? "");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"email" | "code">("email");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ email?: string; code?: string; form?: string }>({});

  const attempt = async (work: () => Promise<void>) => {
    setBusy(true);
    setError({});
    try {
      await work();
    } catch (problem) {
      setError({ form: accountProblem(problem).message });
    } finally {
      setBusy(false);
    }
  };
  const send = () => {
    const tidy = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(tidy)) return setError({ email: t.badEmail });
    void attempt(async () => {
      await account.askForCode(tidy);
      setEmail(tidy);
      setStep("code");
    });
  };
  const signIn = () => {
    const tidy = code.replace(/\s/g, "");
    if (!tidy) return setError({ code: t.needCode });
    void attempt(async () => {
      await account.signIn(email, tidy);
      onDone();
    });
  };

  return (
    <>
      {step === "email" ? (
        <>
          <Field label={t.email} hint={t.emailHint} value={email} onChangeText={setEmail} error={error.email} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" />
          {error.form ? <Notice tone="danger">{error.form}</Notice> : null}
          <Button label={t.sendCode} busy={busy} onPress={send} />
        </>
      ) : (
        <>
          <Txt live>{t.sent(email)}</Txt>
          <Field label={t.code} value={code} onChangeText={setCode} error={error.code} keyboardType="number-pad" autoComplete="one-time-code" maxLength={12} />
          {error.form ? <Notice tone="danger">{error.form}</Notice> : null}
          <Button label={t.signIn} busy={busy} onPress={signIn} />
          <Button kind="quiet" label={t.otherEmail} onPress={() => { setStep("email"); setCode(""); setError({}); }} />
        </>
      )}
    </>
  );
}
