import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';

// Compare locally without printing credentials or snippets, including on failure.
const status = execFileSync('supabase', ['status', '-o', 'env'], { encoding: 'utf8' });
const needles = new Map();
for (const [, name, value] of status.matchAll(/^([A-Z_]+)="([^"]+)"$/gm)) {
  if (['SECRET_KEY', 'SERVICE_ROLE_KEY', 'JWT_SECRET'].includes(name)) needles.set(name, value);
}
assert(needles.size >= 2, 'Start local Supabase before checking bundles.');
if (process.env.GEMINI_API_KEY) needles.set('provider key', process.env.GEMINI_API_KEY);
const output = resolve(process.argv[2] ?? 'dist');
const files = readdirSync(output, { recursive: true, withFileTypes: true }).filter(e => e.isFile());
const issues = new Set();
let bundles = 0;
for (const file of files) {
  const bytes = readFileSync(resolve(file.parentPath, file.name));
  for (const [name, value] of needles) {
    if (bytes.includes(value) || bytes.includes(Buffer.from(value, 'utf16le'))) issues.add(name);
  }
  if (!/\.(js|hbc)$/.test(file.name)) continue;
  bundles++;
  // Hermes packs strings together. Inspect decoded literals so a prefix-only
  // constant in supabase-js cannot merge with the next unrelated identifier.
  let text = bytes.toString('utf8');
  if (file.name.endsWith('.hbc')) {
    const platform = { darwin: 'osx-bin', linux: 'linux64-bin', win32: 'win64-bin' }[process.platform];
    assert(platform, 'No Hermes compiler configured for this platform.');
    const compiler = resolve('node_modules/hermes-compiler/hermesc', platform,
      process.platform === 'win32' ? 'hermesc.exe' : 'hermesc');
    text = execFileSync(compiler, ['-dump-bytecode', resolve(file.parentPath, file.name)],
      { encoding: 'utf8', maxBuffer: 128 * 1024 * 1024 });
  }
  if (/sb_secret_[\w-]{18,}|AIza[\w-]{35}|-----BEGIN (?:RSA |EC )?PRIVATE KEY-----/.test(text)) issues.add('secret pattern');
  if (/GEMINI_API_KEY|SUPABASE_SERVICE_ROLE_KEY|generativelanguage\.googleapis\.com/.test(text)) issues.add('backend configuration');
}
assert(bundles > 0, 'No JavaScript or Hermes bundles found. Run Expo export first.');
assert.equal(issues.size, 0, 'Unexpected content detected: ' + [...issues].join(', '));
console.log('Checked ' + bundles + ' mobile bundles and ' + files.length + ' total export files. No matching backend secrets.');
