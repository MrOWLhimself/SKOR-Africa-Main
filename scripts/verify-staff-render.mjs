import { build } from 'esbuild';
import { existsSync } from 'node:fs';
import { mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';

const output = path.resolve('node_modules/.cache/staff-render.mjs');
await mkdir(path.dirname(output), { recursive: true });
const previousWindow = globalThis.window;
globalThis.window = { self: null, top: null };
try {
  await build({
    stdin: { contents: `import React from 'react';import {renderToStaticMarkup} from 'react-dom/server';import {QueryClient,QueryClientProvider} from '@tanstack/react-query';import Panel from './src/components/competition/CompetitionStaffPanel.jsx';export function render(permissions){return renderToStaticMarkup(React.createElement(QueryClientProvider,{client:new QueryClient()},React.createElement(Panel,{competition:{id:'test'},permission:{role:'staff',can:()=>false},accessRows:[{id:'staff',email:'staff@example.test',role:'staff',permissions}]})))}`, resolveDir: process.cwd(), loader: 'jsx' },
    outfile: output, bundle: true, platform: 'node', format: 'esm', packages: 'external', logLevel: 'silent',
    plugins: [{ name: 'isolated-data', setup(b) {
      b.onResolve({ filter: /^@\/api\/skorClient$/ }, () => ({ path: 'api', namespace: 'stub' }));
      b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: 'export const skor={};' }));
      b.onResolve({ filter: /^@\// }, a => {
        const base = path.resolve('src', a.path.slice(2));
        return { path: [base, base+'.js', base+'.jsx'].find(existsSync) || base };
      });
    } }],
  });
  const { render } = await import(output);
  for (const permissions of [[], {}, {manage_matches:true}, '["manage_matches"]', null, 'malformed', 4]) {
    assert.match(render(permissions), /staff@example.test/);
  }
  assert.match(render({manage_matches:true}), /manage_matches/);
  console.log('Competition staff panel renders all seven permission formats without crashing.');
} finally {
  if (previousWindow === undefined) delete globalThis.window;
  else globalThis.window = previousWindow;
  await rm(output, { force: true });
}
