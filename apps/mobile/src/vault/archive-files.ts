/** Moves encrypted copies in and out of the app. Only ciphertext passes through here. */
export interface OutgoingCopy {
  write(line: string): Promise<void>;
  /** Hands the file over. Resolves false when the person backed out. */
  deliver(how: "save" | "share"): Promise<boolean>;
  discard(): void;
}

export interface IncomingCopy {
  name: string;
  /** May be called more than once; each call reads from the start. */
  chunks(): AsyncIterable<Uint8Array>;
}

export { pickCopy, startCopy, deliveryWays } from "./archive-files.web";
