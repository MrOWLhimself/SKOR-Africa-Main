import fs from"node:fs";import path from"node:path";
const root=process.cwd();
const walk=d=>fs.readdirSync(d,{withFileTypes:true}).flatMap(e=>e.name==="node_modules"||e.name===".git"?[]:e.isDirectory()?walk(path.join(d,e.name)):[path.join(d,e.name)]);
const files=walk(root).filter(f=>/\.(js|jsx|ts|tsx|html|xml|txt|php)$/.test(f));
const errors=[];
for(const f of files){
 const rel=path.relative(root,f).replaceAll("\\","/"),s=fs.readFileSync(f,"utf8");
 if(/https?:\/\/www\.skor\.africa/i.test(s)) errors.push(`${rel}: www SKOR URL found`);
 if(/http:\/\/skor\.africa/i.test(s)) errors.push(`${rel}: insecure SKOR URL found`);
}
const ht=fs.readFileSync(path.join(root,"public",".htaccess"),"utf8");
if(!ht.includes("https://skor.africa%{REQUEST_URI}"))errors.push(".htaccess: canonical hostname redirect missing");
const robots=fs.readFileSync(path.join(root,"public","robots.txt"),"utf8");
if(!robots.includes("Sitemap: https://skor.africa/sitemap.xml"))errors.push("robots.txt: canonical sitemap missing");
const sitemap=fs.readFileSync(path.join(root,"supabase/functions/site-sitemap-live-v34/index.ts"),"utf8");
for(const [slug,target] of [["gatig-2026","/gatig"],["nuga-unical-2026","/nuga28"],["eko-2026","/eko2026"]])if(!sitemap.replace(/\s+/g,"").includes(`"${slug}":"${target}"`))errors.push(`sitemap: canonical override missing for ${slug}`);
if(errors.length){console.error("SEO AUDIT FAILED");errors.forEach(e=>console.error(" -",e));process.exit(1)}
console.log("V47 SEO audit passed:",files.length,"files checked");
