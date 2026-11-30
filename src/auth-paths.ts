/**
 * Where the OAuth client and the saved tokens live.
 *
 * Three separate functions used to re-derive these two paths inline, each with
 * its own copy of the "env var, else default" rule and its own parse of the
 * keys file. They had already drifted: one searched a list of candidate
 * directories, the others only looked at the project root. Resolution lives
 * here now so there is one answer to "which file is being read".
 */

import fs from 'fs';
import path from 'path';
import os from 'os';
import { fileURLToPath } from 'url';

const currentDir = (() => {
    try {
        return path.dirname(fileURLToPath(import.meta.url));
    } catch {
        return process.cwd();
    }
})();

/** One level up from the compiled source, where public/ and package.json sit. */
export const projectRoot = path.dirname(currentDir);

export const CONFIG_DIR = path.join(os.homedir(), '.gmail-mcp');

/**
 * The OAuth client file this process will read.
 *
 * The project root is checked first so a checkout keeps working, then
 * ~/.gmail-mcp, which is where the setup instructions tell people to put the
 * file. Only the project root used to be consulted, which was survivable while
 * a keys file was committed; once that was removed as a leaked secret, every
 * install without GMAIL_OAUTH_PATH set reported "OAuth Setup Required" against
 * a file that was sitting in ~/.gmail-mcp the whole time.
 */
export function oauthKeysPath(): string {
    if (process.env.GMAIL_OAUTH_PATH) return process.env.GMAIL_OAUTH_PATH;

    const candidates = [path.join(projectRoot, 'gcp-oauth.keys.json'), path.join(CONFIG_DIR, 'gcp-oauth.keys.json')];
    return candidates.find(p => fs.existsSync(p)) || candidates[0];
}

/** The token file this process will read and write. */
export function credentialsPath(): string {
    return process.env.GMAIL_CREDENTIALS_PATH || path.join(CONFIG_DIR, 'credentials.json');
}

/**
 * The scopes the saved token was actually granted, verbatim, or null when that
 * cannot be established.
 *
 * Google records the granted scopes alongside the tokens, which makes this the
 * one place that can settle "did this token ever carry Calendar?" without
 * asking Google. Null is returned for a missing or unreadable file rather than
 * an empty string, so a caller can tell "no scopes" apart from "no idea" and
 * avoid blaming a token it has not read.
 */
export function storedScope(credsPath: string = credentialsPath()): string | null {
    try {
        const scope = JSON.parse(fs.readFileSync(credsPath, 'utf8'))?.scope;
        return typeof scope === 'string' && scope.trim() ? scope : null;
    } catch {
        return null;
    }
}

/**
 * When Google will revoke the saved refresh token, or null when it never will.
 *
 * Google returns `refresh_token_expires_in` alongside the tokens only for a
 * client whose OAuth consent screen is still in "Testing" publishing status,
 * where every refresh token is killed exactly 7 days after consent. A published
 * client gets no such field and no expiry, so this is the one local signal that
 * separates "authenticated" from "authenticated until next week".
 *
 * Worth reading before blaming anything else: the failure it causes is a failed
 * token refresh, which this server answers by opening a browser, which in a
 * headless or background client surfaces as a browser/callback problem. The real
 * cause is a date, and it is sitting in the token file the whole time.
 */
export function refreshTokenDeadline(credsPath: string = credentialsPath()): Date | null {
    try {
        const creds = JSON.parse(fs.readFileSync(credsPath, 'utf8'));
        const ttl = creds?.refresh_token_expires_in;
        const issuedBy = creds?.expiry_date;
        if (typeof ttl !== 'number' || typeof issuedBy !== 'number') return null;
        return new Date(issuedBy + ttl * 1000);
    } catch {
        return null;
    }
}

export interface OAuthKeys {
    client_id: string;
    client_secret: string;
    redirect_uris?: string[];
    project_id?: string;
}

/**
 * Read the OAuth client, or null when it is not configured yet.
 *
 * Throws only when the file exists but is not a Google client file, since that
 * is a mistake worth reporting rather than a missing-setup state.
 */
export function readOAuthKeys(keysPath: string = oauthKeysPath()): OAuthKeys | null {
    if (!fs.existsSync(keysPath)) return null;

    const contents = JSON.parse(fs.readFileSync(keysPath, 'utf8'));
    const keys = contents.installed || contents.web;
    if (!keys) {
        throw new Error('Invalid OAuth keys file format. Expected "installed" or "web" key in OAuth file.');
    }
    return keys;
}

/** Redirect URI to fall back on when the keys file does not name one. */
export const OOB_REDIRECT = 'urn:ietf:wg:oauth:2.0:oob';

/**
 * Directories searched when hunting for a misplaced keys file.
 *
 * Only used to produce a helpful error; the paths above are what actually load.
 */
export function getPossibleBasePaths(): string[] {
    const paths = [process.cwd(), currentDir, projectRoot, path.dirname(projectRoot), CONFIG_DIR];

    if (process.env.GMAIL_OAUTH_PATH) paths.unshift(path.dirname(process.env.GMAIL_OAUTH_PATH));
    if (process.env.GMAIL_CREDENTIALS_PATH) paths.unshift(path.dirname(process.env.GMAIL_CREDENTIALS_PATH));

    return [...new Set(paths)].filter(p => p && fs.existsSync(p));
}
