/**
 * GitHub OAuth application settings shared by Vesper Desktop and Vesper Code.
 *
 * The client ID is public. The client secret must NOT be committed to source
 * control: create your own GitHub OAuth App and provide the secret at build or
 * launch time via the VESPER_GITHUB_CLIENT_SECRET environment variable.
 */
const env =
  (typeof process !== 'undefined' ? process.env : {}) as Record<string, string | undefined>;

export const GITHUB_CALLBACK_PORT = 42813;
export const GITHUB_REDIRECT_URI = `http://127.0.0.1:${GITHUB_CALLBACK_PORT}/callback`;
export const ENGRAVED_GITHUB_CLIENT_ID =
  env.VESPER_GITHUB_CLIENT_ID || 'Ov23ligdwy4TA0H5X1q9';
export const ENGRAVED_GITHUB_CLIENT_SECRET = env.VESPER_GITHUB_CLIENT_SECRET || '';
export const GITHUB_OAUTH_SCOPES = 'read:user user:email gist';
