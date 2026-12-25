import { addDays, civilDateOf, type SaveState } from "@herpages/domain";
import { StaleRevisionError, ValidationError, type Page, type PageInput } from "@herpages/vault-core";
import { useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, View } from "react-native";
import { copy } from "@/copy";
import { Button, Chip, ChipRow, DateField, Field, Loading, Notice, readDate, Screen, Toggle, Txt } from "@/ui/kit";
import { StorageChip } from "@/ui/page-sheet";
import { useStore } from "@/vault/vault-provider";

const AUTOSAVE_MS = 700;

/** What is typed, before it becomes a PageInput. */
interface Form {
  title: string;
  body: string;
  /** Raw date boxes; may be half typed. */
  date: string;
  tags: string;
  isMilestone: boolean;
}

const splitTags = (text: string) => text.split(",").map((tag) => tag.trim()).filter(Boolean);
const formOf = (input: PageInput): Form => ({ title: input.title, body: input.body, date: input.occurredOn, tags: input.tags.join(", "), isMilestone: input.isMilestone });
const inputOf = (form: Form): PageInput => ({ title: form.title, body: form.body, occurredOn: readDate(form.date) ?? form.date, tags: splitTags(form.tags), isMilestone: form.isMilestone });
const isBlank = (form: Form) => !form.title.trim() && !form.body.trim();

/**
 * Writes an encrypted draft as someone types, so a killed app or a tapped Back
 * button loses nothing. Saving turns the draft into the Page in one transaction.
 */
