import type { Media, VaultStore } from "@herpages/vault-core";
import { bytesToHex, encodeAad, FORMAT_VERSION, hexToBytes, KEY_LENGTH, NONCE_LENGTH, type AeadProvider } from "@herpages/vault-native/crypto";

const TAG_LENGTH = 16;
const PURPOSE = "vault_photo_v1";

/** Where encrypted photo files live. Implementations only ever see ciphertext. */
export interface PhotoFiles {
  write(name: string, bytes: Uint8Array): Promise<void>;
  read(name: string): Promise<Uint8Array>;
  remove(name: string): Promise<void>;
  list(): Promise<string[]>;
}

/** File layout: 12-byte nonce, 16-byte tag, ciphertext. Each photo has its own random key. */
export class PhotoVault {
  constructor(
    private readonly store: VaultStore,
    private readonly files: PhotoFiles,
    private readonly aead: AeadProvider,
    private readonly newId: () => string,
  ) {}

  private aad(mediaId: string): Uint8Array {
    return encodeAad({ vaultId: this.store.personalCollectionId, objectId: mediaId, keyEpoch: 1, formatVersion: FORMAT_VERSION, purpose: PURPOSE });
  }

  async add(pageId: string, bytes: Uint8Array, mimeType: string, altText: string): Promise<Media> {
    const id = this.newId();
    const dataKey = await this.writeFile(id, bytes);
    const fileName = photoFileName(id);
    try {
      return await this.store.addMedia({ id, pageId, fileName, dataKey, mimeType, byteLength: bytes.length, altText });
    } catch (error) {
      await this.files.remove(fileName).catch(() => undefined);
      throw error;
    }
  }

  async read(media: Media): Promise<Uint8Array> {
    const file = await this.files.read(media.fileName);
    const nonce = file.slice(0, NONCE_LENGTH);
    const tag = file.slice(NONCE_LENGTH, NONCE_LENGTH + TAG_LENGTH);
    return this.aead.decrypt(hexToBytes(media.dataKey), file.slice(NONCE_LENGTH + TAG_LENGTH), nonce, this.aad(media.id), tag);
  }

  async remove(media: Media): Promise<void> {
    await this.store.deleteMedia(media.id);
    await this.files.remove(media.fileName);
  }

  /** Deletes a Page together with its photo files. */
  async removePage(pageId: string): Promise<void> {
    const media = await this.store.listMedia(pageId);
    await this.store.deletePage(pageId);
    for (const item of media) await this.files.remove(item.fileName);
  }

  /** Clears encrypted leftovers from an interrupted add or delete. */
  async sweep(): Promise<number> {
    const known = new Set((await this.store.listMedia(null)).map((media) => media.fileName));
    const orphans = (await this.files.list()).filter((name) => !known.has(name));
    for (const name of orphans) await this.files.remove(name);
    return orphans.length;
  }

  /** Writes one encrypted file and returns its key as hex. */
  async writeFile(id: string, bytes: Uint8Array): Promise<string> {
    const key = await this.aead.randomBytes(KEY_LENGTH);
    try {
      const sealed = await this.aead.encrypt(key, bytes, this.aad(id));
      const file = new Uint8Array(NONCE_LENGTH + TAG_LENGTH + sealed.ciphertext.length);
      file.set(sealed.nonce, 0);
      file.set(sealed.tag, NONCE_LENGTH);
      file.set(sealed.ciphertext, NONCE_LENGTH + TAG_LENGTH);
      await this.files.write(photoFileName(id), file);
      return bytesToHex(key);
    } finally {
      key.fill(0);
    }
  }
}

export const photoFileName = (id: string) => `${id}.photo`;
