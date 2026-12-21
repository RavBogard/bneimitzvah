import "server-only";

export class AccessDenied extends Error {
  constructor(readonly status: 401 | 403 | 404) {
    super(status === 401 ? "Authentication required" : status === 403 ? "Action not permitted" : "Not found");
    this.name = "AccessDenied";
  }
}

export class AccessUnavailable extends Error {
  readonly status = 503;
  constructor() { super("Access service unavailable"); this.name = "AccessUnavailable"; }
}

/** Over a request cap (data/request-limits.ts): answered 429 with a plain message; the client keeps its work and tries later. */
export class AccessLimited extends Error {
  readonly status = 429;
  constructor() { super("Too many requests"); this.name = "AccessLimited"; }
}
