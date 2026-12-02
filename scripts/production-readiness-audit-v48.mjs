import fs from"node:fs";import path from"node:path";
const root=process.cwd(),walk=d=>fs.readdirSync(d,{withFileTypes:true}).flatMap(e=>e.name==="node_modules"||e.name===".git"?[]:e.isDirectory()?walk(path.join(d,e.name)):[path.join(d,e.name)]);
const files=walk(root),src=files.filter(f=>/\.(js|jsx|ts|tsx)$/.test(f)),errors=[],warn=[];
const read=f=>fs.readFileSync(f,"utf8");
const migrations=files.filter(f=>f.includes("supabase/migrations/")&&f.endsWith(".sql")).map(read).join("\n");
for(const table of["production_readiness_runs","platform_security_events","match_result_revisions","media_upload_sessions"])if(!migrations.includes(table))errors.push(`migration coverage missing: ${table}`);
for(const f of src){const rel=path.relative(root,f).replaceAll("\\","/"),s=read(f);
 if(/\.select\(["']\*["']\)/.test(s)&&/(public|discovery|profile-public|club-discovery)/i.test(rel))warn.push(`${rel}: public/discovery code selects *`);
 if(/\.range\(|\.limit\(/.test(s)===false&&/\.select\(/.test(s)&&/(Players|Clubs|CompetitionDirectory|MediaMarketplace)/.test(rel))warn.push(`${rel}: public list query may lack an explicit limit`);
 if(/window\.location\.reload\(\)/.test(s)&&/(form|register|import)/i.test(rel))warn.push(`${rel}: hard reload in form/import flow can lose state`);
}
const packageJson=JSON.parse(read(path.join(root,"package.json")));
for(const script of["security:audit","seo:audit","production:audit"])if(!packageJson.scripts?.[script]&&script!=="production:audit")errors.push(`package.json missing ${script}`);
if(!fs.existsSync(path.join(root,"V48_PRODUCTION_READINESS_RELEASE_NOTES.md")))errors.push("release notes missing");
console.log(`V48 production source audit: ${src.length} source files`);
if(warn.length){console.log(`Warnings (${warn.length})`);warn.slice(0,100).forEach(x=>console.log(" -",x))}
if(errors.length){console.error(`Failures (${errors.length})`);errors.forEach(x=>console.error(" -",x));process.exit(1)}
console.log("V48 production readiness static audit passed");
