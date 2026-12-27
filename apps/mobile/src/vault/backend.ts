import type { PhotoFiles } from "@herpages/vault-archive";
import type { VaultDatabase } from "@herpages/vault-port";

export type VaultPresence = "none" | "present" | "key_missing";

/** Where private data lives on this platform. */
export interface VaultBackend {
  /** `demo_memory` keeps nothing after the tab closes and must be labelled as a demo. */
  kind: "encrypted_device" | "demo_memory";
  presence(): Promise<VaultPresence>;
  create(): Promise<VaultDatabase>;
  /**
   * True when nothing but a press stands between whoever holds this phone and these Pages: the phone has no screen
   * lock, so `unlock` has nobody to ask. The screens say so then, and never call the Pages locked. It decides the
   * words only: `unlock` asks the phone itself every time.
   */
  opensForAnyone(): Promise<boolean>;
  /** Resolves null when the person cancels or fails the device check, and when the phone could not ask. */
  unlock(prompt: string): Promise<VaultDatabase | null>;
  /** Opens without asking who is there. Only for a child's Pages, from the open notebook of the adult who keeps them. */
  open(): Promise<VaultDatabase>;
  /**
   * Fills a separate new vault and makes it the real one only if `fill` succeeds.
   * On failure nothing is kept. Refuses to run when a vault already exists.
   */
  restore(fill: (db: VaultDatabase) => Promise<void>): Promise<VaultDatabase>;
  /** Encrypted photo files. */
  photos: PhotoFiles;
  /** Deletes the photos and database first, then the key. */
  destroy(): Promise<void>;
}

export { childBackend, childrenHere, deviceBackend, MemoryPhotoFiles, openSampleDatabase } from "./backend.web";
