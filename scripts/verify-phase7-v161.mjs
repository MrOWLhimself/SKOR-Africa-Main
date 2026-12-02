import assert from 'node:assert/strict';
import {emailRequest,followerAllows} from '../supabase/functions/skor-communications-worker/delivery.mjs';
const job={id:'test',recipient_email:'test@example.com',subject:'Test',body:'Body'};
assert.match(emailRequest(job,{MAILTRAP_API_TOKEN:'test'}).url,/mailtrap/);
assert.throws(()=>emailRequest(job,{RESEND_API_KEY:'test'}),/MAILTRAP_API_TOKEN is not configured/); // Resend is no longer used
assert.throws(()=>emailRequest(job,{}),/not configured/);
assert.equal(followerAllows({notify_email:true,notify_live:false},'live','email'),false);
assert.equal(followerAllows({notify_email:false,notify_live:true},'live','email'),false);
assert.equal(followerAllows({notify_email:true,notify_live:true},'live','email'),true);
console.log('Phase 7 provider and preference checks passed');
