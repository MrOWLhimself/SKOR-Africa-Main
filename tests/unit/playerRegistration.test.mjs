import test from 'node:test';
import assert from 'node:assert/strict';
import { validatePlayerRegistration, registrationParameters, registrationIsOpen, completePlayerRegistration } from '../../src/lib/playerRegistration.js';
import { unclaimedPlayerAudience } from '../../src/lib/newsletterAudience.js';
import { safeAuthReturnPath } from '../../src/lib/authReturnPath.js';
const form={display_name:' Test Player ',email:' Player@Example.com ',position:'Midfielder',whatsapp:'+2348000000000',jersey_number:'0',photo_url:''};
test('email is required, shirt zero is preserved, and identity fields are never caller-selected',()=>{
 assert.throws(()=>validatePlayerRegistration({...form,email:''}),/email/);
 assert.throws(()=>validatePlayerRegistration({...form,jersey_number:'1.5'}),/shirt/);
 const payload=registrationParameters({id:'team',tournament_id:'cup'},{...form,user_id:'somebody-else',profile_id:'wrong',claimed_by_user_id:'wrong'});
 assert.equal(payload.p_jersey,0);assert.equal(payload.p_name,'Test Player');
 assert.deepEqual(Object.keys(payload).sort(),['p_team_id','p_tournament_id','p_name','p_position','p_phone','p_jersey','p_photo_url','p_nickname'].sort());
});
test('closed editions, global locks and expired reopen windows block registration',()=>{
 assert.equal(registrationIsOpen({player_registration_open:true},{status:'Open'}),true);
 assert.equal(registrationIsOpen({player_registration_open:true,player_registration_lock:'global_lock'},{status:'Open'}),false);
 assert.equal(registrationIsOpen({player_registration_lock:'open'},{status:'Ended'}),false);
 assert.equal(registrationIsOpen({player_registration_lock:'temporarily_reopened',player_reg_reopen_until:'2026-10-20T01:00:00Z'},{status:'Open'},Date.parse('2026-10-20T02:00:00Z')),false);
});
test('the uploaded photo is passed to the atomic profile/squad operation and errors propagate',async()=>{
 const calls=[];const photo={size:3,type:'image/png'};
 const result=await completePlayerRegistration({team:{id:'team',tournament_id:'cup'},form,photo,upload:async()=>({file_url:'https://uploads/player.png'}),db:{rpc:async(name,args)=>{calls.push({name,args});return {data:{profile_id:'profile',player_id:'squad'}}}}});
 assert.equal(calls[0].args.p_photo_url,'https://uploads/player.png');assert.equal(result.profile_id,'profile');
 await assert.rejects(()=>completePlayerRegistration({team:{id:'team'},form,db:{rpc:async()=>({error:new Error('Squad locked')})}}),/Squad locked/);
});
test('unclaimed audience separates missing contacts, normalizes and deduplicates emails, and never matches by name',()=>{
 const players=[{id:'linked',profile_id:'profile',player_email:'linked@example.test'},{id:'a',display_name:'One',player_email:' ONE@example.test '},{id:'b',player_email:'one@example.test'},{id:'missing',display_name:'Same Name'},{id:'invalid',player_email:'not-an-email'},{id:'orphan',profile_id:'deleted-profile',user_id:'owner'}];
 const result=unclaimedPlayerAudience(players,[{id:'profile',full_name:'Same Name'}],[{id:'owner',email:'owner@example.test',full_name:'Owner'}]);
 assert.equal(result.records.length,5);assert.equal(result.missingEmail.length,2);
 assert.deepEqual(result.recipients.map(r=>r.email),['one@example.test','owner@example.test']);
});
test('auth callbacks accept internal team links and reject external or backslash redirects',()=>{
 assert.equal(safeAuthReturnPath('/join/team?team=a'),'/join/team?team=a');
 for(const value of ['https://evil.test','//evil.test','/\\evil.test','/\nevil.test',null])assert.equal(safeAuthReturnPath(value),'/dashboard');
});


test('mobile photo drafts persist bytes and restore the original upload after reload', async()=>{
 const { encodeRegistrationDraft, decodeRegistrationDraft } = await import('../../src/lib/playerRegistration.js');
 const photo = new File([new Uint8Array([1,2,3,4])], 'player.png', {type:'image/png',lastModified:123});
 const saved = await encodeRegistrationDraft({form,photo,submitted:true});
 assert.equal(saved.photo,null);
 assert.ok(saved.photoBytes instanceof ArrayBuffer);
 const restored = decodeRegistrationDraft(structuredClone(saved));
 assert.equal(restored.photo.name,'player.png');
 assert.equal(restored.photo.type,'image/png');
 assert.equal(restored.photo.lastModified,123);
 assert.deepEqual(new Uint8Array(await restored.photo.arrayBuffer()),new Uint8Array([1,2,3,4]));
 assert.equal(restored.submitted,true);
 assert.deepEqual(decodeRegistrationDraft({form,photo}),{form,photo});
 assert.equal((await encodeRegistrationDraft({form,photo:null})).photo,null);
});

test('under-18 registrations need a parent or guardian, adults and blank optional dates do not', async()=>{
 const { ageFrom, validateAgeConsent, ageConsentParameters } = await import('../../src/lib/guardianConsent.js');
 const today=new Date('2026-11-30T12:00:00');
 assert.equal(ageFrom('2008-12-01',today),17);assert.equal(ageFrom('2008-11-30',today),18);assert.equal(ageFrom('',today),null);
 assert.throws(()=>validateAgeConsent({date_of_birth:''}),/date of birth/);
 assert.equal(validateAgeConsent({date_of_birth:''},{required:false}),null);
 assert.equal(validateAgeConsent({date_of_birth:'1999-01-01'},{today}),27);
 assert.throws(()=>validateAgeConsent({date_of_birth:'2012-05-05'},{today}),/guardian/);
 const kid={date_of_birth:'2012-05-05',guardian_name:' Mum ',guardian_phone:'0800',guardian_relationship:'Mother',consent_participation:false};
 assert.throws(()=>validateAgeConsent(kid,{today}),/agree/);
 assert.equal(validateAgeConsent({...kid,consent_participation:true},{today}),14);
 assert.equal(ageConsentParameters('tp',{...kid,consent_participation:true}).p_guardian.guardian_name,'Mum');
 assert.equal(ageConsentParameters('tp',{date_of_birth:'1990-01-01'}).p_guardian,null);
 assert.throws(()=>validatePlayerRegistration({...form,age_required:true}),/date of birth/);
});
test('consent is saved after the squad entry, and a consent failure does not undo the registration', async()=>{
 const calls=[];const kid={...form,date_of_birth:'2012-05-05',guardian_name:'Mum',guardian_phone:'0800',guardian_relationship:'Mother',consent_participation:true};
 const db={rpc:async(name,args)=>{calls.push(name);if(name==='skor_save_player_age_consent')return {error:new Error('nope')};return {data:{profile_id:'p',player_id:'tp'}};}};
 const result=await completePlayerRegistration({team:{id:'team',tournament_id:'cup'},form:kid,db});
 assert.deepEqual(calls,['register_my_team_player_v151','skor_save_player_age_consent']);assert.equal(result.player_id,'tp');assert.match(result.consent_error,/nope/);
});
