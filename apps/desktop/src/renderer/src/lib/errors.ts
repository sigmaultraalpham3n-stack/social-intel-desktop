/** Turns an IPC error into the plain message the main process wrote (drops Electron's "Error invoking remote method" prefix). */
export function clean(e: Error): string {
  const m = e.message.replace(/^Error invoking remote method '[^']+': /, "").replace(/^Error: /, "").replace(/^Request failed: [a-z:-]+/, "").trim();
  return m || "Something went wrong. Try again.";
}
