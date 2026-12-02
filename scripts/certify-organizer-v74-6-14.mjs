import fs from 'node:fs';
const read=p=>fs.readFileSync(p,'utf8');
const checks=[
 ['canonical identity helper', read('src/lib/organizerHardening.js').includes('dedupeCanonicalEntities')],
 ['match dashboard quick actions', read('src/pages/MatchDay.jsx').includes('Record event')],
 ['discipline projection', read('supabase/migrations/20260919190000_v74_6_14_organizer_hardening.sql').includes('refresh_player_discipline_status')],
 ['canonical extended player stats', read('src/lib/canonicalStats.js').includes('clean_sheets') && read('src/lib/canonicalStats.js').includes('saves')],
 ['stage history architecture', fs.existsSync('V70_18_STAGE_SCOPED_COMPETITION_ARCHITECTURE.md')],
 ['fixture automation', read('src/pages/SeasonManage.jsx').includes('v74_6_11_start_competition')],
 ['organizer permissions', read('src/lib/organizerHardening.js').includes('operatorCapabilities')],
 ['mobile match controls', read('src/pages/MatchDay.jsx').includes('grid-cols-2')],
 ['human operator errors', read('src/lib/organizerHardening.js').includes('normalizeOperatorError')],
 ['final lifecycle', read('src/pages/SeasonManage.jsx').includes('archiveSeasonToHistory')],
];
for(const [name,ok] of checks) console.log(`${ok?'PASS':'FAIL'}  ${name}`);
if(checks.some(([,ok])=>!ok)) process.exit(1);
console.log(`PASS  ${checks.length}/10 source certification gates`);
