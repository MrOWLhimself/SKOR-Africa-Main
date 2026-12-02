import { build } from 'esbuild';
import { existsSync } from 'node:fs';
import { writeFile, rm, mkdir } from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
const output = path.resolve('node_modules/.cache/join-render.mjs');
const result = await build({
  stdin: { contents: `import React from 'react';import {renderToStaticMarkup} from 'react-dom/server';import Join from '${path.resolve('src/pages/JoinTournament.jsx')}';export const render=()=>renderToStaticMarkup(React.createElement(Join));`, resolveDir: process.cwd(), loader: 'jsx' },
  define: {'import.meta.env': '{}'}, bundle: true, write: false, platform: 'node', format: 'esm', packages: 'external',
  plugins: [{ name: 'join-data', setup(b) {
    b.onResolve({ filter: /^(@tanstack\/react-query|@\/api\/skorClient|@\/lib\/AuthContext)$/ }, a => ({ path: a.path, namespace: 'stub' }));
    b.onLoad({ filter: /.*/, namespace: 'stub' }, a => ({ contents: a.path.includes('react-query') ? `export const useQueryClient=()=>({});export const useQuery=({queryKey})=>({data:queryKey[0]==='join-tournament'?{id:'test',name:'Inter Hostel Football League',status:'Open',registration_fee:'60000',currency_code:null,locale:null,max_teams:16}:[],isLoading:false});` : a.path.includes('AuthContext') ? 'export const useAuth=()=>({user:null});' : 'export const skor={};' }));
    b.onResolve({ filter: /^@\// }, a => { const base = path.resolve('src', a.path.slice(2)); return { path: [base,base+'.js',base+'.jsx'].find(existsSync) || base }; });
  } }],
});
await mkdir(path.dirname(output), {recursive:true});
try {
  await writeFile(output,result.outputFiles[0].text);
  globalThis.window={location:{search:'?id=test'}};
  const {render}=await import('file://'+output+'?'+Date.now());
  const html=render();
  assert.ok(html.includes('60,000'));
  assert.ok(html.includes('Register Your Team'));
  console.log('Join render passed: paid registration with missing currency and locale.');
} finally { await rm(output,{force:true}); }