export function PageEditor({ page, start }: { page: Page | null; start?: Partial<PageInput> }) {
  const t = copy.editor;
  const router = useRouter();
  const { store, run } = useStore();
  const today = civilDateOf(new Date());
  const pageId = page?.id ?? null;
  const [original] = useState<Form>(() => formOf(page ?? { title: "", body: "", occurredOn: today, tags: [], isMilestone: false, ...start }));
  const [form, setForm] = useState<Form>(original);
  const [ready, setReady] = useState(false);
  const [restored, setRestored] = useState(false);
  const [otherDate, setOtherDate] = useState(false);
  const [save, setSave] = useState<SaveState>(page ? "saved" : "unsaved");
  const [draftKept, setDraftKept] = useState(false);
  const [errors, setErrors] = useState<{ title?: string; body?: string; date?: string; form?: string }>({});

  const latest = useRef(form);
  const draftId = useRef<string | undefined>(undefined);
  const dirty = useRef(false);
  const finished = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const writing = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    void store?.findDraft(pageId).then((draft) => {
      if (draft) {
        draftId.current = draft.id;
        const restoredForm = formOf(draft.input);
        latest.current = restoredForm;
        setForm(restoredForm);
        setRestored(true);
      }
      setOtherDate(![today, addDays(today, -1)].includes(latest.current.date));
      setReady(true);
    });
    // Only on opening: later drafts are this editor's own.
  }, [store, pageId]);

  const flush = useCallback((): Promise<void> => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    writing.current = writing.current.then(async () => {
      if (!store || !dirty.current || finished.current) return;
      dirty.current = false;
      const current = latest.current;
      try {
        if (isBlank(current) && !page) {
          if (draftId.current) await store.discardDraft(draftId.current);
          draftId.current = undefined;
          setDraftKept(false);
        } else {
          draftId.current = await store.saveDraft({ id: draftId.current, pageId, input: inputOf(current) });
          setDraftKept(true);
        }
      } catch {
        dirty.current = true;
        setSave("failed");
        setErrors({ form: t.saveFailed });
      }
    });
    return writing.current;
  }, [store, page, pageId, t.saveFailed]);

  const change = (part: Partial<Form>) => {
    const next = { ...latest.current, ...part };
    latest.current = next;
    dirty.current = true;
    setForm(next);
    setSave("unsaved");
    setErrors({});
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), AUTOSAVE_MS);
  };

  // Leaving the screen or the app writes the last keystrokes immediately.
  const runRef = useRef(run);
  runRef.current = run;
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => void (state !== "active" && flush()));
    return () => {
      subscription.remove();
      if (!finished.current) void flush().then(() => runRef.current(async () => undefined)).catch(() => undefined);
    };
  }, [flush]);

  const submit = async () => {
    const date = readDate(form.date);
    if (!date) return setErrors({ date: t.badDate });
    setSave("saving");
    await flush();
    const input = { ...inputOf(form), occurredOn: date };
    try {
      const saved = await run((s) => (page ? s.updatePage(page.id, page.revision, input, draftId.current) : s.createPage(input, draftId.current)));
      finished.current = true;
      if (page && router.canGoBack()) router.back();
      else router.replace(`/page/${saved.id}`);
    } catch (error) {
      setSave(error instanceof ValidationError ? "unsaved" : "failed");
      if (error instanceof StaleRevisionError) setErrors({ form: t.stale });
      else if (error instanceof ValidationError) setErrors({ [error.field === "title" ? "title" : "body"]: error.code === "empty" ? t.empty : t.tooLong });
      else setErrors({ form: t.saveFailed });
    }
  };

  const discard = async () => {
    if (timer.current) clearTimeout(timer.current);
    dirty.current = false;
    await writing.current;
    if (draftId.current) await run((s) => s.discardDraft(draftId.current as string));
    draftId.current = undefined;
    latest.current = original;
    setForm(original);
    setRestored(false);
    setDraftKept(false);
    setSave(page ? "saved" : "unsaved");
    setOtherDate(![today, addDays(today, -1)].includes(original.date));
  };

  if (!ready) return <Screen back><Loading /></Screen>;
  const yesterday = addDays(today, -1);
  const label = { unsaved: "not_saved", saving: "saving_locally", failed: "save_failed", saved: "on_this_device" } as const;

  return (
    <Screen
      back
      paper
      title={page ? t.editTitle : t.newTitle}
      footer={<Button label={save === "failed" ? copy.common.retry : t.save} busy={save === "saving"} onPress={() => void submit()} />}
    >
      {restored ? <Notice tone="info" action={<Button kind="secondary" label={t.draftDiscard} onPress={() => void discard()} />}>{t.draftFound}</Notice> : null}
      {errors.form ? <Notice tone="danger">{errors.form}</Notice> : null}
      <Field hers="title" label={t.title} placeholder={t.titleSpace} value={form.title} onChangeText={(title) => change({ title })} error={errors.title} autoCapitalize="sentences" />
      <Field hers="body" label={t.body} placeholder={t.bodySpace} value={form.body} onChangeText={(body) => change({ body })} error={errors.body} multiline minHeight={240} />
      <View style={{ gap: 8 }}>
        <Txt variant="strong">{t.date}</Txt>
        <ChipRow radio label={t.date}>
          <Chip radio label={t.today} selected={!otherDate && form.date === today} onPress={() => { setOtherDate(false); change({ date: today }); }} />
          <Chip radio label={t.yesterday} selected={!otherDate && form.date === yesterday} onPress={() => { setOtherDate(false); change({ date: yesterday }); }} />
          <Chip radio label={t.otherDate} selected={otherDate} onPress={() => { if (!otherDate) { setOtherDate(true); change({ date: "" }); } }} />
        </ChipRow>
        {otherDate ? <DateField label={t.otherDate} hint={t.dateHint} value={form.date} onChange={(date) => change({ date })} error={errors.date} /> : null}
      </View>
      <Field label={t.tags} hint={t.tagsHint} optional value={form.tags} onChangeText={(tags) => change({ tags })} autoCapitalize="none" />
      <Toggle label={t.milestone} body={copy.plant.milestone} value={form.isMilestone} onChange={(isMilestone) => change({ isMilestone })} />
      <View style={{ gap: 6 }}>
        <StorageChip label={label[save]} />
        {draftKept && save === "unsaved" ? <Txt variant="small" tone="mutedText">{t.draftKept}</Txt> : null}
      </View>
    </Screen>
  );
}
