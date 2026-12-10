import test from 'node:test';
import assert from 'node:assert/strict';
import {parseTeamList} from '../../src/lib/teamListImport.js';
test('parses CSV quoting, BOM, CRLF, optional fields and number zero',()=>{
 const rows=parseTeamList('\uFEFFName,Position,Shirt number,Phone\r\n"Samuel, Junior",Goalkeeper,0,08012345678\r\nEmmanuel Simon,Defender,20,');
 assert.equal(rows.length,2);assert.equal(rows[0].display_name,'Samuel, Junior');assert.equal(rows[0].jersey_number,0);assert.deepEqual(rows.map(r=>r.errors),[[],[]]);
});
test('flags repeated names, repeated numbers and invalid jersey values',()=>{
 const rows=parseTeamList('Samuel,GK,01\nsamuel,GK,1\nEmmanuel,RB,-2');
 assert.ok(rows[1].errors.includes('Repeated name in this list'));assert.ok(rows[1].errors.includes('Repeated shirt number'));assert.ok(rows[2].errors.length);
});
test('handles spreadsheet paste and rejects malformed or oversized lists',()=>{
 assert.equal(parseTeamList('John\tForward\t9')[0].jersey_number,9);
 assert.throws(()=>parseTeamList('"John'),/closing quote/);assert.throws(()=>parseTeamList(''),/at least/);assert.throws(()=>parseTeamList(Array(101).fill('Player').join('\n')),/100/);
});
test('optional fifth column records where a player moved from',()=>{
 const rows=parseTeamList('Adeyemi Favour,Midfielder,,,Civil Engineering\nDare Usman,Defender');
 assert.equal(rows[0].moved_from,'Civil Engineering');assert.equal(rows[1].moved_from,'');assert.deepEqual(rows.map(r=>r.errors),[[],[]]);
 assert.ok(parseTeamList('A,B,1,,X,extra')[0].errors.some(e=>/five columns/.test(e)));
});
