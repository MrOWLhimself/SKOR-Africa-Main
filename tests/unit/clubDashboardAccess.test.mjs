import test from 'node:test';
import assert from 'node:assert/strict';
import { clubCompetitionEntries } from '../../src/lib/clubCompetitionEntries.js';
import { getClubAccess } from '../../src/lib/permissionEngine.js';
test('team entries remain visible without registrations and are deduplicated', () => {
 const team={id:'t',club_id:'c',tournament_id:'edition',registration_status:'Confirmed'};
 assert.equal(clubCompetitionEntries([team],[])[0].source_team_entry,true);
 assert.equal(clubCompetitionEntries([team],[{id:'r',team_id:'t',tournament_id:'edition'}]).length,1);
});
test('claims are scoped to the selected club and empty identity is not ownership',()=>{
 assert.equal(getClubAccess({user:{email:'a@b'},club:{id:'c'},claimRows:[{club_id:'other',claimant_email:'a@b',status:'approved',role:'manager'}]}).canManage,false);
 assert.equal(getClubAccess({user:{},club:{id:'c'}}).isOwner,false);
 assert.equal(getClubAccess({user:{email:'a@b'},club:{id:'c'},claimRows:[{club_id:'c',claimant_email:'a@b',status:'approved',role:'manager'}]}).can('manage_lineup'),true);
});
