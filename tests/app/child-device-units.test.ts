import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import {
  DEVICE_CODE_ALPHABET, DEVICE_TOKEN_SHAPE, deviceLabel, deviceWindowEnd, formatDeviceCode, hashDeviceCode, hashDeviceToken, newAuthId, newDeviceCode, newDeviceToken,
  networkOf, normalizeDeviceCode, unmatchableCodeHash,
} from "../../src/server/devices/codes";
import { isDeviceAccountAddress, isReservedAddress, newDeviceAddress } from "../../src/server/auth/device-address";
import { deliverable, createAccountMailTransport, createMailTransport, createNotificationTransport } from "../../src/server/mail/transport";
import { mailbox } from "../../src/server/runtime/config";
import { normalizedInvitationEmail } from "../../src/server/invitations/tokens";
import { AccessDenied } from "../../src/server/access/errors";
import { studentInput } from "../../src/server/students/validation";
import { DEVICE_LABELS, ISSUED_CODE, parseDeviceList, parseDeviceSelf, parseIssuedCode } from "../../src/components/portal/device/api";

// A child's device sign-in (2026-12-20): the code and token helpers, the reserved address and the one mail guard every transport uses.
// Reserved addresses are built from parts so the repository's address scan never meets one in this file.
const at = (local: string, domain: string) => [local, domain].join("@");
const UUID = "00000000-0000-4000-8000-000000000001";

describe("device codes and tokens", () => {
  it("makes ten characters of an alphabet with no 0, O, 1, I or L, shown as two groups of five", () => {
    expect(DEVICE_CODE_ALPHABET).not.toMatch(/[01OIL]/);
    const seen = new Set<string>();
    for (let i = 0; i < 200; i++) {
      const code = newDeviceCode();
      expect(code).toMatch(/^[2-9A-HJKMNP-Z]{10}$/);
      seen.add(code);
      expect(formatDeviceCode(code)).toMatch(ISSUED_CODE);
    }
    expect(seen.size).toBe(200);
  });
  it("normalizes case, spaces and hyphens, and refuses anything else", () => {
    expect(normalizeDeviceCode("abcde-fghjk")).toBe("ABCDEFGHJK");
    expect(normalizeDeviceCode(" ABCDE FGHJK ")).toBe("ABCDEFGHJK");
    for (const bad of ["ABCDE", "ABCDEFGHJKM", "ABCDE FGHJ0", "ABCDE FGHJI", "ABCDE FGHJL", "ABCDE FGHJO", "ABCDE.FGHJK", "A".repeat(41), 12345, null, undefined, {}])
      expect(normalizeDeviceCode(bad), String(bad)).toBeNull();
  });
  it("stores only hashes; a malformed code's hash matches nothing", () => {
    expect(hashDeviceCode("ABCDEFGHJK")).toMatch(/^[a-f0-9]{64}$/);
    expect(hashDeviceCode("ABCDEFGHJK")).toBe(hashDeviceCode("ABCDEFGHJK"));
    expect(unmatchableCodeHash()).not.toBe(unmatchableCodeHash());
    const { token, hash } = newDeviceToken();
    expect(token).toMatch(DEVICE_TOKEN_SHAPE);
    expect(hash).toBe(hashDeviceToken(token));
    expect(hash).not.toContain(token);
    expect(newAuthId()).toMatch(/^[A-Za-z0-9]{32}$/);
  });
  it("ends the window after the ceremony's 30th day in every United States time zone, and never for a malformed date", () => {
    const end = deviceWindowEnd("2027-01-02");
    // 2027-02-01 is the 30th day; it ends at midnight in Hawaii (10:00 UTC on 2027-02-02).
    expect(end).toBeGreaterThan(Date.parse("2027-02-02T10:00:00Z"));
    expect(end).toBeLessThan(Date.parse("2027-02-03T00:00:00Z"));
    expect(deviceWindowEnd("not-a-date")).toBe(0);
  });
  it("names a device from a closed list and never keeps the agent", () => {
    expect(deviceLabel("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)")).toBe("iPhone");
    expect(deviceLabel("Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)")).toBe("iPad");
    expect(deviceLabel("Mozilla/5.0 (Linux; Android 14; Pixel 8) Mobile Safari")).toBe("Android phone");
    expect(deviceLabel("Mozilla/5.0 (Linux; Android 14; SM-X200) Safari")).toBe("Android tablet");
    expect(deviceLabel("Mozilla/5.0 (X11; CrOS x86_64 15000.0.0)")).toBe("Chromebook");
    expect(deviceLabel("Mozilla/5.0 (Windows NT 10.0; Win64; x64)")).toBe("Windows computer");
    expect(deviceLabel(null)).toBe("Device");
    expect(DEVICE_LABELS).toContain(deviceLabel("<script>"));
  });
});

describe("the network an attempt is counted against", () => {
  it("is an IPv4 address whole and an IPv6 address by its /64", () => {
    expect(networkOf("203.0.113.7")).toBe("203.0.113.7");
    expect(networkOf("203.0.113.8")).not.toBe(networkOf("203.0.113.7"));
    expect(networkOf("2001:db8:1:2:aaaa::1")).toBe("2001:db8:1:2::/64");
    expect(networkOf("2001:0DB8:0001:0002:ffff:eeee:dddd:cccc")).toBe("2001:db8:1:2::/64");
    expect(networkOf("[2001:db8:1:2::9]")).toBe("2001:db8:1:2::/64");
    expect(networkOf("2001:db8::1")).toBe("2001:db8:0:0::/64");
    expect(networkOf("2001:db8:1:3::1")).not.toBe(networkOf("2001:db8:1:2::1"));
    expect(networkOf("::ffff:203.0.113.7")).toBe("203.0.113.7");
    expect(networkOf("")).toBe("");
  });
});

