import test from 'node:test';
import assert from 'node:assert/strict';
import { playerContact, claimedPlayerAudience, subscribedAudience } from '../../src/lib/newsletterAudience.js';
test('contact uses linked registration field and never unrelated names', () => {
 assert.equal(playerContact({id:'a'},[{profile_id:'a',player_email:' A@Example.com '}]).email,'a@example.com');
 assert.equal(playerContact({id:'a',full_name:'Same'},[{profile_id:'b',display_name:'Same',player_email:'b@example.com'}]).email,'');
});
test('account fallback is by user ID, not agent or name', () => {
 assert.equal(playerContact({id:'a',user_id:'u',agent_email:'agent@example.com'},[],[{id:'u',email:'u@example.com'}]).email,'u@example.com');
 assert.equal(playerContact({id:'a',agent_email:'agent@example.com'}).email,'');
});
test('profiles with registration emails are included and duplicates removed', () => {
 assert.equal(claimedPlayerAudience([{id:'a'},{id:'b'}],[{profile_id:'a',player_email:'A@example.com'},{profile_id:'b',player_email:'a@example.com'}]).length,1);
});
test('newsletter requires active subscription and honours preferences', () => {
 const recipients=[{email:'A@example.com'},{email:'b@example.com'},{email:'c@example.com'}];
 const subs=[{email:'a@example.com',status:'Active'},{email:'b@example.com',status:'Active'}];
 assert.deepEqual(subscribedAudience(recipients,subs,[{email:'b@example.com',newsletters:false}]),[{email:'a@example.com'}]);
});
