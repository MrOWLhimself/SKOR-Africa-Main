const preferences = {goal:'alert_goals',kickoff:'alert_kickoff',full_time:'alert_full_time',fulltime:'alert_full_time',reminder:'alert_reminders',standings:'alert_standings'};
export function deliveryRecipients(rows, type) {
  const flag = preferences[type];
  // Deduplicate across competition/tournament/team scopes after applying each subscription's preferences.
  return [...new Map(rows.filter(row=>!flag || row[flag] !== false).map(row=>[String(row.chat_id),{telegram_chat_id:row.chat_id,name:row.chat_username}])).values()];
}
export async function matchSubscriptionScope(client, input) {
  let tournamentId=input.tournament_id || null,competitionId=null,gameIds=[];
  if(input.match_id) {
    const {data,error}=await client.from('matches').select('tournament_id,competition_id').eq('id',input.match_id).maybeSingle();
    if(error) throw error;
    tournamentId=data?.tournament_id || tournamentId;
    competitionId=data?.competition_id || null;
  }
  if(tournamentId) {
    const {data,error}=await client.from('tournaments').select('competition_id').eq('id',tournamentId).maybeSingle();
    if(error) throw error;
    competitionId=data?.competition_id || competitionId;
    const responses = await Promise.all([
      client.from('game_sports').select('game_id').eq('tournament_id',tournamentId),
      client.from('game_sport_competition_links').select('game_sport_id').eq('tournament_id',tournamentId).eq('status','active'),
    ]);
    for(const response of responses) if(response.error) throw response.error;
    gameIds=(responses[0].data || []).map(row=>row.game_id);
    const sportIds=(responses[1].data || []).map(row=>row.game_sport_id);
    if(sportIds.length) {
      const {data,error}=await client.from('game_sports').select('game_id').in('id',sportIds);
      if(error) throw error;
      gameIds.push(...(data || []).map(row=>row.game_id));
    }
  }
  return {tournamentId,competitionId,gameIds:[...new Set(gameIds.filter(Boolean))]};
}
