import { ageOn, civilDateOf, type CivilDate } from "@herpages/domain";
import { restoreArchive, type ArchiveSummary, type PhotoFiles } from "@herpages/vault-archive";
import { UnsupportedSchemaError, VaultStore } from "@herpages/vault-core";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AppState } from "react-native";
import { canHaveAccount } from "@/account/settings";
import { copy } from "@/copy";
import { DEFAULT_PREFERENCES, ThemeProvider, type Preferences } from "@/theme/theme";
import { fillWithSampleData, sampleClock, suggestedChapter, type Persona } from "@/features/personas";
import type { VaultDatabase } from "@herpages/vault-port";
import { childBackend, deviceBackend, MemoryPhotoFiles, openSampleDatabase } from "./backend";
import { awayWatch, coversOnLeaving } from "./away";
import { borrowChild, type Child, closeChildren, deleteChild, deleteChildren, mayOpen } from "./children";
import { closeNotebook } from "./close";
import { deps, openNotebook, type OpenVault } from "./notebook";

export { deps } from "./notebook";

/** Being away longer than this locks the vault again. */
const LOCK_AFTER_MS = 60_000;
/** Choosing a photo or a folder happens in another app and can take a while. */
const LOCK_AFTER_PICKER_MS = 5 * 60_000;

export interface Profile {
  name: string;
  birthDate: CivilDate | null;
}

/** "closing": her screens are gone already, and what was open is being closed. */
export type VaultStatus = "loading" | "new" | "locked" | "open" | "closing" | "blocked";
export type BlockedReason = "key_missing" | "failed" | "newer";

interface VaultState {
  status: VaultStatus;
  blocked: BlockedReason | null;
  /** Null while a person's own vault is open. */
  persona: Persona | null;
  /** Set while the Pages on the screens are a child's, kept by the guardian whose phone this is. */
  child: Child | null;
  /** Accounts are for adults, in their own notebook. Never in a sample and never in a child's Pages. */
  accountAllowed: boolean;
  profile: Profile;
  /** Age from the locally entered birth date. For suggestions only, never for permission. */
  age: number | null;
  preferences: Preferences;
  storageKind: "encrypted_device" | "demo_memory";
  /**
   * This phone has no screen lock, so one press opens her Pages for anyone holding it. Looked at again whenever the
   * app comes to the front, because she changes it in the phone's settings and not here.
   */
  opensForAnyone: boolean;
  /** Goes up after every write so screens reload. */
  version: number;
  create(profile: Profile, preferences: Preferences): Promise<void>;
  unlock(): Promise<boolean>;
  lock(): Promise<void>;
  startSample(persona: Persona): Promise<void>;
  leaveSample(): Promise<void>;
  /** Deletes the notebook that is open. Her own takes the children's on this phone with it. */
  destroy(): Promise<void>;
  /** Makes empty Pages for a child. Her own notebook stays the open one. */
  createChild(child: Child): Promise<void>;
  /** Puts a child's Pages on the screens and closes her own. `lock` is the way back. */
  openChild(child: Child): Promise<void>;
  setProfile(profile: Profile): Promise<void>;
  setPreferences(change: Partial<Preferences>): Promise<void>;
  /** Fills this device from an encrypted copy. Throws and keeps nothing if it cannot be read completely. */
  restore(lines: AsyncIterable<string>, words: string): Promise<ArchiveSummary>;
  /** Fills this device with whatever `fill` brings. Keeps nothing if it fails. */
  bringBack<T>(fill: (target: { db: VaultDatabase; photos: PhotoFiles }) => Promise<T>): Promise<T>;
  /** Runs work that sends the person to a system picker, without locking behind them. */
  withPicker<T>(work: () => Promise<T>): Promise<T>;
}

const Context = createContext<VaultState | null>(null);

const StoreContext = createContext<{ open: OpenVault | null; changed: () => void }>({ open: null, changed: () => undefined });

