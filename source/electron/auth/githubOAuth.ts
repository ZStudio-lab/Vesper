import crypto from 'crypto';
import { shell } from 'electron';
import http from 'http';
import {
  ENGRAVED_GITHUB_CLIENT_ID,
  ENGRAVED_GITHUB_CLIENT_SECRET,
  GITHUB_CALLBACK_PORT,
  GITHUB_OAUTH_SCOPES,
  GITHUB_REDIRECT_URI,
} from '../../shared/githubAuth';
import {
  AppSettings,
  CloudUserInfo,
  Conversation,
  MemoryItem,
  Project,
  ProviderConfig,
  ProviderId,
  ScheduledTask,
} from '../../shared/types';

export {
  ENGRAVED_GITHUB_CLIENT_ID,
  ENGRAVED_GITHUB_CLIENT_SECRET,
  GITHUB_CALLBACK_PORT,
  GITHUB_REDIRECT_URI,
} from '../../shared/githubAuth';

function base64Url(buf: Buffer): string {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export async function fetchGitHubUser(accessToken: string): Promise<CloudUserInfo> {
  const headers = {
    Authorization: `Bearer ${accessToken}`,
    Accept: 'application/vnd.github+json',
    'User-Agent': 'Vesper-Desktop',
  };

  const res = await fetch('https://api.github.com/user', { headers });
  if (!res.ok) {
    throw new Error(`GitHub auth check failed (${res.status})`);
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
      const emailRes = await fetch('https://api.github.com/user/emails', { headers });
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
      // Optional email scope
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
 * Opens GitHub's 1-click OAuth authorization page in the user's browser (no device code needed)
 * and receives the callback on http://127.0.0.1:42813/callback.
 */
export async function runGitHubLoopbackOAuth(
  clientId = ENGRAVED_GITHUB_CLIENT_ID,
  clientSecret = ENGRAVED_GITHUB_CLIENT_SECRET
): Promise<{ accessToken: string; user: CloudUserInfo }> {
  const resolvedId = (clientId || ENGRAVED_GITHUB_CLIENT_ID).trim();
  const resolvedSecret = (clientSecret || ENGRAVED_GITHUB_CLIENT_SECRET).trim();
  if (!resolvedId || !resolvedSecret) {
    throw new Error('Missing GitHub OAuth credentials.');
  }

  const state = base64Url(crypto.randomBytes(24));

  return new Promise((resolve, reject) => {
    let settled = false;

    const server = http.createServer(async (req, res) => {
      try {
        const reqUrl = new URL(req.url || '/', `http://127.0.0.1:${GITHUB_CALLBACK_PORT}`);
        if (reqUrl.pathname !== '/callback') {
          res.writeHead(404);
          res.end('Not found');
          return;
        }

        const error = reqUrl.searchParams.get('error');
        const code = reqUrl.searchParams.get('code');
        const returnedState = reqUrl.searchParams.get('state');

        if (error) {
          res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(
            '<html><body style="font-family:sans-serif;background:#1F1F1D;color:#ECEBE4;padding:40px;text-align:center"><h2>GitHub sign-in cancelled</h2><p>You can close this tab and return to Vesper.</p></body></html>'
          );
          if (!settled) {
            settled = true;
            server.close();
            reject(new Error(`GitHub OAuth error: ${error}`));
          }
          return;
        }

        if (!code || returnedState !== state) {
          res.writeHead(400, { 'Content-Type': 'text/plain' });
          res.end('Invalid OAuth state or missing authorization code.');
          if (!settled) {
            settled = true;
            server.close();
            reject(new Error('Invalid GitHub OAuth state or missing code.'));
          }
          return;
        }

        const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            client_id: resolvedId,
            client_secret: resolvedSecret,
            code,
            redirect_uri: GITHUB_REDIRECT_URI,
          }),
        });

        const tokenJson = (await tokenRes.json()) as {
          access_token?: string;
          error?: string;
          error_description?: string;
        };

        if (!tokenRes.ok || !tokenJson.access_token) {
          res.writeHead(500, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(
            '<html><body style="font-family:sans-serif;background:#1F1F1D;color:#ECEBE4;padding:40px;text-align:center"><h2>GitHub token exchange failed</h2><p>Check your GitHub Client ID &amp; Secret in Vesper.</p></body></html>'
          );
          if (!settled) {
            settled = true;
            server.close();
            reject(
              new Error(tokenJson.error_description || tokenJson.error || 'GitHub token exchange failed')
            );
          }
          return;
        }

        const user = await fetchGitHubUser(tokenJson.access_token);

        const safeDisplayName = String(user.displayName || 'GitHub user')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;')
          .replace(/'/g, '&#39;');
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(
          `<html><body style="font-family:sans-serif;background:#1F1F1D;color:#ECEBE4;padding:48px;text-align:center"><h2 style="color:#D97757">Signed in to Vesper as ${safeDisplayName}</h2><p>You can close this tab and return to Vesper.</p></body></html>`
        );

        if (!settled) {
          settled = true;
          server.close();
          resolve({ accessToken: tokenJson.access_token, user });
        }
      } catch (err) {
        if (!settled) {
          settled = true;
          server.close();
          reject(err instanceof Error ? err : new Error(String(err)));
        }
      }
    });

    const timeout = setTimeout(() => {
      if (!settled) {
        settled = true;
        server.close();
        reject(new Error('GitHub sign-in timed out after 2 minutes.'));
      }
    }, 120_000);

    server.on('close', () => clearTimeout(timeout));

    server.on('error', (err) => {
      if (!settled) {
        settled = true;
        reject(new Error(`Could not listen on port ${GITHUB_CALLBACK_PORT}: ${err.message}`));
      }
    });

    server.listen(GITHUB_CALLBACK_PORT, '127.0.0.1', () => {
      const authUrl = new URL('https://github.com/login/oauth/authorize');
      authUrl.searchParams.set('client_id', resolvedId);
      authUrl.searchParams.set('redirect_uri', GITHUB_REDIRECT_URI);
      authUrl.searchParams.set('scope', GITHUB_OAUTH_SCOPES);
      authUrl.searchParams.set('state', state);

      void shell.openExternal(authUrl.toString());
    });
  });
}

const GIST_FILENAME = 'vesper-cloud-sync.json';
const GIST_DESCRIPTION = 'Vesper Desktop Cloud Sync (Private)';

export type RawProviderEntry = Omit<ProviderConfig, 'hasKey' | 'keyPreview'>;

export interface GistSyncPayload {
  conversations: Conversation[];
  projects: Project[];
  memories: MemoryItem[];
  tasks: ScheduledTask[];
  deletedConversationIds?: string[];
  preferences: Partial<AppSettings>;
  providers?: RawProviderEntry[];
  encryptedApiKeys?: string;
  updatedAt: number;
}

function deriveVaultKeyLegacy(uid: string): Buffer {
  return crypto.createHash('sha256').update(`vesper-vault-v1:${uid}`, 'utf8').digest();
}

function deriveVaultKey(uid: string): Buffer {
  const pepper = ENGRAVED_GITHUB_CLIENT_SECRET || 'vesper-desktop-vault';
  return crypto.scryptSync(uid, `vesper-vault-v2:${pepper}`, 32);
}

function encryptApiKeys(keys: Partial<Record<ProviderId, string>>, uid: string): string | undefined {
  const clean: Record<string, string> = {};
  for (const [k, v] of Object.entries(keys)) {
    if (typeof v === 'string' && v.trim()) clean[k] = v.trim();
  }
  if (Object.keys(clean).length === 0) return undefined;
  const key = deriveVaultKey(uid);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([cipher.update(JSON.stringify(clean), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v2.${iv.toString('base64')}.${Buffer.concat([enc, tag]).toString('base64')}`;
}

function decryptApiKeys(blob: string | undefined, uid: string): Partial<Record<ProviderId, string>> {
  if (!blob) return {};
  try {
    let body = blob;
    let key: Buffer;
    if (blob.startsWith('v2.')) {
      body = blob.slice(3);
      key = deriveVaultKey(uid);
    } else {
      key = deriveVaultKeyLegacy(uid);
    }
    const parts = body.split('.');
    if (parts.length !== 2) return {};
    const [ivB64, combinedB64] = parts;
    const iv = Buffer.from(ivB64, 'base64');
    const combined = Buffer.from(combinedB64, 'base64');
    if (iv.length !== 12 || combined.length <= 16) return {};
    const enc = combined.subarray(0, combined.length - 16);
    const tag = combined.subarray(combined.length - 16);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const plain = Buffer.concat([decipher.update(enc), decipher.final()]).toString('utf8');
    const parsed = JSON.parse(plain) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Partial<Record<ProviderId, string>> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === 'string' && v) out[k as ProviderId] = v;
    }
    return out;
  } catch {
    return {};
  }
}

function stripLargeImages(conversations: Conversation[]): Conversation[] {
  return conversations.map((c) => ({
    ...c,
    messages: c.messages.map((m) => ({
      ...m,
      attachments: m.attachments?.map((a) =>
        a.dataUrl && a.dataUrl.length > 350_000 ? { ...a, dataUrl: undefined } : a
      ),
    })),
  }));
}

export async function syncWithGitHubGist(
  accessToken: string,
  localState: Omit<GistSyncPayload, 'updatedAt' | 'encryptedApiKeys'> & {
    apiKeys?: Partial<Record<ProviderId, string>>;
    syncApiKeys?: boolean;
  }
): Promise<GistSyncPayload & { mergedApiKeys: Partial<Record<ProviderId, string>> }> {
  const headers = {
    Authorization: `Bearer ${accessToken}`,
    Accept: 'application/vnd.github+json',
    'Content-Type': 'application/json',
    'User-Agent': 'Vesper-Desktop',
  };

  const ghUser = await fetchGitHubUser(accessToken);

  // Find existing private Vesper sync gist
  const listRes = await fetch('https://api.github.com/gists?per_page=50', { headers });
  if (!listRes.ok) {
    const errText = await listRes.text().catch(() => '');
    throw new Error(`Failed to list GitHub Gists (${listRes.status})${errText ? `: ${errText}` : ''}`);
  }
  const scopesHeader = listRes.headers.get('x-oauth-scopes');
  if (scopesHeader !== null) {
    const scopes = scopesHeader.split(/[,\s]+/).filter(Boolean);
    if (scopes.length > 0 && !scopes.includes('gist')) {
      throw new Error(
        'GitHub session lacks "gist" permission. Please log out and sign in with GitHub again.'
      );
    }
  }
  const gists = (await listRes.json()) as Array<{
    id: string;
    description?: string;
    owner?: { login?: string };
    files?: Record<string, { filename?: string }>;
  }>;

  const existing = gists.find(
    (g) => g.files?.[GIST_FILENAME] || g.description === GIST_DESCRIPTION
  );

  let remotePayload: GistSyncPayload | null = null;
  if (existing) {
    const detailRes = await fetch(`https://api.github.com/gists/${existing.id}`, { headers });
    if (!detailRes.ok) {
      const detailErr = await detailRes.text().catch(() => '');
      throw new Error(
        `Failed to read remote GitHub Gist (${detailRes.status})${detailErr ? `: ${detailErr}` : ''}. Sync aborted to avoid overwriting remote data.`
      );
    }
    const detail = (await detailRes.json()) as {
      files?: Record<
        string,
        { content?: string; truncated?: boolean; raw_url?: string }
      >;
    };
    const gistFile = detail.files?.[GIST_FILENAME];
    let rawContent = gistFile?.content;
    // GitHub truncates JSON API file content above ~1 MB. Fetch the full raw
    // file when truncated (or when content is missing) so large sync gists
    // still parse instead of failing with "invalid JSON".
    if ((gistFile?.truncated || !rawContent) && gistFile?.raw_url) {
      const rawRes = await fetch(gistFile.raw_url, {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'User-Agent': 'Vesper-Desktop',
        },
      });
      if (!rawRes.ok) {
        throw new Error(
          `Failed to read full remote GitHub Gist (${rawRes.status}). Sync aborted to avoid overwriting remote data.`
        );
      }
      rawContent = await rawRes.text();
    }
    if (rawContent) {
      try {
        remotePayload = JSON.parse(rawContent) as GistSyncPayload;
      } catch {
        throw new Error(
          'Remote Vesper sync gist contains invalid JSON. Sync aborted to avoid overwriting remote data.'
        );
      }
    }
  }

  const mergeById = <T extends { id: string; updatedAt?: number; createdAt?: number }>(
    localArr: T[],
    remoteArr: T[]
  ): T[] => {
    const map = new Map<string, T>();
    for (const l of localArr) map.set(l.id, l);
    for (const r of remoteArr) {
      const curr = map.get(r.id);
      const rTime = r.updatedAt ?? r.createdAt ?? 0;
      const lTime = curr?.updatedAt ?? curr?.createdAt ?? 0;
      if (!curr || rTime > lTime) map.set(r.id, r);
    }
    return [...map.values()];
  };

  const deletedIds = Array.from(
    new Set([
      ...(localState.deletedConversationIds || []),
      ...(remotePayload?.deletedConversationIds || []),
    ])
  ).slice(-250);
  const deletedSet = new Set(deletedIds);

  const shouldSyncKeys = localState.syncApiKeys !== false;
  const remoteKeys = shouldSyncKeys ? decryptApiKeys(remotePayload?.encryptedApiKeys, ghUser.uid) : {};
  const mergedKeys: Partial<Record<ProviderId, string>> = shouldSyncKeys ? { ...remoteKeys } : {};
  if (shouldSyncKeys) {
    for (const [k, v] of Object.entries(localState.apiKeys || {})) {
      if (typeof v === 'string' && v.trim()) mergedKeys[k as ProviderId] = v.trim();
    }
  }

  const localProviders = localState.providers || [];
  const remoteProviders = remotePayload?.providers || [];
  const mergedDefaultAndLocal: RawProviderEntry[] = localProviders.map((lp) => {
    const rp = remoteProviders.find((p) => p.id === lp.id);
    if (!rp) return lp;
    return {
      ...lp,
      enabled: lp.enabled ?? rp.enabled,
      baseUrl: lp.baseUrl || rp.baseUrl,
      models: lp.models.length >= rp.models.length ? lp.models : rp.models,
    };
  });
  const remoteOnlyCustom = shouldSyncKeys
    ? remoteProviders.filter(
        (rp) => (rp.isCustom || String(rp.id).startsWith('custom-')) && !mergedDefaultAndLocal.some((lp) => lp.id === rp.id)
      )
    : [];
  const mergedProviders: RawProviderEntry[] = [...mergedDefaultAndLocal, ...remoteOnlyCustom];

  const localConversationsById = new Map(localState.conversations.map((c) => [c.id, c]));
  const mergedConversations = mergeById(
    localState.conversations,
    remotePayload?.conversations || []
  )
    .filter((c) => !deletedSet.has(c.id))
    .map((c) => {
      const local = localConversationsById.get(c.id);
      if (!local) return c;
      return {
        ...c,
        messages: c.messages.map((m) => {
          if (!m.attachments?.length) return m;
          const localMsg = local.messages.find((x) => x.id === m.id);
          if (!localMsg?.attachments?.length) return m;
          return {
            ...m,
            attachments: m.attachments.map((a) => {
              if (a.dataUrl) return a;
              const localAtt = localMsg.attachments?.find((x) => x.id === a.id);
              return localAtt?.dataUrl ? { ...a, dataUrl: localAtt.dataUrl } : a;
            }),
          };
        }),
      };
    });

  const mergedCore = {
    conversations: mergedConversations,
    projects: mergeById(localState.projects, remotePayload?.projects || []),
    memories: mergeById(localState.memories, remotePayload?.memories || []),
    tasks: mergeById(localState.tasks, remotePayload?.tasks || []),
    deletedConversationIds: deletedIds,
    preferences: { ...(remotePayload?.preferences || {}), ...localState.preferences },
    providers: mergedProviders,
    encryptedApiKeys: shouldSyncKeys ? encryptApiKeys(mergedKeys, ghUser.uid) : remotePayload?.encryptedApiKeys,
  };

  const merged: GistSyncPayload = {
    ...mergedCore,
    updatedAt: Date.now(),
  };

  // Large inline images are omitted only from the gist payload; the returned
  // merged state keeps them so local conversations are never mutated by sync.
  const gistCore = {
    ...mergedCore,
    conversations: stripLargeImages(mergedConversations),
  };
  const gistPayload: GistSyncPayload = {
    ...gistCore,
    updatedAt: merged.updatedAt,
  };

  // Skip PATCH if remote content is already identical to avoid unnecessary writes & rate limits
  if (existing && remotePayload) {
    const { updatedAt: _ru, encryptedApiKeys: _rk, ...remoteCore } = remotePayload;
    const { encryptedApiKeys: _mk, ...localCoreNoKey } = gistCore;
    const remoteBlobIsCurrent = !mergedKeys || Object.keys(mergedKeys).length === 0 || Boolean(remotePayload.encryptedApiKeys?.startsWith('v2.'));
    if (
      remoteBlobIsCurrent &&
      JSON.stringify(remoteCore) === JSON.stringify(localCoreNoKey) &&
      JSON.stringify(remoteKeys) === JSON.stringify(mergedKeys)
    ) {
      return { ...merged, mergedApiKeys: mergedKeys };
    }
  }

  const body = JSON.stringify({
    description: GIST_DESCRIPTION,
    public: false,
    files: {
      [GIST_FILENAME]: {
        content: JSON.stringify(gistPayload, null, 2),
      },
    },
  });

  if (existing) {
    const patchRes = await fetch(`https://api.github.com/gists/${existing.id}`, {
      method: 'PATCH',
      headers,
      body,
    });
    if (!patchRes.ok) {
      const patchErr = await patchRes.text().catch(() => '');
      // If an uneditable gist returned 403/404 and wasn't a rate limit, create a fresh owned private gist
      if ((patchRes.status === 403 || patchRes.status === 404) && !/rate limit/i.test(patchErr)) {
        const retryCreate = await fetch('https://api.github.com/gists', {
          method: 'POST',
          headers,
          body,
        });
        if (retryCreate.ok) return { ...merged, mergedApiKeys: mergedKeys };
      }
      throw new Error(
        `Failed to update GitHub Gist (${patchRes.status})${patchErr ? `: ${patchErr}` : ''}`
      );
    }
  } else {
    const createRes = await fetch('https://api.github.com/gists', {
      method: 'POST',
      headers,
      body,
    });
    if (!createRes.ok) {
      const createErr = await createRes.text().catch(() => '');
      throw new Error(
        `Failed to create GitHub Gist (${createRes.status})${createErr ? `: ${createErr}` : ''}`
      );
    }
  }

  return { ...merged, mergedApiKeys: mergedKeys };
}
