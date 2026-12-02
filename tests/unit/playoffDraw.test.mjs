import test from 'node:test';
import assert from 'node:assert/strict';
import {createPlayoffPairs,validatePlayoffRules} from '../../src/lib/playoffDraw.js';
const oye={group_name:'Oye Campus',direct_qualifiers:2,playoff_rank_start:3,playoff_rank_end:8};
const ikole={group_name:'Ikole Campus',direct_qualifiers:1,playoff_rank_start:2,playoff_rank_end:5};
test('position pairing applies each campus eligibility range',()=>{
 assert.deepEqual(createPlayoffPairs(oye,'position'),[[3,8],[4,7],[5,6]]);
 assert.deepEqual(createPlayoffPairs(ikole,'position'),[[2,5],[3,4]]);
});
test('random pairing includes every eligible rank exactly once',()=>{
 for(let n=0;n<100;n++)assert.deepEqual(createPlayoffPairs(oye,'random').flat().sort(),[3,4,5,6,7,8]);
});
test('manual draws reject duplicate and ineligible ranks',()=>{
 assert.throws(()=>createPlayoffPairs(oye,'manual',[[3,4],[3,6],[7,8]]));
 assert.throws(()=>createPlayoffPairs(oye,'manual',[[1,4],[5,6],[7,8]]));
 assert.deepEqual(createPlayoffPairs(ikole,'manual',[[2,3],[4,5]]),[[2,3],[4,5]]);
});
test('direct qualifiers plus playoff winners must fill the next round',()=>{
 validatePlayoffRules({group_rules:[oye,ikole],knockout_field:8});
 assert.throws(()=>validatePlayoffRules({group_rules:[oye,ikole],knockout_field:16}));
 assert.throws(()=>validatePlayoffRules({group_rules:[{...oye,direct_qualifiers:3}],knockout_field:6}));
});
