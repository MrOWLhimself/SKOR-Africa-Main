import test from 'node:test';
import assert from 'node:assert/strict';
import {sportPublicPresentation as page,publishedScore} from '../../src/lib/sportPublicPresentation.js';
test('all WAUG sports select the appropriate public family without a football fallback',()=>{
 const families={Football:'football',Basketball:'team',Volleyball:'team',Hockey:'team',Handball:'team',Cricket:'cricket',Tennis:'racket',Badminton:'racket','Table Tennis':'racket',Squash:'racket',Chess:'board',Scrabble:'board',Esports:'esports',Swimming:'performance',Judo:'combat',Taekwondo:'combat',Athletics:'performance'};
 for(const [sport,family] of Object.entries(families)){assert.equal(page(sport).family,family);assert.equal(page(sport).football,sport==='Football');}
 assert.equal(page(undefined).family,'general');assert.equal(page('new sport').football,false);
});
test('sport aliases and labels never make a race or racket event a football league',()=>{
 assert.equal(page('Table-Tennis').family,'racket');assert.equal(page('SWIMMING').programme,'Events and heats');assert.equal(page('Judo').unit,'Bout');assert.equal(page('Chess').programme,'Round pairings');assert.equal(page('Volleyball').focus,'Sets and set scores');
});
test('unplayed placeholders do not publish scores, recorded zero scores remain valid',()=>{
 assert.equal(publishedScore({status:'Scheduled',home_score:0,away_score:0}),false);
 assert.equal(publishedScore({status:'Completed',home_score:0,away_score:0}),true);
 assert.equal(publishedScore({status:'Live',home_score:null,away_score:2}),false);
});
