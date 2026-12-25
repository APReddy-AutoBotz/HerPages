import type { ServiceErrorCode } from "@herpages/service-db";

export type ApiErrorCode = ServiceErrorCode | "UNAUTHENTICATED" | "SECOND_STEP_REQUIRED" | "FEATURE_DISABLED";

const STATUS: Readonly<Record<ApiErrorCode, number>> = {
  UNAUTHENTICATED: 401,
  SECOND_STEP_REQUIRED: 403,
  FORBIDDEN: 403,
  ASSURANCE_REQUIRED: 403,
  CONSENT_REQUIRED: 403,
  FEATURE_DISABLED: 403,
  VALIDATION_ERROR: 400,
  CONFLICT: 409,
  INTEGRITY_FAILURE: 422,
  RATE_LIMITED: 429,
  DEPENDENCY_UNAVAILABLE: 503,
};

const MESSAGE: Readonly<Record<ApiErrorCode, string>> = {
  UNAUTHENTICATED: "Sign in to continue.",
  SECOND_STEP_REQUIRED: "Confirm with your authenticator app to continue.",
  // The same words whether it does not exist or belongs to someone else.
  FORBIDDEN: "This is not available to you.",
  ASSURANCE_REQUIRED: "This needs a completed age or relationship check.",
  CONSENT_REQUIRED: "This needs a consent that has not been given or was withdrawn.",
  FEATURE_DISABLED: "This is not switched on.",
  VALIDATION_ERROR: "Some of the details are missing or not valid.",
  CONFLICT: "This changed in the meantime. Load it again and retry.",
  INTEGRITY_FAILURE: "The uploaded data does not match its description.",
  RATE_LIMITED: "Too many requests. Try again shortly.",
  DEPENDENCY_UNAVAILABLE: "The service is temporarily unavailable.",
};

export class ApiError extends Error {
  readonly code: ApiErrorCode;
  readonly status: number;
  readonly fields: string[] | undefined;
  readonly retryAfterSeconds: number | undefined;

  constructor(
    code: ApiErrorCode,
    options: { message?: string; fields?: string[]; retryAfterSeconds?: number } = {},
  ) {
    super(options.message ?? MESSAGE[code]);
    this.name = "ApiError";
    this.code = code;
    this.status = STATUS[code];
    this.fields = options.fields;
    this.retryAfterSeconds = options.retryAfterSeconds;
  }
}
