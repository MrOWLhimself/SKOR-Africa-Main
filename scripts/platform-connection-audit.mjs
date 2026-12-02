import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const root = process.cwd();
const app = fs.readFileSync(path.join(root, 'src/App.jsx'), 'utf8');
const routes = [...app.matchAll(/<Route\s+path=["']([^"']+)["']/g)].map(m => m[1]);
const duplicateRoutes = [...new Set(routes.filter((r, i) => routes.indexOf(r) !== i))];
const routeRegexes = routes.map(route => new RegExp(`^${route.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\:\w+/g, '[^/]+').replace(/\\\*/g, '.*')}$`));

const files = [];
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules' || entry.name === 'dist') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (/\.(jsx?|tsx?)$/.test(entry.name)) files.push(full);
  }
}
walk(path.join(root, 'src'));

const internalLinks = [];
const emptyHandlers = [];
for (const file of files) {
  const code = fs.readFileSync(file, 'utf8');
  for (const m of code.matchAll(/(?:to=|navigate\(|window\.location\.(?:assign|replace)\()[{]?\s*["'`]([^"'`${?#]+)["'`]/g)) {
    if (m[1].startsWith('/')) internalLinks.push({ file: path.relative(root, file), target: m[1] });
  }
  if (/onClick=\{\(\)\s*=>\s*\{\s*\}\}/.test(code)) emptyHandlers.push(path.relative(root, file));
}
const missingLinks = internalLinks.filter(({ target }) => !routeRegexes.some(rx => rx.test(target)));

const pageFiles = files.filter(f => f.includes(`${path.sep}pages${path.sep}`));
const hashes = new Map();
for (const file of pageFiles) {
  const normalized = fs.readFileSync(file, 'utf8').replace(/\s+/g, ' ').trim();
  if (normalized.length < 120) continue;
  const hash = crypto.createHash('sha256').update(normalized).digest('hex');
  hashes.set(hash, [...(hashes.get(hash) || []), path.relative(root, file)]);
}
const duplicatePages = [...hashes.values()].filter(group => group.length > 1);
const result = {
  routes: routes.length,
  unique_routes: new Set(routes).size,
  duplicate_routes: duplicateRoutes,
  internal_link_literals: internalLinks.length,
  unresolved_static_links: missingLinks,
  exact_duplicate_pages: duplicatePages,
  empty_click_handlers: emptyHandlers,
};
console.log(JSON.stringify(result, null, 2));
if (duplicateRoutes.length || missingLinks.length || duplicatePages.length || emptyHandlers.length) process.exitCode = 2;
