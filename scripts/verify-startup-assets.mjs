import{readFile,stat}from'node:fs/promises';import assert from'node:assert/strict';
const html=await readFile('dist/index.html','utf8');
const files=[...new Set([...html.matchAll(/(?:src|href)="(\/assets\/[^\"]+)"/g)].map(m=>m[1]))];
assert.ok(!files.some(f=>/vendor-(documents|charts|three)-/.test(f)),'PDF/chart/3D features must not be eagerly preloaded for startup');
let total=0;for(const f of files)total+=(await stat('dist'+f)).size;
assert.ok(total<1400000,`Unexpected startup asset growth: ${total} bytes`);
console.log(`PASS: ${files.length} initial JS/CSS assets, ${total.toLocaleString()} uncompressed bytes; PDF, chart and 3D features remain deferred.`);
