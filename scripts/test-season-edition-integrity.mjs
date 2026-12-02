import fs from 'node:fs';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
const { PGlite } = await import(process.env.PGLITE_MODULE ? pathToFileURL(process.env.PGLITE_MODULE).href : '@electric-sql/pglite');
const db = new PGlite();
const root = new URL('../', import.meta.url);
const read = p => fs.readFileSync(new URL(p, root),'utf8');
await db.exec(read('tests/season-edition-schema.sql'));
await db.exec(read('supabase/migrations/20260924150626_season_edition_integrity.sql'));
await db.exec(`set role authenticated; set request.jwt.claim.sub='00000000-0000-0000-0000-000000000001';`);
const details = {name:'Season 2026',year:2026,tournament_type:'League',max_teams:16,draw_points:0};
const stages = [{name:'League',slug:'league',stage_type:'league',format:'League',order_index:0,is_active:true}];
const id = n => `00000000-0000-0000-0000-${String(n).padStart(12,'0')}`;
const create = (n, opts={}) => db.query('select create_competition_season_v1($1,$2,$3,$4,$5) result',
  [opts.competition || 'cup',id(n),JSON.stringify({...details,...opts.details}),JSON.stringify(opts.stages || stages),opts.invites || []]);
const count = async table => Number((await db.query(`select count(*) n from ${table}`)).rows[0].n);
const advance = (n, from, to) => db.query('select advance_competition_season_v1($1,$2,$3)',[`season-${id(n)}`,from,to]);
let passed=0;
async function test(name, fn) { await fn(); passed++; console.log(`PASS ${name}`); }
await test('creation sets all reciprocal links and keeps the edition label',async()=>{
  await create(1);
  const {rows:[r]}=await db.query(`select s.name,s.draw_points,s.id,t.season_id,t.id tid,s.tournament_id,c.current_season_id
    from seasons s join tournaments t on t.id=s.tournament_id join competitions c on c.id=s.competition_id`);
  assert.equal(r.name,'Season 2026'); assert.equal(r.draw_points,0);
  assert.equal(r.id,r.season_id); assert.equal(r.tid,r.tournament_id); assert.equal(r.current_season_id,r.id);
});
await test('repeated request returns the same edition without duplicate stages',async()=>{
  const {rows:[r]}=await create(1); assert.equal(r.result.reused,true);
  assert.equal(await count('seasons'),1); assert.equal(await count('competition_stages'),1);
});
await test('multiple same-year editions remain distinct',async()=>{await create(2);assert.equal(await count('seasons'),2);});
await test('engine failure rolls back tournament creation',async()=>{
  await db.exec("set test.fail_engine='yes'");
  await assert.rejects(create(3),/Engine unavailable/);
  await db.exec("set test.fail_engine='no'");
  assert.equal(await count('tournaments'),2);
});
await test('stage failure rolls back season, tournament and current-season pointer',async()=>{
  await assert.rejects(create(3,{stages:[...stages,...stages]}),/duplicate key/);
  assert.equal(await count('seasons'),2);assert.equal(await count('tournaments'),2);
  const {rows:[c]}=await db.query("select current_season_id from competitions where id='cup'");
  assert.equal(c.current_season_id,`season-${id(2)}`);
});
await test('failed creation can retry successfully with the same request ID',async()=>{await create(3);assert.equal(await count('seasons'),3);});
await test('status advances atomically through Open, Live and Ended',async()=>{
  for(const [from,to] of [['Draft','Open'],['Open','Live'],['Live','Ended']]) {
    await advance(1,from,to);
    const {rows:[r]}=await db.query('select s.status ss,t.status ts,s.name from seasons s join tournaments t on t.id=s.tournament_id where s.id=$1',[`season-${id(1)}`]);
    assert.equal(r.ss,to);assert.equal(r.ts,to);assert.equal(r.name,'Season 2026');
  }
});
await test('completed editions cannot restart',async()=>{await assert.rejects(advance(1,'Ended','Open'),/Invalid season lifecycle/);});
await test('stale requests cannot overwrite a newer status',async()=>{await assert.rejects(advance(2,'Open','Live'),/status changed/);});
await test('lifecycle steps cannot be skipped',async()=>{await assert.rejects(advance(2,'Draft','Live'),/Invalid season lifecycle/);});
await test('tournament name updates do not overwrite the season label',async()=>{
  await db.query('update tournaments set name=$1 where id=$2',['New tournament title',`tournament-${id(2)}`]);
  assert.equal((await db.query('select name from seasons where id=$1',[`season-${id(2)}`])).rows[0].name,'Season 2026');
});
await test('foreign competition creation is rejected',async()=>{await assert.rejects(create(4,{competition:'other'}),/manager access/);});
await test('unknown team invitation rolls back the entire edition',async()=>{
  await assert.rejects(create(4,{invites:['missing-team']}),/Invited team/);assert.equal(await count('seasons'),3);
});
await test('reinvites create one team and membership even with repeated source IDs',async()=>{
  await db.query(`insert into teams(id,tournament_id,competition_id,name) values ('old-team',$1,'cup','A Team')`,[`tournament-${id(1)}`]);
  await create(4,{invites:['old-team','old-team']});
  assert.equal(await count('season_clubs'),1);assert.equal(await count('teams'),2);
  await create(4,{invites:['old-team']});assert.equal(await count('season_clubs'),1);
});
await test('cross-competition links block status advancement',async()=>{
  await db.exec('reset role');await db.query('update tournaments set competition_id=$1 where id=$2',['other',`tournament-${id(2)}`]);
  // The original projection also copies competition_id, so restore just the season to simulate corruption.
  await db.query('update seasons set competition_id=$1 where id=$2',['cup',`season-${id(2)}`]);
  await db.exec('set role authenticated');await assert.rejects(advance(2,'Draft','Open'),/linked tournament|links disagree/);
  // Also test the explicit parent check when the user can manage both competitions.
  await db.exec("reset role; update competitions set created_by='00000000-0000-0000-0000-000000000001' where id='other'; set role authenticated;");
  await assert.rejects(advance(2,'Draft','Open'),/links disagree/);
});
await test('anonymous role cannot execute mutation RPCs',async()=>{
  await db.exec('reset role; set role anon;');
  await assert.rejects(create(5),/permission denied/);await assert.rejects(advance(3,'Draft','Open'),/permission denied/);
});
await db.close();
console.log(`${passed} PostgreSQL regression checks passed (isolated schema; sport-engine stub).`);
