// Email is sent through Mailtrap only.
export function emailRequest(job,env) {
 if(env.MAILTRAP_API_TOKEN)return {url:'https://send.api.mailtrap.io/api/send',headers:{Authorization:`Bearer ${env.MAILTRAP_API_TOKEN}`,'Content-Type':'application/json'},body:{from:{email:env.MAILTRAP_FROM_EMAIL||'hello@skor.africa',name:'SKOR Africa'},to:[{email:job.recipient_email}],subject:job.subject,text:job.body,category:'sports_alerts',custom_variables:{communication_job_id:job.id}}};
 throw new Error('MAILTRAP_API_TOKEN is not configured');
}
export function followerAllows(f,kind,channel){
 if(f[`notify_${kind}`]===false)return false;
 // Push defaults on per follow (column default true); email and Telegram are opt-in per follow.
 if(channel==='push')return f.notify_push!==false;
 return f[channel==='telegram'?'notify_telegram':'notify_email']===true;
}
// Payload for a web push notification (shown by the service worker).
export function pushPayload(job){
 return JSON.stringify({title:job.subject||'SKOR Africa',body:String(job.body||'').slice(0,240),url:job.action_url||'/',tag:`skor-${String(job.event_key||job.id).slice(0,120)}`});
}
