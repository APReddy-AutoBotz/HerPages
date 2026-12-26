import { PhotoVault, type PhotoFiles } from "@herpages/vault-archive";
import { VaultStore } from "@herpages/vault-core";
import { ExpoCryptoAeadProvider } from "@herpages/vault-native/crypto";
import type { VaultDatabase } from "@herpages/vault-port";
import * as Crypto from "expo-crypto";

export interface OpenVault {
  store: VaultStore;
  photos: PhotoVault;
  photoFiles: PhotoFiles;
}

export const deps = { newId: () => Crypto.randomUUID(), now: () => new Date(), aead: new ExpoCryptoAeadProvider() };

export async function openNotebook(source: VaultStore | VaultDatabase, photoFiles: PhotoFiles): Promise<OpenVault> {
  const store = source instanceof VaultStore ? source : await VaultStore.open(source, deps);
  const photos = new PhotoVault(store, photoFiles, deps.aead, deps.newId);
  // Leftovers are unreadable already, so failing to clear them must not keep anyone out.
  await photos.sweep().catch(() => 0);
  return { store, photos, photoFiles };
}
