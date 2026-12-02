import fs from"node:fs";import path from"node:path";
const root=process.cwd(),walk=d=>fs.readdirSync(d,{withFileTypes:true}).flatMap(e=>e.name==="node_modules"||e.name===".git"?[]:e.isDirectory()?walk(path.join(d,e.name)):[path.join(d,e.name)]);
const files=walk(root).filter(f=>/\.(js|jsx|ts|tsx)$/.test(f));let errors=[];
for(const f of files){const rel=path.relative(root,f).replaceAll("\\","/"),s=fs.readFileSync(f,"utf8");
 if(/Access-Control-Allow-Origin["']?\s*:\s*["']\*/.test(s)&&/(backend_gateway|social-oauth|media-storage|security-control|accreditation-control)/.test(rel))errors.push(`${rel}: wildcard CORS in sensitive function`);
 if(rel.startsWith("src/")&&!rel.includes("supabase/functions")&&/SUPABASE_SERVICE_ROLE_KEY|PAYSTACK_SECRET_KEY|MAILTRAP_API_TOKEN|OPENAI_API_KEY/.test(s))errors.push(`${rel}: server secret name referenced in frontend`);
 if(s.includes("dangerouslySetInnerHTML") && rel!=="src/components/ui/chart.jsx"){
   const raw=[...s.matchAll(/dangerouslySetInnerHTML=\{\{[\s\S]{0,220}?__html:\s*([^}\n]+)/g)];
   for(const m of raw)if(!String(m[1]||"").includes("sanitizeHtml("))errors.push(`${rel}: unsanitized dangerouslySetInnerHTML`);
 }
 if(rel==="src/lib/permissionEngine.js"&&/MASTER_ADMIN_EMAILS\s*=\s*new Set\(\[[^\]]+\]/.test(s))errors.push(`${rel}: email-based admin bypass`);
}
const required=["platform_security_events","media_upload_sessions","match_result_revisions","game_accreditation_entitlements"];
const sql=walk(path.join(root,"supabase","migrations")).filter(f=>f.endsWith(".sql")).map(f=>fs.readFileSync(f,"utf8")).join("\n");
for(const t of required)if(!sql.includes(t))errors.push(`migration coverage missing: ${t}`);
if(errors.length){console.error("SECURITY AUDIT FAILED");for(const e of errors)console.error(" -",e);process.exit(1)}console.log("V45 security audit passed:",files.length,"source files checked");