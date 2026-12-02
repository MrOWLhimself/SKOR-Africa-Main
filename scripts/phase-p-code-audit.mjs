import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const roots = ['src', 'supabase/functions'];
const extensions = new Set(['.js','.jsx','.ts','.tsx','.mjs','.json']);
const findings = [];

function walk(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return walk(full);
    return extensions.has(path.extname(entry.name)) ? [full] : [];
  });
}

const files = roots.flatMap((r) => walk(path.join(root, r)));
const checks = [
  ['active_base44_reference', /base44(?:\.com|\.app|Client|_|\/sdk|\/vite-plugin)/i, 'fail'],
  ['empty_catch', /catch\s*(?:\([^)]*\))?\s*\{\s*\}/m, 'warn'],
];
for (const file of files) {
  const rel = path.relative(root, file).replaceAll('\\','/');
  const text = fs.readFileSync(file, 'utf8');
  for (const [code, re, level] of checks) {
    if (re.test(text)) findings.push({ level, code, file: rel });
  }
}
const browserFiles = files.filter((f) => f.includes(`${path.sep}src${path.sep}`) && !f.includes(`${path.sep}src${path.sep}supabase${path.sep}functions${path.sep}`));
const frontendCreateClients = browserFiles.filter((f) => /createClient\s*\(/.test(fs.readFileSync(f,'utf8')));
if (frontendCreateClients.length > 1) findings.push({ level:'fail', code:'duplicate_frontend_supabase_clients', files:frontendCreateClients.map(f=>path.relative(root,f)) });
for (const f of browserFiles) {
  const text=fs.readFileSync(f,'utf8');
  if (/SUPABASE_SERVICE_ROLE_KEY/.test(text)) findings.push({level:'fail',code:'service_role_in_frontend',file:path.relative(root,f)});
  if (/eyJ[a-zA-Z0-9_-]{20,}\.[a-zA-Z0-9_-]{20,}\./.test(text)) findings.push({level:'fail',code:'hardcoded_jwt_in_frontend',file:path.relative(root,f)});
}
const errorBoundary = fs.existsSync(path.join(root,'src/components/system/GlobalErrorBoundary.jsx'));
if (!errorBoundary) findings.push({ level:'fail', code:'missing_global_error_boundary' });
const failed = findings.filter((x) => x.level === 'fail');
console.log(JSON.stringify({ phase:'P', files_scanned:files.length, findings, passed:failed.length===0 }, null, 2));
process.exit(failed.length ? 1 : 0);
