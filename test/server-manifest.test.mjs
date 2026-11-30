// Guards the MCP registry manifest against the one failure only an agent ever sees.
//
// A server.json can validate, publish, and show isLatest while being impossible
// to start. Clients derive a launch command from it; if that command resolves to
// the wrong bin the client gets no protocol at all, and every human-readable
// surface still looks correct. So assert the derived command here, where it
// fails loudly, rather than in a registry record nobody re-reads.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';

const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const manifest = JSON.parse(fs.readFileSync(new URL('../server.json', import.meta.url), 'utf8'));
const npm = manifest.packages.find(p => p.registryType === 'npm');

const named = (flag) => npm.runtimeArguments.find(a => a.type === 'named' && a.name === flag);
const positionals = npm.runtimeArguments.filter(a => a.type === 'positional');

test('the manifest names this package at this version', () => {
    assert.equal(npm.identifier, pkg.name);
    assert.equal(npm.version, pkg.version);
    assert.equal(manifest.version, pkg.version);
});

test('the registry can prove it owns the npm package', () => {
    // Without mcpName in the published tarball the registry rejects the listing.
    assert.equal(pkg.mcpName, manifest.name);
});

test('the pinned --package matches identifier@version exactly', () => {
    assert.equal(named('--package')?.value, `${npm.identifier}@${npm.version}`);
});

test('the launched bin is a bin this package actually ships', () => {
    // The trap: the package is named ...-mcp and the bin is not, so the command
    // npx derives from a bare identifier launches nothing.
    assert.equal(positionals.length, 1);
    assert.ok(Object.keys(pkg.bin).includes(positionals[0].value),
        `server.json launches "${positionals[0].value}", package.json ships ${JSON.stringify(Object.keys(pkg.bin))}`);
});

test('install scripts stay off, so a dependency preinstall cannot hang the launch', () => {
    assert.ok(named('--ignore-scripts'));
    assert.equal(named('--ignore-scripts').value, undefined); // a bare flag, not --ignore-scripts=
});

test('the description fits the field the registry publishes', () => {
    assert.ok(manifest.description.length <= 100, `${manifest.description.length} chars`);
});
