import type { PhotoFiles } from "@herpages/vault-archive";

/** For the browser demo and sample people. Holds ciphertext, like the real one. */
export class MemoryPhotoFiles implements PhotoFiles {
  private readonly files = new Map<string, Uint8Array>();

  async write(name: string, bytes: Uint8Array): Promise<void> {
    this.files.set(name, bytes);
  }

  async read(name: string): Promise<Uint8Array> {
    const file = this.files.get(name);
    if (!file) throw new Error("Photo file is missing");
    return file;
  }

  async remove(name: string): Promise<void> {
    this.files.delete(name);
  }

  async list(): Promise<string[]> {
    return [...this.files.keys()];
  }

  clear(): void {
    this.files.clear();
  }
}
