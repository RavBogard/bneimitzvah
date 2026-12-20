import { PortalRequestError } from "../api";
import { call } from "../workspace/api";

/**
 * A child's device sign-in (2026-12-20), the client side for an admin, the child's tutor and the child's parent. Strict parsing: anything odd is a
 * plain failure. The code arrives once, from the issue answer, and lives only in the sheet's state until the sheet closes.
 */
export type DeviceMode = "admin" | "parent" | "tutor";
export type DeviceState = "ready" | "adult" | "own-account" | "ended";
export type ChildDevice = Readonly<{ id: string; label: string; createdAt: string; lastUsedAt: string; addedBy: string }>;
export type DeviceList = Readonly<{ state: DeviceState; name: string; devices: readonly ChildDevice[] }>;
export type IssuedCode = Readonly<{ code: string; expiresAt: string }>;

const bad = (): never => { throw new PortalRequestError(503); };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CONTROLS = /[\x00-\x1f\x7f-\x9f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/;
const STATES: readonly DeviceState[] = ["ready", "adult", "own-account", "ended"];
/** The device kinds the server names (migration 0070 holds the same closed list). */
export const DEVICE_LABELS = ["iPhone", "iPad", "Android phone", "Android tablet", "Mac", "Windows computer", "Chromebook", "Linux computer", "Device"] as const;
/** Two groups of five from the code alphabet (no 0, O, 1, I or L). */
export const ISSUED_CODE = /^[2-9A-HJKMNP-Z]{5} [2-9A-HJKMNP-Z]{5}$/;

function object(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value) || keys.some(key => !Object.hasOwn(value, key)) || Object.keys(value).some(key => !keys.includes(key))) return bad();
  return value as Record<string, unknown>;
}
const text = (value: unknown, max: number, empty = false) => typeof value === "string" && (empty || value.trim().length > 0) && Array.from(value).length <= max && !CONTROLS.test(value) ? value : bad();
const instant = (value: unknown) => typeof value === "string" && Number.isFinite(Date.parse(value)) ? value : bad();

export function parseDeviceList(value: unknown): DeviceList {
  const row = object(value, ["state", "name", "devices"]);
  if (!STATES.includes(row.state as DeviceState) || !Array.isArray(row.devices) || row.devices.length > 50) return bad();
  return { state: row.state as DeviceState, name: text(row.name, 100), devices: row.devices.map(raw => {
    const item = object(raw, ["id", "label", "createdAt", "lastUsedAt", "addedBy"]);
    if (typeof item.id !== "string" || !UUID.test(item.id) || !DEVICE_LABELS.includes(item.label as typeof DEVICE_LABELS[number])) return bad();
    return { id: item.id, label: item.label as string, createdAt: instant(item.createdAt), lastUsedAt: instant(item.lastUsedAt), addedBy: text(item.addedBy, 120, true) };
  }) };
}
export function parseIssuedCode(value: unknown): IssuedCode {
  const row = object(value, ["ok", "code", "expiresAt"]);
  if (row.ok !== true || typeof row.code !== "string" || !ISSUED_CODE.test(row.code)) return bad();
  return { code: row.code, expiresAt: instant(row.expiresAt) };
}
export function parseDeviceSelf(value: unknown): Readonly<{ device: boolean; name: string | null }> {
  const row = object(value, ["device", "name"]);
  if (typeof row.device !== "boolean" || (row.name !== null && (!row.device || typeof row.name !== "string"))) return bad();
  return { device: row.device, name: row.name === null ? null : text(row.name, 100) };
}

export const deviceApi = {
  async list(mode: DeviceMode, studentId: string, signal?: AbortSignal) {
    return parseDeviceList(await call(`/api/child-devices?mode=${mode}&studentId=${encodeURIComponent(studentId)}`, undefined, undefined, signal));
  },
  async issue(mode: DeviceMode, studentId: string) { return parseIssuedCode(await call("/api/child-devices/issue", { mode, studentId })); },
  async remove(mode: DeviceMode, studentId: string, deviceId: string) {
    if (object(await call("/api/child-devices/remove", { mode, studentId, deviceId }), ["ok"]).ok !== true) bad();
  },
};
