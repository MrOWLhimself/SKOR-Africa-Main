import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../../src/App.jsx', import.meta.url), 'utf8');
const php = readFileSync(new URL('../../public/spa-fallback.php', import.meta.url), 'utf8');
const known = new Set([...php.matchAll(/'([a-z0-9-]+)'/g)].map((m) => m[1]));

test('every top-level app route is known to the 404 fallback', () => {
  const segments = new Set([...app.matchAll(/path="\/([a-zA-Z0-9_-]+)/g)].map((m) => m[1].toLowerCase()));
  for (const base of app.matchAll(/\['(\/[a-z0-9-]+)'(?:, '\/[a-z0-9/-]+')*\]\.flatMap/g)) segments.add(base[1].slice(1));
  const missing = [...segments].filter((s) => !known.has(s));
  assert.deepEqual(missing, [], `add these to KNOWN in public/spa-fallback.php: ${missing.join(', ')}`);
});

test('unknown addresses get a real 404', () => {
  assert.match(php, /http_response_code\(404\)/);
  assert.match(php, /resolve_public_institution_slug/);
});
