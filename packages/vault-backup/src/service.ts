/** How this package reaches the service. The app supplies sign-in, signatures and fetch. */
export interface ServiceCall {
  method: "GET" | "POST";
  path: string;
  body?: object;
  /** False for the few calls that only need the account. */
  signed?: boolean;
  /** Repeating a call with the same key returns the first answer. */
  key?: string;
}

export interface BackupService {
  call<T>(request: ServiceCall): Promise<T>;
  /** Uploads or downloads ciphertext with a link that works for a few minutes. */
  put(url: string, bytes: Uint8Array): Promise<void>;
  get(url: string): Promise<Uint8Array>;
}

export class ServiceRefusal extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "ServiceRefusal";
  }
}
