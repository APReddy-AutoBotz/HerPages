import { useState } from "react";
import { copy } from "@/copy";
import { Dialog, Field, Notice } from "./kit";

/** Whole-vault deletion asks for a typed word, because nothing can bring it back. */
export function ConfirmDelete({ open, title, body, action = copy.privacy.deleteAction, onClose, onConfirm }: { open: boolean; title: string; body: string; action?: string; onClose: () => void; onConfirm: () => Promise<void> }) {
  const [word, setWord] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
  const close = () => {
    setWord("");
    setState("idle");
    onClose();
  };
  return (
    <Dialog
      open={open}
      title={title}
      body={body}
      danger
      confirm={action}
      confirmDisabled={![copy.privacy.word, "DELETE"].includes(word.normalize("NFC").trim().toUpperCase())}
      busy={state === "busy"}
      onClose={close}
      onConfirm={() => {
        setState("busy");
        onConfirm().catch(() => setState("failed"));
      }}
    >
      <Field label={copy.privacy.typeWord} value={word} onChangeText={setWord} autoCapitalize="characters" autoCorrect={false} />
      {state === "failed" ? <Notice tone="danger">{copy.common.somethingFailed}</Notice> : null}
    </Dialog>
  );
}
