import { describe, expect, it } from 'vitest';
import { checkSessionCookie, isSecureAppUrl, proposeSessionFix } from '../src/index.js';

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

describe('inline comments', () => {
  it('ignores a trailing # comment in unquoted values, keeps # inside quotes', () => {
    expect(checkSessionCookie('SESSION_SAME_SITE=none # for the canvas\nSESSION_SECURE_COOKIE=true   # https only\n')).toEqual({ ok: true, sameSite: 'none', secure: true });
    expect(checkSessionCookie('SESSION_SAME_SITE="none # x"\n').sameSite).toBe('none # x');
    expect(checkSessionCookie("SESSION_SAME_SITE='lax' # quoted, then a comment\n").sameSite).toBe('lax');
    expect(checkSessionCookie('SESSION_SAME_SITE=lax#x\n').sameSite).toBe('lax#x');
  });
});

describe('isSecureAppUrl', () => {
  it('is true for https and for localhost / loopback over http', () => {
    for (const u of ['https://passeweb.test', 'http://localhost:8000', 'http://127.0.0.1:8000/', 'http://[::1]:8000', 'http://app.localhost']) {
      expect(isSecureAppUrl(u), u).toBe(true);
    }
  });
  it('is false for other http hosts and invalid urls', () => {
    for (const u of ['http://passeweb.test:8000', 'http://192.168.0.10', 'not a url', '']) expect(isSecureAppUrl(u), u).toBe(false);
  });
});
