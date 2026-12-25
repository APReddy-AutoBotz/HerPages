import type { ConsentPurpose } from "@herpages/contracts";
import { getRecovery } from "@herpages/vault-archive";
import type { VaultStore } from "@herpages/vault-core";
import type { AeadProvider } from "@herpages/vault-native/crypto";
import { connectVault } from "./backup.js";
import { httpService } from "./http-service.js";
import { createPhoneKeys, type PhoneKeys } from "./phone.js";
import { enrollPhone } from "./phones.js";
import { type BackupService, ServiceRefusal } from "./service.js";

export interface ServiceSettings {
  apiUrl: string;
  signInUrl: string;
  /** Public by design: it names the project and allows nothing by itself. */
  publishableKey: string;
}

/** Kept inside the encrypted vault, and in memory on a new phone until there is a vault. */
export interface AccountRecord {
  email: string;
  accountId: string;
  tokens: { access: string; refresh: string } | null;
  /** Stays after signing out, so the same phone is not registered twice. */
  phone: { keys: PhoneKeys; deviceId: string } | null;
}
export interface AccountKeeper {
  read(): Promise<AccountRecord | null>;
  write(record: AccountRecord | null): Promise<void>;
}

export interface Me {
  id: string;
  subject_id: string;
  assurance_status: string;
  assurance_reference: string | null;
}
export interface KnownPhone {
  device_id: string;
  state: "pending" | "active" | "revoked";
  enrolled_at: string | null;
}
/** Whether she may use something, the text she would agree to, and whether she already has. */
export interface Standing {
  me: Me;
  capabilities: string[];
  notice: { version: string; text_sha256: string } | null;
  consentId: string | null;
}
export interface AccountOverview {
  me: Me;
  capabilities: string[];
  backupNotice: { version: string; text_sha256: string } | null;
  backupConsentId: string | null;
  vaults: { vault_id: string; current_sequence: number; must_rotate: boolean }[];
  phones: KnownPhone[];
  thisPhone: string | null;
}

export type SignInProblemCode = "bad_code" | "too_many" | "offline";
export class SignInProblem extends Error {
  constructor(readonly code: SignInProblemCode) {
    super(code);
    this.name = "SignInProblem";
  }
}

export interface AccountOptions {
  settings: ServiceSettings;
  keeper: AccountKeeper;
  aead: AeadProvider;
  now: () => Date;
  wait: (milliseconds: number) => Promise<void>;
  fetch?: typeof globalThis.fetch;
}

interface Tokens { access_token: string; refresh_token: string }
const RENEW_BEFORE_MS = 60_000;

/** The phone's side of an account. It holds no password and never sees a vault key. */
export class Account {
  readonly #options: AccountOptions;
  readonly #fetch: typeof globalThis.fetch;
  #renewing: Promise<string> | null = null;

  constructor(options: AccountOptions) {
    this.#options = options;
    this.#fetch = options.fetch ?? ((input, init) => globalThis.fetch(input, init));
  }

  record = () => this.#options.keeper.read();

  // ------------------------------------------------------------ sign-in
  async askForCode(email: string): Promise<void> {
    await this.#provider("/otp", { email, create_user: true });
  }

