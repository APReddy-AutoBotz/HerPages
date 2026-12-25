import type { VaultDatabase } from "@herpages/vault-port";

export type VaultPresence = "none" | "present" | "key_missing";

/** Where private data lives on this platform. */
export interface VaultBackend {
  /** `demo_memory` keeps nothing after the tab closes and must be labelled as a demo. */
  kind: "encrypted_device" | "demo_memory";
  presence(): Promise<VaultPresence>;
  create(): Promise<VaultDatabase>;
  /** Resolves null when the person cancels or fails the device check. */
  unlock(prompt: string): Promise<VaultDatabase | null>;
  /** Deletes the database first, then its key. */
  destroy(): Promise<void>;
}

export { deviceBackend, openSampleDatabase } from "./backend.web";
