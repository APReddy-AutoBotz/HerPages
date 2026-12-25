import { useState } from "react";
import { copy } from "@/copy";
import { copyProblem, wordsProblem } from "@/features/copy-words";
import { linesOf } from "@herpages/vault-archive";
import { pickCopy, type IncomingCopy } from "@/vault/archive-files";
import { useVault } from "@/vault/vault-provider";
import { Button, Field, Notice, Txt } from "./kit";
import { usePrivateScreen } from "./private-screen";

/** A file and 24 words: used both to check a copy and to restore one. */
export function CopyForm({ action, busyLabel, onSubmit }: { action: string; busyLabel: string; onSubmit: (lines: AsyncIterable<string>, words: string) => Promise<void> }) {
  usePrivateScreen();
  const t = copy.openCopy;
  const { withPicker } = useVault();
  const [file, setFile] = useState<IncomingCopy | null>(null);
  const [words, setWords] = useState("");
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<{ file?: string; words?: string; form?: string }>({});

  const choose = async () => {
    try {
      const next = await withPicker(pickCopy);
      if (next) setFile(next);
      setErrors({});
    } catch {
      setErrors({ file: copy.common.somethingFailed });
    }
  };
  const submit = async () => {
    const problem = wordsProblem(words);
    if (!file || problem) return setErrors({ ...(file ? {} : { file: t.needFile }), ...(problem ? { words: problem } : {}) });
    setErrors({});
    setBusy(true);
    try {
      await onSubmit(linesOf(file.chunks()), words);
      setWords("");
    } catch (error) {
      setErrors({ form: copyProblem(error) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {file ? <Txt>{t.chosen(file.name)}</Txt> : null}
      <Button kind="secondary" label={file ? t.change : t.choose} onPress={() => void choose()} />
      {errors.file ? <Notice tone="danger">{errors.file}</Notice> : null}
      <Field label={t.words} hint={t.wordsHint} value={words} onChangeText={setWords} error={errors.words} multiline minHeight={150} autoCapitalize="none" autoCorrect={false} />
      {errors.form ? <Notice tone="danger">{errors.form}</Notice> : null}
      <Button label={busy ? busyLabel : action} busy={busy} onPress={() => void submit()} />
    </>
  );
}
