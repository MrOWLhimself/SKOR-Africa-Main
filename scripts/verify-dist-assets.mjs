import { readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';

const dist = path.resolve('dist');
const files = [];

async function walk(directory) {
  for (const name of await readdir(directory)) {
    const fullPath = path.join(directory, name);
    const details = await stat(fullPath);
    if (details.isDirectory()) await walk(fullPath);
    else files.push(fullPath);
  }
}

await walk(dist);
const available = new Set(files.map((file) => path.relative(dist, file).split(path.sep).join('/')));
const missing = new Set();
const empty = [];
const assetReference = /(?:["'(=]|\b)(\/?assets\/[A-Za-z0-9_.-]+\.(?:js|css|woff2?|png|jpe?g|webp|svg))/g;

for (const file of files) {
  const details = await stat(file);
  if (details.size === 0) empty.push(path.relative(dist, file).split(path.sep).join('/'));
}

for (const file of files.filter((item) => /\.(?:html|js|css)$/.test(item))) {
  const source = await readFile(file, 'utf8');
  for (const match of source.matchAll(assetReference)) {
    const referenced = match[1].replace(/^\//, '');
    if (!available.has(referenced)) missing.add(referenced);
  }
}

if (missing.size || empty.length) {
  if (empty.length) {
    console.error(`Build rejected. Found ${empty.length} empty output file(s):`);
    for (const file of empty.sort()) console.error(`- ${file}`);
  }
  if (!missing.size) process.exit(1);
  console.error(`Build rejected. Missing ${missing.size} referenced asset(s):`);
  for (const file of [...missing].sort()) console.error(`- ${file}`);
  process.exit(1);
}

console.log(`Asset integrity check passed: ${available.size} files.`);