/**
 * The cover over her screens while the app is put away. A context of its own: it changes each time she leaves and
 * comes back, and only what draws the cover has to hear of that.
 */
const CoverContext = createContext<{ covered: boolean; touched: () => void }>({ covered: false, touched: () => undefined });

const NO_PROFILE: Profile = { name: "", birthDate: null };

/** The first things every notebook holds. */
async function begin(store: VaultStore, profile: Profile, preferences: Preferences): Promise<void> {
  await store.setSetting("profile", profile);
  await store.setSetting("preferences", preferences);
  // Styles were just offered during setup; Today waits for the next birthday that changes the suggestion.
  await store.setSetting("chapter_offer_answered", suggestedChapter(profile.birthDate ? ageOn(profile.birthDate, civilDateOf(new Date())) : null));
}

export function VaultProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<VaultStatus>("loading");
  const [blocked, setBlocked] = useState<BlockedReason | null>(null);
  const [open, setOpen] = useState<OpenVault | null>(null);
  const [persona, setPersona] = useState<Persona | null>(null);
  const [child, setChild] = useState<Child | null>(null);
  const [profile, setProfileState] = useState<Profile>(NO_PROFILE);
  const [preferences, setPreferencesState] = useState<Preferences>(DEFAULT_PREFERENCES);
  const [opensForAnyone, setOpensForAnyone] = useState(false);
  const [covered, setCovered] = useState(false);
  const [version, setVersion] = useState(0);
  const changed = useCallback(() => setVersion((v) => v + 1), []);
  const storeRef = useRef<VaultStore | null>(null);
  const pickerOpen = useRef(false);
  const personaRef = useRef<Persona | null>(null);
  storeRef.current = open?.store ?? null;
  personaRef.current = persona;

  const lookAtThePhoneLock = useCallback(async () => {
    // If the phone will not say, nothing is claimed either way: the words stay as they are.
    try { setOpensForAnyone(await deviceBackend.opensForAnyone()); } catch { /* unknown */ }
  }, []);

  const settle = useCallback(async () => {
    setOpen(null);
    setPersona(null);
    setChild(null);
    setProfileState(NO_PROFILE);
    // Her language stays while the notebook is locked: the lock screen and the help numbers have to be readable.
    setPreferencesState((last) => ({ ...DEFAULT_PREFERENCES, language: last.language }));
    try {
      // Before the first screen is chosen, so that it never says "locked" and then takes it back.
      await lookAtThePhoneLock();
      const presence = await deviceBackend.presence();
      setBlocked(presence === "key_missing" ? "key_missing" : null);
      setStatus(presence === "none" ? "new" : presence === "present" ? "locked" : "blocked");
    } catch {
      setBlocked("failed");
      setStatus("blocked");
    }
  }, [lookAtThePhoneLock]);

  useEffect(() => void settle(), [settle]);

  const adopt = useCallback(async (next: VaultStore, photoFiles: PhotoFiles = deviceBackend.photos) => {
    const vault = await openNotebook(next, photoFiles);
    setProfileState((await next.getSetting<Profile>("profile")) ?? NO_PROFILE);
    const kept = await next.getSetting<Preferences>("preferences");
    setPreferencesState((last) => ({ ...DEFAULT_PREFERENCES, language: last.language, ...kept }));
    setOpen(vault);
    setStatus("open");
  }, []);

  const lock = useCallback(async () => {
    const hers = storeRef.current;
    await closeNotebook(
      () => {
        setStatus((now) => (now === "open" ? "closing" : now));
        setCovered(false);
      },
      // The browser demo keeps its memory so "unlock" has something to return to.
      [closeChildren, async () => { if (deviceBackend.kind === "encrypted_device") await hers?.close(); }],
      settle,
    );
  }, [settle]);

  const [away] = useState(awayWatch);
  /** The app is on the screen again: she is back, or somebody else has her phone. */
  const cameBack = useCallback(() => {
    // Her own notebook only: the sample is not hers and has nothing to protect.
    const hersIsOpen = storeRef.current !== null && !personaRef.current;
    // Too long away: her screens go in this same moment, from under the cover, and then the notebook closes.
    // A part of closing that failed is not said to anybody here: the notebook is closed all the same, and whoever
    // holds the phone now is not told anything about it.
    if (away.back(hersIsOpen, Date.now(), pickerOpen.current ? LOCK_AFTER_PICKER_MS : LOCK_AFTER_MS)) lock().catch(() => undefined);
    else setCovered(false);
  }, [away, lock]);

  useEffect(() => {
    if (deviceBackend.kind !== "encrypted_device") return;
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") {
        const hersIsOpen = storeRef.current !== null && !personaRef.current;
        away.left(hersIsOpen, Date.now());
        if (coversOnLeaving(state, hersIsOpen, pickerOpen.current)) setCovered(true);
        return;
      }
      // She may have been in the phone's settings.
      void lookAtThePhoneLock();
      cameBack();
    });
    return () => subscription.remove();
  }, [away, cameBack, lookAtThePhoneLock]);

  const bringBack = useCallback(async <T,>(fill: (target: { db: VaultDatabase; photos: PhotoFiles }) => Promise<T>): Promise<T> => {
    let result: { of: T } | null = null;
    const db = await deviceBackend.restore(async (target) => {
      result = { of: await fill({ db: target, photos: deviceBackend.photos }) };
    });
    await adopt(await VaultStore.open(db, deps));
    if (!result) throw new Error("Nothing was brought back");
    return (result as { of: T }).of;
  }, [adopt]);

  const age = profile.birthDate ? ageOn(profile.birthDate, civilDateOf(new Date())) : null;
  const value = useMemo<VaultState>(
    () => ({
      status,
      blocked,
      persona,
      child,
      accountAllowed: canHaveAccount(persona !== null || child !== null, age),
      profile,
      preferences,
      version,
      age,
      storageKind: persona ? "demo_memory" : deviceBackend.kind,
      opensForAnyone,
      async create(nextProfile, nextPreferences) {
        const next = await VaultStore.open(await deviceBackend.create(), deps);
        await begin(next, nextProfile, nextPreferences);
        await adopt(next);
      },
      async unlock() {
        try {
          const db = await deviceBackend.unlock(copy.unlock.prompt);
          if (!db) return false;
          await adopt(await VaultStore.open(db, deps));
          return true;
        } catch (error) {
          setBlocked(error instanceof UnsupportedSchemaError ? "newer" : "failed");
          setStatus("blocked");
          return false;
        }
      },
      lock,
      async startSample(next) {
        const clock = sampleClock(deps.now);
        const sample = await VaultStore.open(await openSampleDatabase(), { ...deps, now: clock.now });
        await fillWithSampleData(sample, next, civilDateOf(new Date()));
        clock.stop();
        // First, so that nothing takes the sample for her own notebook.
        setPersona(next);
        await adopt(sample, new MemoryPhotoFiles());
      },
      async leaveSample() {
        await storeRef.current?.close();
        await settle();
      },
      async destroy() {
        if (child) {
          await deleteChild(child.id);
        } else {
          await deleteChildren();
          await storeRef.current?.close();
          await deviceBackend.destroy();
        }
        await settle();
      },
      async createChild(next) {
        const backend = childBackend(next.id);
        const db = await backend.create();
        try {
          await begin(await VaultStore.open(db, deps), { name: next.name, birthDate: next.birthDate },
            { ...DEFAULT_PREFERENCES, language: preferences.language, chapter: suggestedChapter(ageOn(next.birthDate, civilDateOf(new Date()))) });
          if (backend.kind === "encrypted_device") await db.close();
        } catch (error) {
          await db.close().catch(() => undefined);
          await backend.destroy();
          throw error;
        }
      },
      async openChild(next) {
        if (!mayOpen(next)) throw new Error("These Pages can't be opened here any more");
        const theirs = await borrowChild(next.id).vault;
        const own = storeRef.current;
        // First, so that nothing takes them for her own notebook.
        setChild(next);
        try {
          await adopt(theirs.store, theirs.photoFiles);
        } catch (error) {
          setChild(null);
          throw error;
        }
        if (deviceBackend.kind === "encrypted_device") await own?.close();
      },
      restore: (lines, words) => bringBack(async (target) => (await restoreArchive(lines, words, target, deps)).summary),
      bringBack,
      async withPicker(work) {
        pickerOpen.current = true;
        try {
          return await work();
        } finally {
          pickerOpen.current = false;
        }
      },
      async setProfile(next) {
        await storeRef.current?.setSetting("profile", next);
        setProfileState(next);
      },
      async setPreferences(change) {
        const next = { ...preferences, ...change };
        await storeRef.current?.setSetting("preferences", next);
        setPreferencesState(next);
      },
    }),
    [status, blocked, persona, child, profile, preferences, opensForAnyone, version, age, adopt, bringBack, lock, settle],
  );
  const storeValue = useMemo(() => ({ open, changed }), [open, changed]);
  // A touch reaches the cover only if the app is on the screen. Should the phone ever not say so, the touch does.
  const coverValue = useMemo(() => ({ covered, touched: cameBack }), [covered, cameBack]);

  return (
    <Context.Provider value={value}>
      <StoreContext.Provider value={storeValue}>
        <CoverContext.Provider value={coverValue}>
          <ThemeProvider preferences={preferences}>{children}</ThemeProvider>
        </CoverContext.Provider>
      </StoreContext.Provider>
    </Context.Provider>
  );
}

