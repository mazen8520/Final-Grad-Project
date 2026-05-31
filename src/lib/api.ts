const FALLBACK_API_URL = "http://localhost:8000";
const LOCAL_HOSTNAMES = new Set(["localhost", "127.0.0.1"]);

function resolveApiUrl(): string {
  // In the browser during local development, return an empty string so all
  // /scan and /health requests go to the Vite dev-server proxy (same origin).
  // The proxy forwards them to the real backend, eliminating CORS entirely.
  if (
    import.meta.env.DEV &&
    typeof window !== "undefined" &&
    LOCAL_HOSTNAMES.has(window.location.hostname)
  ) {
    return "";
  }
  // SSR path and production: use the explicit env var or fall back to localhost.
  return (import.meta.env.VITE_API_URL as string | undefined) || FALLBACK_API_URL;
}

export const API_URL = resolveApiUrl();

// Returns a human-readable backend URL for error messages even when API_URL is "".
function displayUrl(): string {
  return (import.meta.env.VITE_API_URL as string | undefined) || FALLBACK_API_URL;
}

export async function checkHealth(): Promise<{ ok: boolean; scanner_ready: boolean }> {
  try {
    const res = await fetch(`${API_URL}/health`, {
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return { ok: false, scanner_ready: false };
    return res.json() as Promise<{ ok: boolean; scanner_ready: boolean }>;
  } catch {
    return { ok: false, scanner_ready: false };
  }
}

export async function startScan(payload: {
  scan_id: string;
  user_id: string;
  url: string;
  depth?: string;
  access_token: string;
}) {
  let res: Response;
  try {
    res = await fetch(`${API_URL}/scan`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new Error(
      `Cannot reach the scanner service at ${displayUrl()}. Set VITE_API_URL to your scanner backend URL.`,
    );
  }
  if (!res.ok) {
    const t = await res.text().catch(() => "");
    const friendly =
      res.status === 401 || res.status === 403
        ? "You are not authorized to start this scan. Please sign in again."
        : res.status === 404
          ? "Scanner endpoint not found. Check VITE_API_URL."
          : res.status >= 500
            ? "Scanner service is temporarily unavailable. Please retry shortly."
            : t || res.statusText;
    throw new Error(friendly);
  }
  return res.json();
}
