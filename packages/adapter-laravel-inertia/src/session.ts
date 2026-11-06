export interface SessionCookieCheck {
  ok: boolean;
  sameSite: string | null;
  secure: boolean;
}

// Matches `[indent][export ]KEY = value` and captures prefix (incl. `export `) and raw value.
function keyPattern(key: string): RegExp {
  return new RegExp(String.raw`^(\s*(?:export\s+)?)${key}\s*=\s*(.*?)\s*$`);
}

function unquote(value: string): string {
  return value.replace(/^(["'])(.*)\1$/, '$2');
}

function readKey(envText: string, key: string): string | null {
  const re = keyPattern(key);
  let value: string | null = null;
  for (const line of envText.split(/\r?\n/)) {
    const m = line.match(re);
    if (m) value = unquote(m[2]);
  }
  return value;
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
