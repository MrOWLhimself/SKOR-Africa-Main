const fieldBySource = {tournament:'tournament_id',competition:'competition_id',game:'game_id'};
export function followScope(record) {
  if(record?.visibility !== 'public' || !record.discovery_enabled) throw new Error('This competition is not publicly available.');
  const field = fieldBySource[record.source_type];
  if(!field || !record.source_id) throw new Error('This source does not have SKOR alerts yet.');
  return {field,id:record.source_id};
}
export async function followCompetition(db, chat, record) {
  const {field,id} = followScope(record);
  const table = {tournament_id:'tournaments',competition_id:'competitions',game_id:'multi_sport_games'}[field];
  const {data:source,error:sourceError} = await db.from(table).select('id,is_public,status').eq('id',id).maybeSingle();
  if(sourceError) throw sourceError;
  if(!source?.is_public || ['draft','cancelled','canceled'].includes(String(source.status).toLowerCase())) throw new Error('This competition has not been published.');
  const {data:existing,error} = await db.from('telegram_subscribers').select('id').eq('chat_id',chat).eq(field,id).limit(1);
  if(error) throw error;
  if(existing?.length) {
    if(field==='game_id') await ensureGamesAudience(db,chat,id);
    return {created:false,field,id};
  }
  const {error:insertError} = await db.from('telegram_subscribers').insert({chat_id:chat,[field]:id,updated_at:new Date().toISOString()});
  if(insertError && insertError.code !== '23505') throw insertError;
  if(field==='game_id') await ensureGamesAudience(db,chat,id);
  return {created:!insertError,field,id};
}
export function competitionDestination(record) {
  if(record.source_type==='game') return record.slug==='waug-2026' ? '/waug2026' : record.slug==='gatig-2026' ? '/gatig' : `/games/${encodeURIComponent(record.slug)}`;
  return `/competition/${encodeURIComponent(record.slug)}`;
}

async function ensureGamesAudience(db,chat,gameId) {
  // Native Games announcements use this existing audience; canonical match alerts use telegram_subscribers.
  const {data,error}=await db.from('game_notification_subscribers').select('id').eq('chat_id',chat).eq('game_id',gameId).is('sport_id',null).is('institution_id',null).is('athlete_id',null).limit(1);
  if(error) throw error;
  if(data?.length) return;
  const {error:failure}=await db.from('game_notification_subscribers').insert({chat_id:chat,game_id:gameId,updated_at:new Date().toISOString()});
  if(failure && failure.code!=='23505') throw failure;
}