/** Whether her screens are covered just now, and what a touch on the cover does. */
export const useCover = () => useContext(CoverContext);

export function useVault(): VaultState {
  const value = useContext(Context);
  if (!value) throw new Error("useVault needs VaultProvider");
  return value;
}

/** Gives the screens inside it a child's notebook, while her own stays open around them. */
export function ChildNotebook({ id, children }: { id: string; children: ReactNode }) {
  const { changed } = useContext(StoreContext);
  const [open, setOpen] = useState<OpenVault | null>(null);
  useEffect(() => {
    let over = false;
    const { vault, done } = borrowChild(id);
    vault.then((next) => { if (!over) setOpen(next); }).catch(() => undefined);
    return () => {
      over = true;
      void done();
    };
  }, [id]);
  const value = useMemo(() => ({ open, changed }), [open, changed]);
  return open ? <StoreContext.Provider value={value}>{children}</StoreContext.Provider> : null;
}

/** For writes. Call `run` so every screen refreshes afterwards. */
export function useStore() {
  const { open, changed } = useContext(StoreContext);
  const run = useCallback(
    async <T,>(work: (store: VaultStore, vault: OpenVault) => Promise<T>): Promise<T> => {
      if (!open) throw new Error("The vault is locked");
      const result = await work(open.store, open);
      changed();
      return result;
    },
    [open, changed],
  );
  return { store: open?.store ?? null, photos: open?.photos ?? null, photoFiles: open?.photoFiles ?? null, run };
}

/** Loads private data and reloads it after writes. `undefined` means still loading. */
export function useVaultData<T>(load: (store: VaultStore) => Promise<T>, key: string): T | undefined {
  const store = useContext(StoreContext).open?.store;
  const { version } = useVault();
  const [state, setState] = useState<{ key: string; data: T } | undefined>(undefined);
  const loadRef = useRef(load);
  loadRef.current = load;
  useEffect(() => {
    if (!store) return;
    let current = true;
    loadRef.current(store).then(
      (data) => current && setState({ key, data }),
      (error: unknown) => {
        // Locking closes the database under any read still in flight.
        if (current) throw error;
      },
    );
    return () => {
      current = false;
    };
  }, [store, version, key]);
  return state?.key === key ? state.data : undefined;
}
