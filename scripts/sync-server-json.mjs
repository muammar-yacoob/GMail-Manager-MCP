#!/usr/bin/env node
// Rewrite server.json's version fields from package.json.
//
// semantic-release decides the version, and its npm plugin only ever touches
// package.json. server.json carries the same number in three places - the
// top-level version, the npm package version, and the --package= pin - and a
// registry listing that names a version npm never published cannot start at
// all. So derive them here rather than trusting anyone to bump four numbers by
// hand.
import fs from 'fs';

const root = new URL('../', import.meta.url);
const version = JSON.parse(fs.readFileSync(new URL('package.json', root), 'utf8')).version;
const manifestPath = new URL('server.json', root);
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

manifest.version = version;
for (const pkg of manifest.packages ?? []) {
    if (pkg.registryType !== 'npm') continue;
    pkg.version = version;
    const pin = pkg.runtimeArguments?.find(a => a.type === 'named' && a.name === '--package');
    if (pin) pin.value = `${pkg.identifier}@${version}`;
}

fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
console.log(`server.json synced to ${version}`);
