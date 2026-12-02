import fs from 'node:fs';
import assert from 'node:assert/strict';
const source = fs.readFileSync(new URL('../src/functions/migrateTournamentToCompetitionSeason.js',import.meta.url),'utf8')
  .replace(/^import .*createClientFromRequest.*;\r?\n/m,'');
async function run({linkedSeason=null,failLink=false}={}) {
  let handler;
  const writes=[];
  const competition={id:'cup',name:'Example Cup',slug:'example',current_season_id:'current'};
  const tournament={id:'second',competition_id:'cup',season_id:linkedSeason?.id,name:'Example Cup',sport:'Football',status:'Draft'};
  const oldSeason={id:'old',competition_id:'cup',tournament_id:'first',year:2026};
  const entity=name=>({
    filter:async filter=>{
      if(name==='Tournament') return [tournament];
      if(name==='Competition') return [competition];
      if(name==='Season') {
        if(filter.id) return linkedSeason ? [linkedSeason]:[];
        if(filter.tournament_id) return [];
        return [oldSeason];
      }
      return [];
    },
    create:async payload=>{writes.push({name,action:'create',payload});return {id:'new',...payload};},
    update:async(id,payload)=>{
      writes.push({name,action:'update',id,payload});
      if(name==='Tournament'&&failLink) throw new Error('Link update rejected');
      return {...(name==='Competition'?competition:{}),id,...payload};
    },
  });
  const entities=new Proxy({}, {get:(_,key)=>entity(key)});
  const client={auth:{me:async()=>({id:'admin',role:'admin'})},asServiceRole:{entities}};
  new Function('Deno','createClientFromRequest',source)({serve:fn=>{handler=fn;}},()=>client);
  const response=await handler({json:async()=>({tournament_id:'second',season_year:2026})});
  return {response,body:await response.json(),writes};
}
const created=await run();
assert.equal(created.response.status,200);
assert.equal(created.writes.filter(w=>w.name==='Season'&&w.action==='create').length,1);
assert.equal(created.writes.some(w=>w.name==='Season'&&w.id==='old'),false);
assert.equal(created.writes.find(w=>w.name==='Competition'&&'current_season_id' in w.payload).payload.current_season_id,'current');
console.log('PASS same-year migration creates a separate edition and preserves the current season');
const conflict=await run({linkedSeason:{id:'old',competition_id:'cup',tournament_id:'first'}});
assert.equal(conflict.response.status,500);assert.match(conflict.body.error,/Refusing to overwrite/);
assert.equal(conflict.writes.some(w=>w.name==='Season'),false);
console.log('PASS conflicting explicit season link is rejected before edition writes');
const failed=await run({failLink:true});
assert.equal(failed.response.status,500);assert.match(failed.body.error,/Link update rejected/);
console.log('PASS reverse-link failure is reported instead of returning success');
