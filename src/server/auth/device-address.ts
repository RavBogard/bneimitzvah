import { randomBytes } from "node:crypto";

/**
 * A child who signs in by device code has an account with a reserved address that cannot receive mail (RFC 2606: `.invalid` never
 * resolves). The address exists only because Better Auth's user needs a unique one. It is refused everywhere an address is accepted
 * or mailed: email sign-in and codes, Google, invitations, account requests and every mail transport (Daniel 2026-12-20).
 */
export const DEVICE_ADDRESS_DOMAIN = "device.invalid";

/** A new child account's address: `child-<32 hex>@device.invalid`. */
export function newDeviceAddress(): string {
  return `child-${randomBytes(16).toString("hex")}@${DEVICE_ADDRESS_DOMAIN}`;
}

/**
 * True for any address on a reserved `.invalid` domain (the device domain and anything else under `.invalid`), in any case, with or
 * without surrounding spaces or a trailing dot. Callers refuse such an address; a non-string is not an address and answers false.
 */
export function isReservedAddress(value: unknown): boolean {
  if (typeof value !== "string") return false;
  const at = value.lastIndexOf("@");
  if (at < 0) return false;
  const domain = value.slice(at + 1).trim().toLowerCase().replace(/\.+$/, "");
  return domain === "invalid" || domain.endsWith(".invalid");
}

/** True only for a child device account's own address, as this module makes them. */
export function isDeviceAccountAddress(value: unknown): boolean {
  return typeof value === "string" && /^child-[a-f0-9]{32}@device\.invalid$/.test(value);
}
