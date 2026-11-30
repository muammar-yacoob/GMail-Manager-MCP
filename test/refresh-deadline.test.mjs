import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

const { refreshTokenDeadline } = await import('../dist/auth-paths.js');

const write = (creds) => {
    const p = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'gmc-')), 'credentials.json');
    fs.writeFileSync(p, JSON.stringify(creds));
    return p;
};

test('a Testing-status token reports when Google will revoke it', () => {
    const issued = 1795958742525; // access-token expiry, i.e. issued + 1h
    const deadline = refreshTokenDeadline(write({
        refresh_token: 'x',
        expiry_date: issued,
        refresh_token_expires_in: 604799 // Google's 7-day cap, to the second
    }));
    assert.equal(deadline?.getTime(), issued + 604799 * 1000);
});

test('a published client has no deadline', () => {
    assert.equal(refreshTokenDeadline(write({ refresh_token: 'x', expiry_date: 1795958742525 })), null);
});

test('a missing or unreadable file is "no idea", not "never"', () => {
    assert.equal(refreshTokenDeadline('/nonexistent/credentials.json'), null);
    const p = write({});
    fs.writeFileSync(p, 'not json');
    assert.equal(refreshTokenDeadline(p), null);
});
