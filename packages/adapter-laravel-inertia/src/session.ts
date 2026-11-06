export interface SessionCookieCheck {
  ok: boolean;
  sameSite: string | null;
  secure: boolean;
}

function readKey(envText: string, key: string): string | null {
  let value: string | null = null;
  for (const line of envText.split(/\r?\n/)) {
    const m = line.match(new RegExp(`^\s*${key}\s*=\s*(.*?)\s*$`));
    if (m) value = m[1].replace(/^(["'])(.*)\1$/, '$2');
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
  const trailing = lines.length > 0 && lines[lines.length - 1] === '';
  if (trailing) lines.pop();
  for (const [key, value] of FIX) {
    const re = new RegExp(`^\s*${key}\s*=`);
    let found = false;
    for (let i = 0; i < lines.length; i++) {
      if (re.test(lines[i])) {
        if (!found) lines[i] = `${key}=${value}`;
        found = true;
      }
    }
    if (!found) lines.push(`${key}=${value}`);
  }
  return lines.join(eol) + eol;
}
