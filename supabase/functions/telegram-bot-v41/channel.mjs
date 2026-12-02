export async function verifyChannel(tg, target) {
  const chat=await tg('getChat',{chat_id:target});
  if(!chat.ok || chat.result?.type!=='channel')throw new Error('That channel could not be found. Add the SKOR bot as a channel administrator first.');
  const me=await tg('getMe',{});
  if(!me.ok)throw new Error('Could not verify the SKOR bot.');
  const member=await tg('getChatMember',{chat_id:chat.result.id,user_id:me.result.id});
  if(!member.ok || member.result?.status!=='administrator' || member.result?.can_post_messages!==true)throw new Error('Give the SKOR bot administrator access with Post messages enabled, then try again.');
  return chat.result;
}
export async function saveChannel(db,tg,target,userId) {
  const chat=await verifyChannel(tg,target);
  const {error}=await db.from('telegram_channel_config').upsert({id:'main',chat_id:String(chat.id),title:chat.title||'SKOR Africa',username:chat.username||null,enabled:true,verified_at:new Date().toISOString(),connected_by:userId,last_error:null},{onConflict:'id'});
  if(error)throw error;
  return chat;
}
export async function channelCommand(db,m,tg,send) {
  const text=String(m.text||'').trim(),cmd=text.split(/\s+/)[0].toLowerCase();
  const session=(await db.from('telegram_sessions').select('state').eq('chat_id',m.chat.id).maybeSingle()).data;
  if(cmd!=='/channel' && session?.state!=='channel_connect')return false;
  if(['/menu','/cancel','/help'].includes(cmd))return false;
  if(m.chat.type && m.chat.type!=='private')return true;
  const linked=(await db.from('telegram_admins').select('user_id').eq('chat_id',m.chat.id).maybeSingle()).data;
  const role=linked?(await db.from('app_users').select('role').eq('id',linked.user_id).maybeSingle()).data?.role:null;
  if(!['admin','super_admin','superadmin'].includes(String(role||'').toLowerCase())) {
    await send(m.chat.id,'Channel connection is available to linked SKOR administrators. Connect your admin account through SKOR settings first.');return true;
  }
  const target=cmd==='/channel'?text.split(/\s+/)[1]:m.forward_origin?.type==='channel'?m.forward_origin.chat?.id:m.forward_from_chat?.type==='channel'?m.forward_from_chat.id:text;
  if(!target) {
    const {data:config}=await db.from('telegram_channel_config').select('title,enabled,verified_at,last_error').eq('id','main').maybeSingle();
    await db.from('telegram_sessions').upsert({chat_id:m.chat.id,state:'channel_connect',context:{},updated_at:new Date().toISOString()},{onConflict:'chat_id'});
    await send(m.chat.id,`<b>Channel delivery</b>\n\n${config?.enabled?'Connected: '+String(config.title||'SKOR channel').replace(/[<>&]/g,''): 'No verified channel connected.'}\n\nForward a post from the existing SKOR channel here, or send its @username or numeric ID. The bot must be a channel admin with Post messages enabled.\n\nUse /cancel to leave this step.`);return true;
  }
  if(!/^(@[a-zA-Z0-9_]{5,}|-100\d+)$/.test(String(target))) {
    await send(m.chat.id,'Forward a channel post, or enter a valid @channelusername or numeric channel ID. An invite link cannot identify a channel for the Bot API.');return true;
  }
  try {
    const chat=await saveChannel(db,tg,target,linked.user_id);
    await db.from('telegram_sessions').upsert({chat_id:m.chat.id,state:'idle',context:{},updated_at:new Date().toISOString()},{onConflict:'chat_id'});
    await send(m.chat.id,`Channel connected: ${String(chat.title||'SKOR Africa').replace(/[<>&]/g,'')}.\n\nNew kickoff, goal and full-time updates from published tournaments will post here automatically. No older matches will be replayed.`);
  }catch(error){await send(m.chat.id,String(error.message||'Could not connect the channel.').replace(/[<>&]/g,''));}
  return true;
}
