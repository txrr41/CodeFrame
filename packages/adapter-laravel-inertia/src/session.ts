export interface SessionCookieCheck {
  ok: boolean;
  sameSite: string | null;
  secure: boolean;
}

// Matches `[indent][export ]KEY = value` and captures prefix (incl. `export `) and raw value.
function keyPattern(key: string): RegExp {
  return new RegExp(String.raw`^(\s*(?:export\s+)?)${key}\s*=\s*(.*?)\s*$`);
}

/** A quoted value up to its closing quote; otherwise the value without a ` # comment` (dotenv rules). */
function parseValue(raw: string): string {
  const quoted = raw.match(/^(["'])(.*?)\1/);
  if (quoted) return quoted[2];
  return raw.replace(/\s+#.*$/, '').trim();
}

function readKey(envText: string, key: string): string | null {
  const re = keyPattern(key);
  let value: string | null = null;
  for (const line of envText.split(/\r?\n/)) {
    const m = line.match(re);
    if (m) value = parseValue(m[2]);
  }
  return value;
}

const LOOPBACK_HOST = /^(localhost|.+\.localhost|127(\.\d{1,3}){3}|\[::1\])$/i;

/**
 * True when a page at `appUrl` is a secure context (https, or localhost / loopback over http).
 * `SESSION_SECURE_COOKIE=true` makes the browser drop the session cookie anywhere else, so the
 * session fix would break the login there.
 */
export function isSecureAppUrl(appUrl: string): boolean {
  let url: URL;
  try {
    url = new URL(appUrl);
  } catch {
    return false;
  }
  return url.protocol === 'https:' || (url.protocol === 'http:' && LOOPBACK_HOST.test(url.hostname));
}

export function checkSessionCookie(envText: string): SessionCookieCheck {
  const sameSite = readKey(envText, 'SESSION_SAME_SITE');
  const secure = readKey(envText, 'SESSION_SECURE_COOKIE')?.toLowerCase() === 'true';
  return { ok: sameSite?.toLowerCase() === 'none' && secure, sameSite, secure };
}

const FIX: Array<[string, string]> = [
  ['SESSION_SAME_SITE', 'none'],
  ['SESSION_SECURE_COOKIE', 'true'],
];

export function proposeSessionFix(envText: string): string {
  const eol = envText.includes('\r\n') ? '\r\n' : '\n';
  const lines = envText.split(/\r?\n/);
  if (lines[lines.length - 1] === '') lines.pop();
  for (const [key, value] of FIX) {
    const re = keyPattern(key);
    let found = false;
    for (let i = 0; i < lines.length; i++) {
      const m = lines[i].match(re);
      if (!m) continue;
      found = true;
      // Keep the `export ` prefix, drop indentation.
      lines[i] = `${m[1].includes('export') ? 'export ' : ''}${key}=${value}`;
    }
    if (!found) lines.push(`${key}=${value}`);
  }
  return lines.join(eol) + eol;
}
