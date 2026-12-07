import test from 'node:test';
import assert from 'node:assert/strict';
import {matchEventHalf} from '../../src/lib/matchEventPeriods.js';
for (const [name,event,match,expected] of [
 ['late card at 20 during second half',{minute:20,period:'SECOND_HALF'}, {},'first'],
 ['shortened half late entry',{minute:20,period:'SECOND_HALF'}, {period_duration_minutes:25},'first'],
 ['shortened second half',{minute:30,period:'SECOND_HALF'}, {period_duration_minutes:25},'second'],
 ['ordinary second half',{minute:70,period:'SECOND_HALF'}, {},'second'],
 ['first half stoppage time',{minute:47,period:'FIRST_HALF'}, {},'first'],
 ['explicit 45 plus 2',{minute:45,period:'FIRST_HALF',metadata:{stoppage_time:2}}, {},'first'],
 ['second half kickoff boundary',{minute:45,period:'SECOND_HALF',event_type:'second_half_start'}, {},'second'],
 ['extra time',{minute:100,period:'EXTRA_TIME_FIRST_HALF'}, {},'second'],
 ['missing period uses configured time',{minute:26}, {period_duration_minutes:25},'second'],
]) test(name,()=>assert.equal(matchEventHalf(event,match),expected));
