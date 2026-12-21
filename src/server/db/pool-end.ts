/**
 * Ends a request's pool without letting it hold the request open (gap analysis 2026-12-21: requests ran to the platform's 300-second limit).
 * pg-pool's end() resolves only once every client has been released and closed. Drizzle's neon-serverless transaction never releases its
 * client when BEGIN itself fails (the release sits in a finally that starts after BEGIN), so one "begin ... Query read timeout" left a client
 * checked out and the request's `await pool.end()` waiting until the platform killed it; a Neon WebSocket that never answers its close can do
 * the same. The connections are abandoned after `ms` instead. A close failure still reaches `onError`.
 */
export async function endPoolBounded(pool: { end(): Promise<void> }, onError: (error: unknown) => void, ms = 2000): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([pool.end().catch(onError), new Promise<void>(resolve => { timer = setTimeout(resolve, ms); })]);
  if (timer) clearTimeout(timer);
}
