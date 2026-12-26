import { ageOn, civilDateOf, type CivilDate } from "@herpages/domain";
import { PhotoVault, restoreArchive, type ArchiveSummary, type PhotoFiles } from "@herpages/vault-archive";
import { UnsupportedSchemaError, VaultStore } from "@herpages/vault-core";
import * as Crypto from "expo-crypto";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AppState } from "react-native";
import { copy } from "@/copy";
import { DEFAULT_PREFERENCES, ThemeProvider, type Preferences } from "@/theme/theme";
import { fillWithSampleData, sampleClock, suggestedChapter, type Persona } from "@/features/personas";
import type { VaultDatabase } from "@herpages/vault-port";
import { ExpoCryptoAeadProvider } from "@herpages/vault-native/crypto";
import { deviceBackend, MemoryPhotoFiles, openSampleDatabase } from "./backend";

/** Being away longer than this locks the vault again. */
const LOCK_AFTER_MS = 60_000;
/** Choosing a photo or a folder happens in another app and can take a while. */
const LOCK_AFTER_PICKER_MS = 5 * 60_000;

export interface Profile {
  name: string;
  birthDate: CivilDate | null;
}

export type VaultStatus = "loading" | "new" | "locked" | "open" | "blocked";
export type BlockedReason = "key_missing" | "failed" | "newer";

interface VaultState {
  status: VaultStatus;
  blocked: BlockedReason | null;
  /** Null while a person's own vault is open. */
  persona: Persona | null;
  profile: Profile;
  /** Age from the locally entered birth date. For suggestions only, never for permission. */
  age: number | null;
  preferences: Preferences;
  storageKind: "encrypted_device" | "demo_memory";
  /** Goes up after every write so screens reload. */
  version: number;
  create(profile: Profile, preferences: Preferences): Promise<void>;
  unlock(): Promise<boolean>;
  lock(): Promise<void>;
  startSample(persona: Persona): Promise<void>;
  leaveSample(): Promise<void>;
  destroy(): Promise<void>;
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
interface OpenVault {
  store: VaultStore;
  photos: PhotoVault;
  photoFiles: PhotoFiles;
}

const StoreContext = createContext<{ open: OpenVault | null; changed: () => void }>({ open: null, changed: () => undefined });

export const deps = { newId: () => Crypto.randomUUID(), now: () => new Date(), aead: new ExpoCryptoAeadProvider() };
const NO_PROFILE: Profile = { name: "", birthDate: null };

export function VaultProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<VaultStatus>("loading");
  const [blocked, setBlocked] = useState<BlockedReason | null>(null);
  const [open, setOpen] = useState<OpenVault | null>(null);
  const [persona, setPersona] = useState<Persona | null>(null);
  const [profile, setProfileState] = useState<Profile>(NO_PROFILE);
  const [preferences, setPreferencesState] = useState<Preferences>(DEFAULT_PREFERENCES);
  const [version, setVersion] = useState(0);
  const changed = useCallback(() => setVersion((v) => v + 1), []);
  const storeRef = useRef<VaultStore | null>(null);
  const pickerOpen = useRef(false);
  const personaRef = useRef<Persona | null>(null);
  storeRef.current = open?.store ?? null;
  personaRef.current = persona;

  const settle = useCallback(async () => {
    setOpen(null);
    setPersona(null);
    setProfileState(NO_PROFILE);
    // Her language stays while the notebook is locked: the lock screen and the help numbers have to be readable.
    setPreferencesState((last) => ({ ...DEFAULT_PREFERENCES, language: last.language }));
    try {
      const presence = await deviceBackend.presence();
      setBlocked(presence === "key_missing" ? "key_missing" : null);
      setStatus(presence === "none" ? "new" : presence === "present" ? "locked" : "blocked");
    } catch {
      setBlocked("failed");
      setStatus("blocked");
    }
  }, []);

  useEffect(() => void settle(), [settle]);

  const adopt = useCallback(async (next: VaultStore, photoFiles: PhotoFiles = deviceBackend.photos) => {
    const photos = new PhotoVault(next, photoFiles, deps.aead, deps.newId);
    // Leftovers are unreadable already, so failing to clear them must not keep anyone out.
    await photos.sweep().catch(() => 0);
    setProfileState((await next.getSetting<Profile>("profile")) ?? NO_PROFILE);
    const kept = await next.getSetting<Preferences>("preferences");
    setPreferencesState((last) => ({ ...DEFAULT_PREFERENCES, language: last.language, ...kept }));
    setOpen({ store: next, photos, photoFiles });
    setStatus("open");
  }, []);

  const lock = useCallback(async () => {
    // The browser demo keeps its memory so "unlock" has something to return to.
    if (deviceBackend.kind === "encrypted_device") await storeRef.current?.close();
    await settle();
  }, [settle]);

  useEffect(() => {
    if (deviceBackend.kind !== "encrypted_device") return;
    let leftAt: number | null = null;
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        if (leftAt !== null && Date.now() - leftAt > (pickerOpen.current ? LOCK_AFTER_PICKER_MS : LOCK_AFTER_MS) && storeRef.current && !personaRef.current) void lock();
        leftAt = null;
      } else {
        leftAt ??= Date.now();
      }
    });
    return () => subscription.remove();
  }, [lock]);

  const bringBack = useCallback(async <T,>(fill: (target: { db: VaultDatabase; photos: PhotoFiles }) => Promise<T>): Promise<T> => {
    let result: { of: T } | null = null;
    const db = await deviceBackend.restore(async (target) => {
      result = { of: await fill({ db: target, photos: deviceBackend.photos }) };
    });
    await adopt(await VaultStore.open(db, deps));
    if (!result) throw new Error("Nothing was brought back");
    return (result as { of: T }).of;
  }, [adopt]);

  const value = useMemo<VaultState>(
    () => ({
      status,
      blocked,
      persona,
      profile,
      preferences,
      version,
      age: profile.birthDate ? ageOn(profile.birthDate, civilDateOf(new Date())) : null,
      storageKind: persona ? "demo_memory" : deviceBackend.kind,
      async create(nextProfile, nextPreferences) {
        const next = await VaultStore.open(await deviceBackend.create(), deps);
        await next.setSetting("profile", nextProfile);
        await next.setSetting("preferences", nextPreferences);
        // Styles were just offered during setup; Today waits for the next birthday that changes the suggestion.
        await next.setSetting("chapter_offer_answered", suggestedChapter(nextProfile.birthDate ? ageOn(nextProfile.birthDate, civilDateOf(new Date())) : null));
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
        await storeRef.current?.close();
        await deviceBackend.destroy();
        await settle();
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
    [status, blocked, persona, profile, preferences, version, adopt, bringBack, lock, settle],
  );
  const storeValue = useMemo(() => ({ open, changed }), [open, changed]);

  return (
    <Context.Provider value={value}>
      <StoreContext.Provider value={storeValue}>
        <ThemeProvider preferences={preferences}>{children}</ThemeProvider>
      </StoreContext.Provider>
    </Context.Provider>
  );
}

export function useVault(): VaultState {
  const value = useContext(Context);
  if (!value) throw new Error("useVault needs VaultProvider");
  return value;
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
