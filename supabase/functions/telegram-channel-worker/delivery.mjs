const escape=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
export function channelPayload(job) {
 const url=String(job.target_url||'');
 if(!url.startsWith('https://skor.africa/'))throw new Error('Invalid SKOR match link');
 return {chat_id:job.chat_id,text:`<b>SKOR AFRICA | ${escape(job.title)}</b>\n\n${escape(job.message)}`,parse_mode:'HTML',disable_web_page_preview:true,reply_markup:{inline_keyboard:[[{text:'Match centre',url}]]}};
}
export function deliveryFailure(error,attempts,now=Date.now()) {
 const permanent=[400,401,403].includes(error.code);
 const retry=Number(error.retry_after)||Math.min(3600,30*2**Math.max(0,attempts-1));
 return {status:permanent||attempts>=5?'failed':'pending',locked_at:null,error:String(error.message||error).slice(0,500),due_at:new Date(now+retry*1000).toISOString()};
}
