import test from 'node:test';
import assert from 'node:assert/strict';
import {matchEventHalf} from '../../src/lib/matchEventPeriods.js';
test('configured duration corrects stale first-half grouping',()=>{
 assert.equal(matchEventHalf({minute:36,period:'FIRST_HALF'},{period_duration_minutes:25}),'second');
 assert.equal(matchEventHalf({minute:36},{period_duration_minutes:45}),'first');
 assert.equal(matchEventHalf({minute:27,period:'FIRST_HALF',stoppage_time:2},{period_duration_minutes:25}),'first');
 assert.equal(matchEventHalf({minute:25,period:'SECOND_HALF'},{period_duration_minutes:25}),'second');
});
