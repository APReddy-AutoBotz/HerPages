import type { Account } from "@herpages/vault-backup";
import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { accountProblem } from "@/account/account";
import { copy } from "@/copy";
import { Button, Notice } from "@/ui/kit";

export interface Problem { code: string; message: string }
/** Other words for a refusal, where a screen knows better what it means there. */
export type Words = Record<string, string>;

export function onlineProblem(error: unknown, own: Words = {}): Problem {
  const { code, message } = accountProblem(error);
  return { code, message: own[code] ?? copy.online.problems[code] ?? message };
}

export const get = async <T,>(account: Account, path: string): Promise<T> =>
  (await account.service({ attempts: 2 })).call<T>({ method: "GET", path, signed: false });
export const post = async <T = void,>(account: Account, path: string, body?: object, attempts?: number): Promise<T> =>
  (await account.service(attempts ? { attempts } : {})).call<T>({ method: "POST", path, signed: false, ...(body ? { body } : {}) });

/** Fetches whenever the screen comes to the front. What was fetched before stays visible if that fails. */
export function useRemote<T>(load: () => Promise<T>, own?: Words) {
  const [data, setData] = useState<T | undefined>(undefined);
  const [problem, setProblem] = useState<Problem | null>(null);
  const latest = useRef({ load, own });
  latest.current = { load, own };
  const turn = useRef(0);
  const reload = useCallback(async () => {
    const mine = ++turn.current;
    try {
      const next = await latest.current.load();
      // A slow earlier answer never replaces a newer one.
      if (mine !== turn.current) return;
      setData(next);
      setProblem(null);
    } catch (error) {
      if (mine === turn.current) setProblem(onlineProblem(error, latest.current.own));
    }
  }, []);
  useFocusEffect(useCallback(() => void reload(), [reload]));
  return { data, problem, reload };
}

/** One command at a time. Afterwards the screen shows what the service says, not what was hoped for. */
export function useCommand(reload?: () => Promise<void>, own?: Words) {
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const running = useRef(false);
  const act = async (name: string, work: () => Promise<string | void>, words?: Words): Promise<boolean> => {
    if (running.current) return false;
    running.current = true;
    setBusy(name);
    setProblem(null);
    setDone(null);
    try {
      setDone((await work()) ?? null);
      return true;
    } catch (error) {
      setProblem(onlineProblem(error, { ...own, ...words }));
      return false;
    } finally {
      await reload?.();
      running.current = false;
      setBusy(null);
    }
  };
  return { act, busy, problem, done, setDone };
}

export function Trouble({ problem, onSignIn, onRetry }: { problem: Problem | null; onSignIn: () => void; onRetry?: (() => void) | undefined }) {
  if (!problem) return null;
  const t = copy.account;
  return (
    <Notice tone="danger" action={problem.code === "UNAUTHENTICATED" ? <Button kind="secondary" label={t.signInAgain} onPress={onSignIn} />
      : onRetry ? <Button kind="secondary" label={t.tryAgain} onPress={onRetry} /> : undefined}>
      {problem.message}
    </Notice>
  );
}
