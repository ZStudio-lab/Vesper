import { spawn } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import {
  ENGRAVED_GITHUB_CLIENT_ID,
  ENGRAVED_GITHUB_CLIENT_SECRET,
  GITHUB_CALLBACK_PORT,
  GITHUB_OAUTH_SCOPES,
  GITHUB_REDIRECT_URI,
} from '../../shared/githubAuth';
import { CloudUserInfo } from '../../shared/types';

export interface CliAuthSession {
  accessToken: string;
  user: CloudUserInfo;
  savedAt: number;
}

class GitHubHttpError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'GitHubHttpError';
    this.status = status;
  }
}

function authDir(): string {
  return path.join(os.homedir(), '.vesper-code');
}

function authPath(): string {
  return path.join(authDir(), 'auth.json');
}

function base64Url(input: Buffer): string {
  return input.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function escapeHtml(input: string): string {
  return String(input)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function authPage(title: string, message: string, accent = '#D97757'): string {
  return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title></head><body style="margin:0;font-family:system-ui,-apple-system,'Segoe UI',sans-serif;background:#161614;color:#ECEBE4;display:flex;align-items:center;justify-content:center;min-height:100vh"><div style="max-width:440px;padding:40px;text-align:center"><h2 style="margin:0 0 12px;color:${accent};font-weight:600">${escapeHtml(title)}</h2><p style="margin:0;line-height:1.55;color:#B8B5AA">${escapeHtml(message)}</p></div></body></html>`;
}

function normalizeSession(raw: unknown): CliAuthSession | null {
  if (!raw || typeof raw !== 'object') return null;
  const data = raw as Partial<CliAuthSession>;
  if (typeof data.accessToken !== 'string' || !data.accessToken.trim()) return null;
  const user = data.user as Partial<CloudUserInfo> | undefined;
  if (!user || typeof user !== 'object' || typeof user.uid !== 'string') return null;
  return {
    accessToken: data.accessToken.trim(),
    user: {
      uid: user.uid,
      email: typeof user.email === 'string' ? user.email : null,
      displayName: typeof user.displayName === 'string' ? user.displayName : null,
      photoURL: typeof user.photoURL === 'string' ? user.photoURL : null,
      providerId: typeof user.providerId === 'string' ? user.providerId : 'github.com',
    },
    savedAt: typeof data.savedAt === 'number' ? data.savedAt : Date.now(),
  };
}

export function readCliSession(): CliAuthSession | null {
  try {
    const file = authPath();
    if (!fs.existsSync(file)) return null;
    return normalizeSession(JSON.parse(fs.readFileSync(file, 'utf8')));
  } catch {
    return null;
  }
}

export function saveCliSession(session: CliAuthSession): void {
  fs.mkdirSync(authDir(), { recursive: true });
  const file = authPath();
  fs.writeFileSync(file, JSON.stringify(session, null, 2), { encoding: 'utf8', mode: 0o600 });
  try {
    fs.chmodSync(file, 0o600);
  } catch {}
}

export function clearCliSession(): void {
  try {
    const file = authPath();
    if (fs.existsSync(file)) fs.unlinkSync(file);
  } catch {}
}

export async function fetchCliGitHubUser(
  accessToken: string,
  signal?: AbortSignal
): Promise<CloudUserInfo> {
  const headers = {
    Authorization: `Bearer ${accessToken}`,
    Accept: 'application/vnd.github+json',
    'User-Agent': 'Vesper-Code',
  };
  const res = await fetch('https://api.github.com/user', { headers, signal });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new GitHubHttpError(
      res.status,
      `GitHub authentication failed (${res.status})${body ? `: ${body.slice(0, 160)}` : ''}`
    );
  }
  const user = (await res.json()) as {
    id: number;
    login: string;
    name?: string;
    email?: string | null;
    avatar_url?: string;
  };

  let email = user.email || null;
  if (!email) {
    try {
      const emailRes = await fetch('https://api.github.com/user/emails', { headers, signal });
      if (emailRes.ok) {
        const emails = (await emailRes.json()) as Array<{
          email: string;
          primary: boolean;
          verified: boolean;
        }>;
        const primary = emails.find((e) => e.primary && e.verified) || emails[0];
        email = primary?.email || null;
      }
    } catch {
      // Email scope is optional.
    }
  }

  return {
    uid: `github:${user.id}`,
    email: email || `${user.login}@users.noreply.github.com`,
    displayName: user.name || user.login,
    photoURL: user.avatar_url || null,
    providerId: 'github.com',
  };
}

/**
 * Returns the stored CLI session when it is still valid. A previously
 * authenticated session is allowed to keep working during a transient network
 * outage; only an explicit GitHub 401 clears it.
 */
export async function verifyCliSession(): Promise<CliAuthSession | null> {
  const stored = readCliSession();
  if (!stored) return null;
  try {
    const user = await fetchCliGitHubUser(stored.accessToken, AbortSignal.timeout(8000));
    const updated: CliAuthSession = { ...stored, user };
    saveCliSession(updated);
    return updated;
  } catch (err) {
    if (err instanceof GitHubHttpError && err.status === 401) {
      clearCliSession();
      return null;
    }
    return stored;
  }
}

function openExternalUrl(url: string): void {
  try {
    let command: string;
    let args: string[];
    if (process.platform === 'win32') {
      command = 'rundll32.exe';
      args = ['url.dll,FileProtocolHandler', url];
    } else if (process.platform === 'darwin') {
      command = 'open';
      args = [url];
    } else {
      command = 'xdg-open';
      args = [url];
    }
    const child = spawn(command, args, { detached: true, stdio: 'ignore', windowsHide: true });
    child.on('error', () => {});
    child.unref();
  } catch {
    // The auth URL is still surfaced so the user can open it manually.
  }
}

export function runGitHubCliLogin(opts?: {
  signal?: AbortSignal;
  onAuthUrl?: (url: string) => void;
}): Promise<CliAuthSession> {
  const clientId = ENGRAVED_GITHUB_CLIENT_ID.trim();
  const clientSecret = ENGRAVED_GITHUB_CLIENT_SECRET.trim();
  if (!clientId || !clientSecret) {
    return Promise.reject(new Error('Missing GitHub OAuth credentials.'));
  }

  const state = base64Url(crypto.randomBytes(24));

  return new Promise<CliAuthSession>((resolve, reject) => {
    let settled = false;
    let timeout: ReturnType<typeof setTimeout> | null = null;
    let server: http.Server | null = null;

    const cleanup = () => {
      if (timeout) clearTimeout(timeout);
      opts?.signal?.removeEventListener('abort', onAbort);
      if (server) {
        try {
          server.close();
        } catch {}
      }
    };

    const finish = (err: Error | null, session?: CliAuthSession) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (err) reject(err);
      else resolve(session as CliAuthSession);
    };

    const onAbort = () => {
      const err = new Error('Sign-in cancelled.');
      err.name = 'AbortError';
      finish(err);
    };

    server = http.createServer((req, res) => {
      void (async () => {
        const reqUrl = new URL(req.url || '/', `http://127.0.0.1:${GITHUB_CALLBACK_PORT}`);
        if (reqUrl.pathname === '/favicon.ico') {
          res.writeHead(204);
          res.end();
          return;
        }
        if (reqUrl.pathname !== '/callback') {
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Not found');
          return;
        }

        const error = reqUrl.searchParams.get('error');
        const code = reqUrl.searchParams.get('code');
        const returnedState = reqUrl.searchParams.get('state');

        if (error) {
          res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(
            authPage(
              'GitHub sign-in cancelled',
              'You can close this tab and return to Vesper Code.'
            )
          );
          finish(
            new Error(
              error === 'access_denied'
                ? 'GitHub sign-in was cancelled.'
                : `GitHub sign-in failed: ${error}`
            )
          );
          return;
        }

        if (!code || returnedState !== state) {
          res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(
            authPage(
              'Sign-in could not be verified',
              'The GitHub response was invalid or expired. Close this tab and try again from Vesper Code.'
            )
          );
          finish(new Error('GitHub sign-in returned an invalid state or missing code.'));
          return;
        }

        const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            client_id: clientId,
            client_secret: clientSecret,
            code,
            redirect_uri: GITHUB_REDIRECT_URI,
          }),
          signal: AbortSignal.timeout(30000),
        });

        const tokenJson = (await tokenRes.json().catch(() => ({}))) as {
          access_token?: string;
          error?: string;
          error_description?: string;
        };

        if (!tokenRes.ok || !tokenJson.access_token) {
          res.writeHead(500, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(
            authPage(
              'GitHub sign-in failed',
              'Vesper Code could not complete the GitHub sign-in. Close this tab and try again.'
            )
          );
          finish(
            new Error(
              tokenJson.error_description ||
                tokenJson.error ||
                'GitHub token exchange failed. Please try again.'
            )
          );
          return;
        }

        const user = await fetchCliGitHubUser(tokenJson.access_token, AbortSignal.timeout(20000));
        const session: CliAuthSession = {
          accessToken: tokenJson.access_token,
          user,
          savedAt: Date.now(),
        };
        saveCliSession(session);

        const displayName = user.displayName || user.email || 'there';
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(
          authPage(
            `Signed in as ${displayName}`,
            'You can close this tab and return to Vesper Code.'
          )
        );
        finish(null, session);
      })().catch((err) => {
        if (!settled) {
          try {
            if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end(
              authPage(
                'GitHub sign-in failed',
                'An unexpected error occurred while signing in. Close this tab and try again.'
              )
            );
          } catch {}
          const error = err instanceof Error ? err : new Error(String(err));
          if (/abort/i.test(error.name || '') || /abort/i.test(error.message)) {
            error.name = 'AbortError';
          }
          finish(error);
        }
      });
    });

    server.on('error', (err: NodeJS.ErrnoException) => {
      if (err.code === 'EADDRINUSE') {
        finish(
          new Error(
            `GitHub sign-in port ${GITHUB_CALLBACK_PORT} is already in use. Close any other Vesper sign-in window and try again.`
          )
        );
      } else {
        finish(new Error(`Could not start GitHub sign-in: ${err.message}`));
      }
    });

    timeout = setTimeout(() => {
      finish(new Error('GitHub sign-in timed out after 2 minutes. Press Enter to try again.'));
    }, 120_000);

    if (opts?.signal) {
      if (opts.signal.aborted) {
        onAbort();
        return;
      }
      opts.signal.addEventListener('abort', onAbort, { once: true });
    }

    server.listen(GITHUB_CALLBACK_PORT, '127.0.0.1', () => {
      const authUrl = new URL('https://github.com/login/oauth/authorize');
      authUrl.searchParams.set('client_id', clientId);
      authUrl.searchParams.set('redirect_uri', GITHUB_REDIRECT_URI);
      authUrl.searchParams.set('scope', GITHUB_OAUTH_SCOPES);
      authUrl.searchParams.set('state', state);
      const url = authUrl.toString();
      try {
        opts?.onAuthUrl?.(url);
      } catch {}
      openExternalUrl(url);
    });
  });
}
