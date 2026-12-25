/** Asks the server to check these companies. Returns what went wrong, or null. This spends AI credit. */
export async function startCheck(symbols: string[]): Promise<string | null> {
  try {
    const response = await fetch("/api/portfolio/check", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ symbols }) });
    if (response.ok) return null;
    return (await response.json().catch(() => null))?.error ?? "Could not start the health check.";
  } catch {
    return "Could not reach the server.";
  }
}
