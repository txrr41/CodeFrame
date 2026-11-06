import { describe, expect, it } from 'vitest';
import { checkSessionCookie, proposeSessionFix } from '../src/index.js';

describe('session', () => {
  it('checks the cookie settings', () => {
    expect(checkSessionCookie('SESSION_SAME_SITE=lax\n').ok).toBe(false);
    expect(checkSessionCookie('SESSION_SAME_SITE=None\nSESSION_SECURE_COOKIE=true\n')).toEqual({
      ok: true,
      sameSite: 'None',
      secure: true,
    });
  });
  it('proposes a CRLF-preserving idempotent fix', () => {
    const env = 'APP_NAME=Passe\r\n# sessão\r\nSESSION_SAME_SITE=lax\r\n';
    const fixed = proposeSessionFix(env);
    expect(fixed).toBe('APP_NAME=Passe\r\n# sessão\r\nSESSION_SAME_SITE=none\r\nSESSION_SECURE_COOKIE=true\r\n');
    expect(checkSessionCookie(fixed).ok).toBe(true);
    expect(proposeSessionFix(fixed)).toBe(fixed);
  });
  it('appends to LF files without trailing newline', () => {
    expect(proposeSessionFix('A=1')).toBe('A=1\nSESSION_SAME_SITE=none\nSESSION_SECURE_COOKIE=true\n');
  });
});

describe('session edge cases', () => {
  it('reads spaced, indented, exported, quoted and cased values', () => {
    expect(checkSessionCookie('  SESSION_SAME_SITE = none \n SESSION_SECURE_COOKIE = true  \n').ok).toBe(true);
    expect(checkSessionCookie('export SESSION_SAME_SITE=none\nexport SESSION_SECURE_COOKIE=true\n').ok).toBe(true);
    expect(checkSessionCookie('SESSION_SAME_SITE="NONE"\nSESSION_SECURE_COOKIE=TRUE\n').ok).toBe(true);
    expect(checkSessionCookie('SESSION_SAME_SITE="lax"\n').sameSite).toBe('lax');
    expect(checkSessionCookie('SESSION_SAME_SITE=Strict\n').sameSite).toBe('Strict');
  });
  it('rewrites spaced, indented and exported lines without duplicating', () => {
    const env = 'A=1\n  SESSION_SAME_SITE = lax\nexport SESSION_SECURE_COOKIE="false"\n';
    const fixed = proposeSessionFix(env);
    expect(fixed).toBe('A=1\nSESSION_SAME_SITE=none\nexport SESSION_SECURE_COOKIE=true\n');
    expect(proposeSessionFix(fixed)).toBe(fixed);
  });
  it('rewrites every duplicate occurrence', () => {
    const env = 'SESSION_SAME_SITE=none\nSESSION_SECURE_COOKIE=true\nSESSION_SAME_SITE=lax\n';
    const fixed = proposeSessionFix(env);
    expect(fixed).toBe('SESSION_SAME_SITE=none\nSESSION_SECURE_COOKIE=true\nSESSION_SAME_SITE=none\n');
    expect(checkSessionCookie(fixed).ok).toBe(true);
  });
});
