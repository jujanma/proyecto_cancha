const PARTICIPANT_KEY = "pc_participant_token";
const ADMIN_KEY = "pc_admin_tokens";
const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

function randomToken(): string {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID() + "-" + crypto.randomUUID();
  }
  // Fallback
  return (
    Math.random().toString(36).slice(2) +
    Math.random().toString(36).slice(2) +
    Date.now().toString(36)
  );
}

function getCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const prefix = `${name}=`;
  const parts = document.cookie ? document.cookie.split("; ") : [];
  for (const part of parts) {
    if (part.startsWith(prefix)) {
      const value = part.slice(prefix.length);
      try {
        return decodeURIComponent(value);
      } catch {
        return value;
      }
    }
  }
  return null;
}

function setCookie(name: string, value: string, maxAgeSeconds = ONE_YEAR_SECONDS): void {
  if (typeof document === "undefined") return;
  const secure = typeof window !== "undefined" && window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${maxAgeSeconds}; SameSite=Lax${secure}`;
}

function readAdminTokens(): Record<string, string> {
  const raw = getCookie(ADMIN_KEY);
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, string>;
    }
  } catch {
    // cookie corrupta o formato viejo; se ignora
  }
  return {};
}

function writeAdminTokens(tokens: Record<string, string>): void {
  setCookie(ADMIN_KEY, JSON.stringify(tokens));
}

export function getOrCreateParticipantToken(): string {
  if (typeof window === "undefined") return "";

  // Preferir cookie. Migrar desde localStorage si existía (para no perder identidad).
  let token = getCookie(PARTICIPANT_KEY);
  if (!token) {
    token = localStorage.getItem(PARTICIPANT_KEY);
    if (token) {
      setCookie(PARTICIPANT_KEY, token);
    }
  }
  if (!token) {
    token = randomToken();
    setCookie(PARTICIPANT_KEY, token);
  }
  // Mantener copia en localStorage como respaldo.
  try {
    localStorage.setItem(PARTICIPANT_KEY, token);
  } catch {
    // ignorar
  }
  return token;
}

export function getAdminToken(matchCode: string): string | null {
  if (typeof window === "undefined") return null;
  const code = matchCode.toLowerCase();

  const tokens = readAdminTokens();
  if (tokens[code]) return tokens[code];

  // Migración desde localStorage (formato anterior)
  const legacy = localStorage.getItem(`pc_admin_${code}`);
  if (legacy) {
    tokens[code] = legacy;
    writeAdminTokens(tokens);
    return legacy;
  }
  return null;
}

export function setAdminToken(matchCode: string, token: string): void {
  if (typeof window === "undefined") return;
  const code = matchCode.toLowerCase();
  const tokens = readAdminTokens();
  tokens[code] = token;
  writeAdminTokens(tokens);
  // Respaldo en localStorage
  try {
    localStorage.setItem(`pc_admin_${code}`, token);
  } catch {
    // ignorar
  }
}

export async function sha256Hex(value: string): Promise<string> {
  const data = new TextEncoder().encode(value);
  const hash = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(hash))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

