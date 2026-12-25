import { useState } from "react";
import { copy } from "@/copy";
import { wordsProblem } from "@/features/copy-words";
import { Button, Field, Notice } from "@/ui/kit";
import { usePrivateScreen } from "@/ui/private-screen";
import { accountProblem } from "./account";

/** Takes the 24 words. They are used on this phone and never sent. */
export function WordsForm({ action, busyLabel, explain = (error) => accountProblem(error).message, onSubmit }: {
  action: string; busyLabel: string; explain?: (error: unknown) => string; onSubmit: (words: string) => Promise<void>;
}) {
  usePrivateScreen();
  const t = copy.openCopy;
  const [words, setWords] = useState("");
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const submit = async () => {
    const problem = wordsProblem(words);
    setWrong(problem);
    setFailed(null);
    if (problem) return;
    setBusy(true);
    try {
      await onSubmit(words);
    } catch (error) {
      setFailed(explain(error));
      setBusy(false);
    }
  };
  return (
    <>
      <Field label={t.words} hint={t.wordsHint} value={words} onChangeText={setWords} error={wrong} multiline minHeight={150} autoCapitalize="none" autoCorrect={false} />
      {failed ? <Notice tone="danger">{failed}</Notice> : null}
      <Button label={busy ? busyLabel : action} busy={busy} onPress={() => void submit()} />
    </>
  );
}
