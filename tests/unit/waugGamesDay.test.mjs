import {test} from 'node:test';import assert from 'node:assert/strict';import {gamesState} from '../../src/lib/waugProduction.js';
const game={start_date:'2026-10-02',end_date:'2026-10-12',competition_start_date:'2026-10-03',closing_date:'2026-10-11'};
// Arrival day is Games Day 1 (see tests/waug/presentation.test.mjs); the programme closes on the closing date, Lagos time.
test('Games day counts from arrival on Lagos dates and ends after the closing date',()=>{assert.equal(gamesState(game,new Date('2026-10-01T22:59:00Z')),'Starts in 1 day');assert.equal(gamesState(game,new Date('2026-10-01T23:00:00Z')),'Games Day 1');assert.equal(gamesState(game,new Date('2026-10-10T23:00:00Z')),'Games Day 10');assert.equal(gamesState(game,new Date('2026-10-11T23:00:00Z')),'Games completed');});
