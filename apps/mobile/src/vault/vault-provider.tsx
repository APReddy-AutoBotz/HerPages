import { ageOn, civilDateOf, type CivilDate } from "@herpages/domain";
import { UnsupportedSchemaError, VaultStore } from "@herpages/vault-core";
import * as Crypto from "expo-crypto";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AppState } from "react-native";
import { copy } from "@/copy";
import { DEFAULT_PREFERENCES, ThemeProvider, type Preferences } from "@/theme/theme";
import { fillWithSampleData, suggestedChapter, type Persona } from "@/features/personas";
import { deviceBackend, openSampleDatabase } from "./backend";

/** Being away longer than this locks the vault again. */
const LOCK_AFTER_MS = 60_000;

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
}

const Context = createContext<VaultState | null>(null);
const StoreContext = createContext<{ store: VaultStore | null; changed: () => void }>({ store: null, changed: () => undefined });

const deps = { newId: () => Crypto.randomUUID(), now: () => new Date() };
const NO_PROFILE: Profile = { name: "", birthDate: null };

export function VaultProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<VaultStatus>("loading");
  const [blocked, setBlocked] = useState<BlockedReason | null>(null);
  const [store, setStore] = useState<VaultStore | null>(null);
  const [persona, setPersona] = useState<Persona | null>(null);
  const [profile, setProfileState] = useState<Profile>(NO_PROFILE);
  const [preferences, setPreferencesState] = useState<Preferences>(DEFAULT_PREFERENCES);
  const [version, setVersion] = useState(0);
  const changed = useCallback(() => setVersion((v) => v + 1), []);
  const storeRef = useRef<VaultStore | null>(null);
  const personaRef = useRef<Persona | null>(null);
  storeRef.current = store;
  personaRef.current = persona;

  const settle = useCallback(async () => {
    setStore(null);
    setPersona(null);
    setProfileState(NO_PROFILE);
    setPreferencesState(DEFAULT_PREFERENCES);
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

  const adopt = useCallback(async (next: VaultStore) => {
    setProfileState((await next.getSetting<Profile>("profile")) ?? NO_PROFILE);
    setPreferencesState({ ...DEFAULT_PREFERENCES, ...(await next.getSetting<Preferences>("preferences")) });
    setStore(next);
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
        if (leftAt !== null && Date.now() - leftAt > LOCK_AFTER_MS && storeRef.current && !personaRef.current) void lock();
        leftAt = null;
      } else {
        leftAt ??= Date.now();
      }
    });
    return () => subscription.remove();
  }, [lock]);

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
        const sample = await VaultStore.open(await openSampleDatabase(), deps);
        await fillWithSampleData(sample, next, civilDateOf(new Date()));
        await adopt(sample);
        setPersona(next);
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
    [status, blocked, persona, profile, preferences, version, adopt, lock, settle],
  );
  const storeValue = useMemo(() => ({ store, changed }), [store, changed]);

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
  const { store, changed } = useContext(StoreContext);
  const run = useCallback(
    async <T,>(work: (store: VaultStore) => Promise<T>): Promise<T> => {
      if (!store) throw new Error("The vault is locked");
      const result = await work(store);
      changed();
      return result;
    },
    [store, changed],
  );
  return { store, run };
}

/** Loads private data and reloads it after writes. `undefined` means still loading. */
export function useVaultData<T>(load: (store: VaultStore) => Promise<T>, key: string): T | undefined {
  const { store } = useContext(StoreContext);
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
