import{readFile}from'node:fs/promises';import{transform}from'esbuild';import vm from'node:vm';import assert from'node:assert/strict';
const source=await readFile('supabase/functions/player-profile-control-v39/index.ts','utf8');
const js=(await transform(source.replace(/^import[^\n]+\n/,''),{loader:'ts',target:'es2022'})).code;
async function call(role,metadata={},email='other@example.test'){
 let handler,reads=[];
 const user={id:'test-account',email,user_metadata:metadata};
 const db={from(table){reads.push(table);const q={select(){return q},eq(){return q},order(){return q},maybeSingle:async()=>({data:{role},error:null}),then(resolve){return Promise.resolve({data:[],error:null}).then(resolve)}};return q}};
 vm.runInNewContext(js,{Deno:{env:{get:()=>''},serve(fn){handler=fn}},createClient:(_url,_key,options)=>options?{auth:{getUser:async()=>({data:{user}})}}:db,Response});
 const response=await handler({method:'POST',headers:{get:()=>''},json:async()=>({action:'claim_queue'})});
 return{status:response.status,body:await response.json(),reads};
}
assert.equal((await call('super_admin')).status,200);
assert.equal((await call('admin')).status,200);
const denied=await call('user',{role:'super_admin'});
assert.equal(denied.status,403);assert.deepEqual(denied.reads,['app_users']);
assert.equal((await call('user',{},'toyosolaamuludun@gmail.com')).status,403);
assert.equal((await call(null,{role:'admin'})).status,403);
console.log('PASS: profile claim queue accepts server admin roles, rejects metadata and email spoofing, and stops before reading claims for non-admins.');
