/**
 * Whether this browser was last seen signed in (release 1.9 N20). The reader never asks for a session on its own, so its
 * Save offers "Sign in to save" from the start unless this hint says a session may be here. It is only a hint for which
 * control to show first: it grants nothing, names no one, and any server answer replaces it.
 */
export const SIGNED_IN_HINT = "crc-torah:signed-in/v1";
/** Same-tab hint changes do not fire the browser's `storage` event, so consumers also subscribe here. */
export const IDENTITY_HINT_CHANGE = "crc-torah:identity-hint-change";
export function subscribeToIdentityHint(notify: () => void): () => void {
  const changed = () => notify();
  window.addEventListener("storage", changed);
  window.addEventListener(IDENTITY_HINT_CHANGE, changed);
  return () => { window.removeEventListener("storage", changed); window.removeEventListener(IDENTITY_HINT_CHANGE, changed); };
}
function announceIdentityHintChange(): void { try { window.dispatchEvent(new Event(IDENTITY_HINT_CHANGE)); } catch { /* Server rendering and unusual browser sandboxes have no event target. */ } }

export function signedInHint(): boolean {
  try { return window.localStorage.getItem(SIGNED_IN_HINT) === "1"; } catch { return false; }
}
export function rememberSignedIn(on: boolean): void {
  try { if (on) window.localStorage.setItem(SIGNED_IN_HINT, "1"); else window.localStorage.removeItem(SIGNED_IN_HINT); } catch { /* Storage blocked: Save asks when pressed. */ }
  if (!on) { rememberAdmin(false); rememberTutor(false); }
  announceIdentityHintChange();
  try { window.sessionStorage.removeItem(SIGN_IN_PENDING); } catch { /* Nothing pending here. */ }
}

/**
 * Whether this browser was last seen signed in as an admin, so the site bar on the public pages (which never ask for a session)
 * can show the Admin link. Like the hint above it grants nothing: the workspace asks the server, and signing out clears it.
 */
export const ADMIN_HINT = "crc-torah:admin/v1";
export function adminHint(): boolean {
  try { return window.localStorage.getItem(ADMIN_HINT) === "1"; } catch { return false; }
}
export function rememberAdmin(on: boolean): void {
  try { if (on) window.localStorage.setItem(ADMIN_HINT, "1"); else window.localStorage.removeItem(ADMIN_HINT); } catch { /* Storage blocked: the workspace tabs are still on My Readings. */ }
  announceIdentityHintChange();
}

/**
 * Whether this browser was last seen signed in as a tutor, so the site bar on the public pages can show Program (the tutor's students).
 * A hint only, like the two above: it is written only as "1" for a tutor and removed otherwise, and the workspace asks the server.
 */
export const TUTOR_HINT = "crc-torah:tutor/v1";
export function tutorHint(): boolean {
  try { return window.localStorage.getItem(TUTOR_HINT) === "1"; } catch { return false; }
}
export function rememberTutor(on: boolean): void {
  try { if (on) window.localStorage.setItem(TUTOR_HINT, "1"); else window.localStorage.removeItem(TUTOR_HINT); } catch { /* Storage blocked: Program shows once the workspace has asked. */ }
  announceIdentityHintChange();
}

/**
 * This tab just left for Google to sign in. Google's way back may land straight on a reading that never asks for a
 * session, so the reader asks once (SaveReading) and the answer sets or clears the hint above. Tab-scoped, short-lived.
 */
export const SIGN_IN_PENDING = "crc-torah:sign-in-pending/v1";
const PENDING_MS = 15 * 60_000;
export function markSignInPending(): void {
  try { window.sessionStorage.setItem(SIGN_IN_PENDING, String(Date.now())); } catch { /* The reader asks when Save is pressed. */ }
}
export function signInPending(): boolean {
  try { const at = Number(window.sessionStorage.getItem(SIGN_IN_PENDING)), age = Date.now() - at; return Number.isSafeInteger(at) && at > 0 && age >= 0 && age < PENDING_MS; } catch { return false; }
}
