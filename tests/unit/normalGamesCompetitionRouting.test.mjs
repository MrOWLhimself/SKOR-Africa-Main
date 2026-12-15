import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('Games competitions retain normal public and organiser routes',()=>{
 const portal=readFileSync(new URL('../../src/pages/UniversalCompetitionPortalV33.jsx',import.meta.url),'utf8');
 const app=readFileSync(new URL('../../src/App.jsx',import.meta.url),'utf8');
 assert.doesNotMatch(portal,/waugService\.contextRoute|waugRoute|setWaugRoute/);
 assert.doesNotMatch(app,/<WaugOrganizerWorkspace/);
 assert.match(app,/element=\{<CompetitionDashboard \/>\}/);
 assert.match(app,/element=\{<TournamentDashboard \/>\}/);
});

test('Every match route uses the shared centre, including Games links',()=>{
 const matchDay=readFileSync(new URL('../../src/pages/MatchDay.jsx',import.meta.url),'utf8');
 assert.doesNotMatch(matchDay,/WaugMatchCentre/);
 assert.match(matchDay,/return <LegacyMatchDay[ />]/);
 assert.match(matchDay,/!isFootball \? <SharedSportMatchPanel/);
});