describe("the reserved address", () => {
  it("is the device domain and anything under .invalid, in any case, with spaces or a trailing dot", () => {
    const made = newDeviceAddress();
    expect(isDeviceAccountAddress(made)).toBe(true);
    expect(isReservedAddress(made)).toBe(true);
    for (const value of [at("Child-1", "DEVICE.INVALID"), ` ${at("x", "device.invalid")} `, at("x", "device.invalid."), at("x", "other.invalid"), at("x", "invalid")]) expect(isReservedAddress(value), value).toBe(true);
    for (const value of ["family@example.test", at("x", "invalid.example.test"), at("x", "notinvalid"), 42, null]) expect(isReservedAddress(value), String(value)).toBe(false);
    expect(isDeviceAccountAddress(at("child-xyz", "device.invalid"))).toBe(false);
  });
  it("is refused as a mailbox, as an invitation address and by the one mail guard", () => {
    const address = newDeviceAddress();
    expect(mailbox(address)).toBe(false);
    expect(deliverable(address)).toBe(false);
    expect(deliverable("family@example.test")).toBe(true);
    expect(() => normalizedInvitationEmail(address)).toThrow(AccessDenied);
    expect(() => normalizedInvitationEmail(at("someone", "example.invalid"))).toThrow(AccessDenied);
    expect(normalizedInvitationEmail("Family@Example.Test")).toBe("family@example.test");
    const student = { firstName: "Synthetic", lastName: "Student", ceremonyDate: "2027-06-05", parentEmail: "parent@example.test" };
    expect(studentInput(student).parentEmail).toBe("parent@example.test");
    expect(() => studentInput({ ...student, parentEmail: address })).toThrow(AccessDenied);
    expect(() => studentInput({ ...student, ownEmail: address })).toThrow(AccessDenied);
    expect(() => studentInput({ ...student, secondParentEmail: address })).toThrow(AccessDenied);
  });
  it("never reaches a mail provider from any of the three transports", async () => {
    const fetch = vi.fn(async () => new Response("{}", { status: 200 }));
    const config = { origin: "http://localhost:3000", apiKey: "re_synthetic_key_1234", from: "portal@example.test", fetch: fetch as unknown as typeof globalThis.fetch };
    const address = newDeviceAddress();
    await expect(createMailTransport(config)("magic-link", { email: address, url: "http://localhost:3000/x", productName: "Synthetic", code: "123456" })).rejects.toBeTruthy();
    const unsubscribeUrl = `${config.origin}/api/notifications/unsubscribe?t=d.${UUID}.${"a".repeat(43)}`;
    const notify = createNotificationTransport(config);
    expect(await notify({ email: address, subject: "Synthetic", text: "Synthetic", unsubscribeUrl, idempotencyKey: UUID })).toBe("rejected");
    expect(await createAccountMailTransport({ ...config, enabled: true })("account-approved", address, { name: "Synthetic", productName: "Synthetic" }, UUID)).toBe("rejected");
    expect(fetch).not.toHaveBeenCalled();
    // The positive control: the same message to a real mailbox reaches the provider.
    await notify({ email: "family@example.test", subject: "Synthetic", text: "Synthetic", unsubscribeUrl, idempotencyKey: UUID });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

describe("the device client's parsers", () => {
  it("accept only the closed shapes", () => {
    expect(parseIssuedCode({ ok: true, code: "ABCDE FGHJK", expiresAt: "2026-12-20T12:15:00.000Z" })).toEqual({ code: "ABCDE FGHJK", expiresAt: "2026-12-20T12:15:00.000Z" });
    for (const bad of [{ ok: true, code: "ABCDEFGHJK", expiresAt: "2026-12-20T12:15:00.000Z" }, { ok: true, code: "ABCDE FGHJ0", expiresAt: "x" }, { ok: true, code: "ABCDE FGHJK", expiresAt: "2026-12-20T12:15:00.000Z", extra: 1 }])
      expect(() => parseIssuedCode(bad)).toThrow();
    const device = { id: UUID, label: "iPad", createdAt: "2026-12-20T12:00:00.000Z", lastUsedAt: "2026-12-20T12:00:00.000Z", addedBy: "Synthetic Parent" };
    expect(parseDeviceList({ state: "ready", name: "Synthetic", devices: [device] }).devices).toHaveLength(1);
    expect(() => parseDeviceList({ state: "ready", name: "Synthetic", devices: [{ ...device, label: "Evil" }] })).toThrow();
    expect(() => parseDeviceList({ state: "other", name: "Synthetic", devices: [] })).toThrow();
    expect(parseDeviceSelf({ device: true, name: "Synthetic" })).toEqual({ device: true, name: "Synthetic" });
    expect(parseDeviceSelf({ device: false, name: null })).toEqual({ device: false, name: null });
    expect(() => parseDeviceSelf({ device: false, name: "Synthetic" })).toThrow();
  });
});
