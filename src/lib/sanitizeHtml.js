const ALLOWED_TAGS=new Set(["p","br","strong","b","em","i","u","s","blockquote","ul","ol","li","h2","h3","h4","a","img","figure","figcaption","span"]);
const DROP_CONTENT=new Set(["script","style","iframe","object","embed","form","input","button","textarea","select","option","svg","math","template"]);
const SAFE_ATTR={a:new Set(["href","title","target","rel"]),img:new Set(["src","alt","title","width","height","loading"]),span:new Set(["class"]),p:new Set(["class"]),figure:new Set(["class"]),figcaption:new Set(["class"])};
function safeUrl(v){try{const u=new URL(v,window.location.origin);return["http:","https:"].includes(u.protocol)}catch{return false}}
export function sanitizeHtml(html=""){
 if(typeof window==="undefined"||typeof DOMParser==="undefined")return String(html).replace(/<[^>]*>/g,"");
 const doc=new DOMParser().parseFromString(String(html),"text/html");
 const walk=node=>{for(const child of [...node.children]){const tag=child.tagName.toLowerCase();if(DROP_CONTENT.has(tag)){child.remove();continue}if(!ALLOWED_TAGS.has(tag)){child.replaceWith(...child.childNodes);continue}
  for(const a of [...child.attributes]){const n=a.name.toLowerCase();if(n.startsWith("on")||n==="style"||!(SAFE_ATTR[tag]?.has(n))){child.removeAttribute(a.name);continue}if(["href","src"].includes(n)&&!safeUrl(a.value)){child.removeAttribute(a.name)}}
  if(tag==="a"){child.setAttribute("rel","noopener noreferrer");if(child.getAttribute("target")!=="_blank")child.removeAttribute("target")}
  if(tag==="img"){child.setAttribute("loading","lazy")}
  walk(child)}};
 walk(doc.body);return doc.body.innerHTML;
}
export function escapeHtml(value=""){return String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"}[c]))}