  async signIn(email: string, code: string): Promise<void> {
    const tokens = await this.#provider<Tokens>("/verify", { type: "email", email, token: code });
    const before = await this.record();
    // Held here only: nothing is kept if the account cannot be opened.
    const service = this.#service({ access: async () => tokens.access_token, phone: null });
    await service.call({ method: "POST", path: "/v1/me", signed: false });
    const me = await service.call<Me>({ method: "GET", path: "/v1/me", signed: false });
    await this.#options.keeper.write({
      email, accountId: me.id, tokens: { access: tokens.access_token, refresh: tokens.refresh_token },
      phone: before?.accountId === me.id ? before.phone : null,
    });
  }

  /** Forgets the sign-in on this phone, whether or not the service can be reached. */
  async signOut({ everywhere = false } = {}): Promise<void> {
    const record = await this.record();
    if (!record?.tokens) return;
    try {
      // Everywhere only counts once the service agreed, so a failure has to be seen.
      if (everywhere) await (await this.service()).call({ method: "POST", path: "/v1/me/sign-out-everywhere", signed: false });
    } finally {
      if (!everywhere) await this.#endSession(record);
    }
    if (everywhere) await this.#endSession(record);
  }

  // ------------------------------------------------------------ account
  async overview(): Promise<AccountOverview> {
    const service = await this.service({ attempts: 2 });
    const get = <T>(path: string) => service.call<T>({ method: "GET", path, signed: false });
    const [{ me, capabilities, notice, consentId }, vaults, phones, record] = await Promise.all([
      this.standing("encrypted_backup"),
      get<{ items: AccountOverview["vaults"] }>("/v1/vaults"), get<{ items: KnownPhone[] }>("/v1/devices"), this.record(),
    ]);
    return {
      me, capabilities, backupNotice: notice, backupConsentId: consentId, vaults: vaults.items, phones: phones.items, thisPhone: record?.phone?.deviceId ?? null,
    };
  }

  async standing(purpose: ConsentPurpose): Promise<Standing> {
    const service = await this.service({ attempts: 2 });
    const get = <T>(path: string) => service.call<T>({ method: "GET", path, signed: false });
    const [me, { capabilities }, notices, consents] = await Promise.all([
      get<Me>("/v1/me"), get<{ capabilities: string[] }>("/v1/me/capabilities"),
      get<{ items: { purpose: string; version: string; text_sha256: string }[] }>("/v1/notices"),
      get<{ items: { receipt_id: string; purpose: string; state: string; subject_id: string }[] }>("/v1/consents"),
    ]);
    const notice = notices.items.find((item) => item.purpose === purpose);
    return {
      me, capabilities, notice: notice ? { version: notice.version, text_sha256: notice.text_sha256 } : null,
      consentId: consents.items.find((c) => c.purpose === purpose && c.state === "active" && c.subject_id === me.subject_id)?.receipt_id ?? null,
    };
  }

  /** She read the notice in `standing` and agreed. For an application it covers that one program. */
  async agree(purpose: ConsentPurpose, standing: Pick<Standing, "me" | "notice">, programId?: string): Promise<void> {
    if (!standing.notice) throw new ServiceRefusal("FEATURE_DISABLED", "There is no notice to agree to");
    await (await this.service()).call({ method: "POST", path: "/v1/consents", signed: false, body: {
      subject_id: standing.me.subject_id, purpose, notice_version: standing.notice.version,
      assurance_reference: standing.me.assurance_reference ?? "none", ...(programId ? { program_id: programId } : {}) } });
  }

  async withdraw(consentId: string): Promise<void> {
    await (await this.service()).call({ method: "POST", path: `/v1/consents/${consentId}/withdraw`, signed: false });
  }

  /** She read `notice` and agreed. Repeating every step is harmless, so an interruption can be continued. */
  async turnOnBackup(store: VaultStore, overview: AccountOverview): Promise<void> {
    const recovery = await getRecovery(store);
    if (!recovery) throw new Error("Recovery words come first");
    if (!overview.backupNotice) throw new ServiceRefusal("FEATURE_DISABLED", "There is no notice to agree to");
    await this.registerPhone();
    const service = await this.service();
    if (!overview.backupConsentId) await this.agree("encrypted_backup", { me: overview.me, notice: overview.backupNotice });
    if (!overview.vaults.some((vault) => vault.vault_id === recovery.vaultId)) await connectVault(store, service, overview.me.subject_id);
  }

  /** Registers this phone once and remembers it. A phone the account removed gets new keys. */
  async registerPhone(): Promise<string> {
    const record = await this.#signedIn();
    if (record.phone) {
      const { items } = await (await this.service()).call<{ items: KnownPhone[] }>({ method: "GET", path: "/v1/devices", signed: false });
      const known = items.find((phone) => phone.device_id === record.phone!.deviceId);
      if (known && known.state !== "revoked") return known.device_id;
    }
    const keys = await createPhoneKeys(this.#options.aead);
    const { device_id } = await enrollPhone(keys, this.#service({ access: () => this.#access(), phone: { keys, deviceId: null } }));
    await this.#options.keeper.write({ ...(await this.#signedIn()), phone: { keys, deviceId: device_id } });
    return device_id;
  }

  /** Losing a phone ends every sign-in, also the one here. */
  async removePhone(deviceId: string): Promise<void> {
    await (await this.service()).call({ method: "POST", path: `/v1/devices/${deviceId}/revoke`, signed: false });
    await this.#forgetTokens();
  }

  /** Withdraws the agreement and asks for the stored backups to be erased. */
  async turnOffBackup(overview: AccountOverview): Promise<void> {
    const service = await this.service();
    for (const vault of overview.vaults) {
      await service.call({ method: "POST", path: "/v1/privacy/deletions", signed: false, body: { scope: "vault_backup", resource_id: vault.vault_id } });
    }
    if (overview.backupConsentId) await this.withdraw(overview.backupConsentId);
  }

  async deleteAccount(): Promise<void> {
    const record = await this.#signedIn();
    await (await this.service()).call({ method: "POST", path: "/v1/privacy/deletions", signed: false, body: { scope: "account", resource_id: record.accountId } });
    await this.#options.keeper.write(null);
  }

  /** What the service holds about her, as text to save. Her Pages are not in it. */
  async exportAccount(): Promise<string> {
    return JSON.stringify(await (await this.service()).call({ method: "GET", path: "/v1/privacy/export", signed: false }), null, 2);
  }

  // ------------------------------------------------------------ requests
  async service({ attempts = 4 } = {}): Promise<BackupService> {
    const { phone } = await this.#signedIn();
    return this.#service({ access: () => this.#access(), phone, attempts });
  }

  #service({ access, phone, attempts = 4 }: { access: () => Promise<string>; phone: { keys: PhoneKeys; deviceId: string | null } | null; attempts?: number }): BackupService {
    const { settings, aead, now, wait } = this.#options;
    return httpService({
      baseUrl: settings.apiUrl, fetch: this.#fetch, accessToken: access, aead, now, wait, attempts,
      // Calls that need no phone are never signed, so these are not used for them.
      keys: phone?.keys ?? { receivingSecretHex: "", signingSeedHex: "" }, deviceId: () => phone?.deviceId ?? null,
    });
  }

  async #signedIn(): Promise<AccountRecord & { tokens: NonNullable<AccountRecord["tokens"]> }> {
    const record = await this.record();
    if (!record?.tokens) throw new ServiceRefusal("UNAUTHENTICATED", "Sign in to continue.");
    return { ...record, tokens: record.tokens };
  }

  async #access(): Promise<string> {
    const { tokens } = await this.#signedIn();
    if (expiry(tokens.access) - this.#options.now().getTime() > RENEW_BEFORE_MS) return tokens.access;
    // A renewal token works once. Two requests renewing at the same moment would sign her out.
    this.#renewing ??= this.#renew(tokens.refresh).finally(() => { this.#renewing = null; });
    return this.#renewing;
  }

  async #renew(refresh: string): Promise<string> {
    let tokens: Tokens;
    try {
      tokens = await this.#provider<Tokens>("/token?grant_type=refresh_token", { refresh_token: refresh });
    } catch (error) {
      if (error instanceof SignInProblem && error.code === "bad_code") {
        await this.#forgetTokens();
        throw new ServiceRefusal("UNAUTHENTICATED", "Sign in to continue.");
      }
      throw new ServiceRefusal("OFFLINE", "The sign-in service could not be reached");
    }
    const record = await this.record();
    if (record) await this.#options.keeper.write({ ...record, tokens: { access: tokens.access_token, refresh: tokens.refresh_token } });
    return tokens.access_token;
  }

  async #endSession(record: AccountRecord) {
    await this.#provider("/logout?scope=local", undefined, record.tokens?.access).catch(() => undefined);
    await this.#forgetTokens();
  }

  async #forgetTokens() {
    const record = await this.record();
    if (record) await this.#options.keeper.write({ ...record, tokens: null });
  }

  async #provider<T>(path: string, body?: object, access?: string): Promise<T> {
    const { settings } = this.#options;
    let response: Response;
    try {
      response = await this.#fetch(`${settings.signInUrl}${path}`, {
        method: "POST",
        headers: {
          apikey: settings.publishableKey, ...(access ? { authorization: `Bearer ${access}` } : {}),
          ...(body ? { "content-type": "application/json" } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
    } catch {
      throw new SignInProblem("offline");
    }
    if (response.status === 429) throw new SignInProblem("too_many");
    if (response.status >= 500) throw new SignInProblem("offline");
    if (!response.ok) throw new SignInProblem("bad_code");
    return (response.status === 204 ? undefined : await response.json().catch(() => undefined)) as T;
  }
}

/** Only decides when to renew. What a token allows is decided by the service. */
function expiry(token: string): number {
  try {
    const { exp } = JSON.parse(atob((token.split(".")[1] ?? "").replaceAll("-", "+").replaceAll("_", "/"))) as { exp?: number };
    return (exp ?? 0) * 1000;
  } catch {
    return 0;
  }
}
