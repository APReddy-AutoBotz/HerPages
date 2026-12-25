import type { ServiceDatabase } from "@herpages/service-db";

/** Removes a sign-in at the sign-in provider. Asking twice has to be harmless. */
export interface SignInDirectory {
  remove(authUserId: string): Promise<void>;
}

/** Hands a notification to a push service. Resolving means "accepted", never "delivered". */
export interface PushTransport {
  send(token: string, message: { title: string; body: string }): Promise<void>;
}

export interface WorkerServices {
  db: ServiceDatabase;
  signIns: SignInDirectory;
  /** Without one, notifications stay queued until they lapse. Nothing pretends to send. */
  push: { transport: PushTransport; openToken: (sealed: Buffer) => string } | null;
  log: (line: { event: string; [detail: string]: string | number }) => void;
}

/** The only words that can appear on a locked screen. */
export const NOTIFICATION = { title: "HerPages", body: "There is an update for you. Open the app to see it." } as const;

interface ClaimedEvent {
  event_id: string;
  event_type: string;
  resource_ref: string;
  attempts: number;
  lease_token: string;
}

class HandlerError extends Error {
  readonly code: string;
  constructor(code: string) {
    super(code);
    this.code = code;
  }
}

export class Worker {
  readonly #services: WorkerServices;

  constructor(services: WorkerServices) {
    this.#services = services;
  }

  /** One pass. Returns how much was done, so the caller knows whether to rest. */
  async runOnce(): Promise<number> {
    const { db } = this.#services;
    await db.asWorker((q) => q.rows("select hp.run_due_work()"));
    const events = await db.asWorker((q) =>
      q.rows<ClaimedEvent>("select * from hp.claim_events(20, 120)"));
    for (const event of events) await this.#handle(event);
    const sent = await this.#sendNotifications();
    return events.length + sent;
  }

  async #handle(event: ClaimedEvent): Promise<void> {
    const { db, log } = this.#services;
    const id = event.resource_ref.slice(event.resource_ref.indexOf(":") + 1);
    try {
      switch (event.event_type) {
        case "deletion.requested":
          await this.#delete(id);
          break;
        case "consent.withdrawn":
          // Dependent records closed with the withdrawal itself; this stops queued messages.
          await db.asWorker((q) => q.rows("select hp.cancel_notifications_for($1)", [id]));
          break;
        default:
          // The state change already took effect. The event is there for later features.
          break;
      }
      await db.asWorker((q) => q.rows("select hp.finish_event($1, $2)", [event.event_id, event.lease_token]));
    } catch (error) {
      const code = error instanceof HandlerError ? error.code : "UNEXPECTED";
      const [row] = await db.asWorker((q) =>
        q.rows<{ state: string | null }>("select hp.fail_event($1, $2, $3) as state", [event.event_id, event.lease_token, code]));
      log({ event: "job_failed", type: event.event_type, code, attempt: event.attempts, state: row?.state ?? "lost_lease" });
    }
  }

  async #delete(requestId: string): Promise<void> {
    const { db, signIns } = this.#services;
    // The sign-in goes first. If that fails the job is retried and the account stays closed.
    const [found] = await db.asWorker((q) =>
      q.rows<{ auth_user: string | null }>("select hp.deletion_sign_in($1) as auth_user", [requestId]));
    if (found?.auth_user) {
      try {
        await signIns.remove(found.auth_user);
      } catch {
        throw new HandlerError("SIGN_IN_PROVIDER");
      }
    }
    const [result] = await db.asWorker((q) =>
      q.rows<{ outcome: string }>("select hp.process_deletion($1) as outcome", [requestId]));
    // "held" is a finished state for this event: lifting the hold queues a new one.
    if (result?.outcome === "failed") throw new HandlerError("UNSUPPORTED_SCOPE");
  }

  async #sendNotifications(): Promise<number> {
    const { db, push, log } = this.#services;
    if (!push) return 0;
    let sent = 0;
    for (; sent < 100; sent++) {
      const [next] = await db.asWorker((q) =>
        q.rows<{ id: string; encrypted_token: Buffer }>("select id, encrypted_token from hp.next_notification()"));
      if (!next) break;
      try {
        await push.transport.send(push.openToken(next.encrypted_token), NOTIFICATION);
        await db.asWorker((q) => q.rows("select hp.notification_accepted($1)", [next.id]));
      } catch {
        log({ event: "push_failed" });
      }
    }
    return sent;
  }

  async health() {
    const [row] = await this.#services.db.asWorker((q) =>
      q.rows<{ health: { waiting: number; dead: number; oldest_waiting_seconds: number } }>("select hp.queue_health() as health"));
    return row!.health;
  }
}
