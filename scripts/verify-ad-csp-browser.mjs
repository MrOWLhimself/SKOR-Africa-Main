import { chromium } from 'playwright-core';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const html=await fs.readFile('dist/index.html','utf8');
const policy=html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1];
const config=JSON.parse(await fs.readFile('vercel.json','utf8'));
assert.equal(config.headers[0].headers.find(h=>h.key==='Content-Security-Policy').value.replace(" frame-ancestors 'self';",''),policy);
const b=await chromium.launch({executablePath:process.env.WAUG_BROWSER_EXECUTABLE,headless:true,args:['--no-sandbox','--no-zygote','--disable-gpu','--use-gl=disabled','--disable-software-rasterizer']});
try {
 const page=await b.newPage();
 await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.hostname==='csp.local')return r.fulfill({contentType:'text/html',body:`<html><head><meta http-equiv="Content-Security-Policy" content="${policy}"></head><body><script>window.executed=[];window.blocked=[];window.googleFrameReady=false;window.blockedFrames=[];document.addEventListener('securitypolicyviolation',e=>{if(e.effectiveDirective==='frame-src')window.blockedFrames.push(e.blockedURI);});window.addEventListener('message',e=>{if(e.origin==='https://www.google.com'&&e.data==='frame-ready')window.googleFrameReady=true;});document.addEventListener('securitypolicyviolation',e=>window.blocked.push(e.blockedURI));</script><script src="https://ep2.adtrafficquality.google/sodar/sodar2.js"></script><script src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js"></script><script src="https://unapproved.invalid/probe.js"></script><iframe title="Google ad check" src="https://www.google.com/ad-check"></iframe><iframe title="Unapproved frame" src="https://unapproved.invalid/frame"></iframe></body></html>`});if(u.hostname==='www.google.com')return r.fulfill({contentType:'text/html',body:'<html><body><script>parent.postMessage("frame-ready","*");</script></body></html>'});return r.fulfill({contentType:'application/javascript',body:`window.executed.push(${JSON.stringify(u.hostname)});`});});
 await page.goto('https://csp.local');
 await page.waitForFunction(()=>window.googleFrameReady);
 const state=await page.evaluate(()=>({executed:window.executed,blocked:window.blocked,googleFrameReady:window.googleFrameReady,blockedFrames:window.blockedFrames}));
 assert.equal(state.googleFrameReady,true);
 assert.ok(state.blockedFrames.some(x=>x.includes('unapproved.invalid')));
 assert.ok(state.executed.includes('ep2.adtrafficquality.google'));
 assert.ok(state.executed.includes('pagead2.googlesyndication.com'));
 assert.ok(!state.executed.includes('unapproved.invalid'));
 assert.ok(state.blocked.some(x=>x.includes('unapproved.invalid')));
 const pwa=await fs.readFile('src/hooks/usePWAInstall.jsx','utf8');assert.ok(pwa.includes('await prompt.prompt()'));
 console.log('PASS: reported Google script, AdSense loader and Google ad-check frame allowed; unrelated script and frame blocked; hosting and page CSP aligned. PWA click invokes prompt (source check only).');
} finally {await b.close();}
