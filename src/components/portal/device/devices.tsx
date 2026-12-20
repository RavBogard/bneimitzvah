"use client";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { Button, Sheet } from "../../ui";
import { statusOf, useWorkspace } from "../workspace/provider";
import { deviceApi, type DeviceList, type DeviceMode, type IssuedCode } from "./api";
import { qrMatrix, qrPath } from "./qr";
import styles from "./devices.module.css";

/** How often the open sheet re-reads the list, so the device the code was just typed on shows up. */
const SHEET_REFRESH_MS = 5_000;
const day = (iso: string) => new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }).format(new Date(iso));

/** The device link's QR, drawn dark on light whatever the theme, so any camera reads it. */
function CodeQr({ code }: { code: string }) {
  const { path, size } = useMemo(() => {
    const matrix = qrMatrix(`${window.location.origin}/device#${code.replace(/\s/g, "")}`);
    return { path: qrPath(matrix, 4), size: matrix.length + 8 };
  }, [code]);
  return <svg className={styles.qr} viewBox={`0 0 ${size} ${size}`} role="img" aria-label="QR code for the device link" data-testid="device-qr" shapeRendering="crispEdges">
    <rect width={size} height={size} fill="#fff" /><path d={path} fill="#000" />
  </svg>;
}

function DeviceRows({ list, mode, studentId, onRemoved, onFailed }: { list: DeviceList; mode: DeviceMode; studentId: string; onRemoved(): void; onFailed(status: number): void }) {
  if (!list.devices.length) return null;
  return <ul className={styles.list} data-testid="device-list">{list.devices.map(device =>
    <li key={device.id} className={styles.row} data-testid="device-row">
      <p>{device.label} · added <time dateTime={device.createdAt}>{day(device.createdAt)}</time>{device.addedBy && <> by <bdi dir="auto">{device.addedBy}</bdi></>} · last used <time dateTime={device.lastUsedAt}>{day(device.lastUsedAt)}</time></p>
      <Button variant="quiet" destructive aria-label={`Remove ${device.label}`} confirm={{ title: `Remove ${device.label}?`, description: <p><bdi dir="auto">{list.name}</bdi> will need a new code to sign in on it again.</p>,
        confirmLabel: "Remove", cancelLabel: "Keep", onConfirm: async () => {
          try { await deviceApi.remove(mode, studentId, device.id); }
          catch (error) { const status = statusOf(error); if (status !== 404) { onFailed(status); return; } }
          onRemoved();
        } }}>Remove</Button>
    </li>)}</ul>;
}

/**
 * Devices (2026-12-20): in a student's Setup part (admin, tutor) and on a parent's child page. "Set up a device for {name}" opens a sheet with a
 * one-time code, its QR and the device list. The code lives only in this sheet's state and is dropped when it closes.
 */
export function ChildDevices({ mode, studentId, name }: { mode: DeviceMode; studentId: string; name: string }) {
  const { serviceAuthorityFailed } = useWorkspace();
  const headingId = useId();
  const [list, setList] = useState<DeviceList | null>(null), [listFailed, setListFailed] = useState(false);
  const [open, setOpen] = useState(false), [issued, setIssued] = useState<IssuedCode | null>(null), [issue, setIssue] = useState<"idle" | "busy" | "limited" | "failed">("idle");
  const [expired, setExpired] = useState(false), [problem, setProblem] = useState("");
  const pending = useRef<AbortController | null>(null), round = useRef(0);

  const failed = useCallback((status: number) => {
    if ([401, 403, 404].includes(status)) serviceAuthorityFailed(status);
  }, [serviceAuthorityFailed]);
  const load = useCallback(async () => {
    pending.current?.abort();
    const request = new AbortController(); pending.current = request;
    try { const next = await deviceApi.list(mode, studentId, request.signal); if (!request.signal.aborted) { setList(next); setListFailed(false); } }
    catch (error) { if (request.signal.aborted) return; const status = statusOf(error); if ([401, 403, 404].includes(status)) failed(status); else setListFailed(true); }
  }, [mode, studentId, failed]);
  useEffect(() => { void load(); return () => pending.current?.abort(); }, [load]);
  useEffect(() => {
    if (!open) return;
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") void load(); }, SHEET_REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [open, load]);
  useEffect(() => {
    if (!issued) return;
    setExpired(false);
    const timer = window.setTimeout(() => setExpired(true), Math.max(0, Date.parse(issued.expiresAt) - Date.now()));
    return () => window.clearTimeout(timer);
  }, [issued]);

  async function makeCode() {
    const turn = ++round.current;
    setIssue("busy"); setIssued(null); setProblem("");
    try { const next = await deviceApi.issue(mode, studentId); if (turn === round.current) { setIssued(next); setIssue("idle"); } }
    catch (error) {
      if (turn !== round.current) return;
      const status = statusOf(error);
      if ([401, 403, 404].includes(status)) { setOpen(false); failed(status); return; }
      // 409: the student can no longer have a device (an account of their own, an adult record, the window ended); the list says which.
      if (status === 409) { setOpen(false); void load(); return; }
      setIssue(status === 429 ? "limited" : "failed");
    }
  }
  function openSheet() { setOpen(true); void makeCode(); }
  function closeSheet() { round.current++; setOpen(false); setIssued(null); setIssue("idle"); setExpired(false); void load(); }

  if (!list) return listFailed ? <section className={styles.devices} aria-labelledby={headingId} data-testid="child-devices"><h2 id={headingId}>Devices</h2>
    <div role="status"><p>Devices couldn’t be loaded.</p><Button onClick={() => void load()}>Try again</Button></div></section> : null;
  if (list.state === "adult" || list.state === "ended") return null;
  const removed = () => void load();
  const removeFailed = (status: number) => { if ([401, 403].includes(status)) failed(status); else setProblem("The device couldn’t be removed. Try again."); };
  return <section className={styles.devices} aria-labelledby={headingId} data-testid="child-devices">
    <h2 id={headingId}>Devices</h2>
    {list.state === "own-account" ? <p data-testid="device-own-account"><bdi dir="auto">{list.name}</bdi> already signs in with an account of <bdi dir="auto">{list.name}</bdi>’s own.</p>
      : <Button variant="secondary" onClick={openSheet} data-testid="device-set-up">Set up a device for {list.name}</Button>}
    {problem && !open && <p className="request-error" role="alert">{problem}</p>}
    <DeviceRows list={list} mode={mode} studentId={studentId} onRemoved={removed} onFailed={removeFailed} />
    <Sheet open={open} onClose={closeSheet} title={`Set up a device for ${list.name}`} closeLabel="Close">
      <div className={styles.sheet} data-testid="device-sheet">
        {issue === "busy" ? <p role="status">Making a code…</p>
          : issue === "limited" ? <p role="alert">Five codes were made in the last hour. Try again later.</p>
            : issue === "failed" ? <div role="status"><p>The code couldn’t be made.</p><Button onClick={() => void makeCode()}>Try again</Button></div>
              : issued && (expired ? <div role="status"><p>This code has expired.</p><Button variant="primary" onClick={() => void makeCode()}>Make a new code</Button></div>
                : <>
                  <p className={styles.code} data-testid="device-code" translate="no">{issued.code}</p>
                  <CodeQr code={issued.code} />
                  <p className={styles.note}>Works once, for 15 minutes</p>
                </>)}
        {problem && <p className="request-error" role="alert">{problem}</p>}
        <DeviceRows list={list} mode={mode} studentId={studentId} onRemoved={removed} onFailed={removeFailed} />
      </div>
    </Sheet>
  </section>;
}
