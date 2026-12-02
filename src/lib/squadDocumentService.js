import {supabase} from '@/lib/supabase';
import {buildTeamPlayerListPdf} from './squadDocuments';
import {fileSlug} from './fileDownload';

// Builds the team player-list PDF.
// When the caller already has the squad on screen (organiser dashboard), pass it as `players` so the PDF
// matches exactly what the organiser sees. Otherwise the squad is read from tournament_players.
export async function exportTeamPlayerList({teamId,tournamentId,teamName,tournamentName,players:given}){
 const teamResult=teamId?await supabase.from('teams').select('id,name,tournament_id').eq('id',teamId).maybeSingle():{data:null};
 const team=teamResult.data||{id:teamId,name:teamName||'Team',tournament_id:tournamentId||null};
 if(teamName&&!team.name)team.name=teamName;
 const scope=tournamentId||team.tournament_id||null;
 let tournament={id:scope,name:tournamentName||''};
 if(scope&&!tournamentName){const t=await supabase.from('tournaments').select('id,name').eq('id',scope).maybeSingle();if(t.data)tournament=t.data;}
 let players=Array.isArray(given)?given:null;
 if(!players){
  if(!teamId)throw new Error('This registration has no team yet. Approve it to create the squad, then download.');
  players=[];
  for(let offset=0;;offset+=500){
   let q=supabase.from('tournament_players').select('id,display_name,position,jersey_number,status,registration_status,transferred_out_at').eq('team_id',teamId);
   if(scope)q=q.eq('tournament_id',scope);
   const {data,error}=await q.order('id').range(offset,offset+499);
   if(error)throw error;players.push(...(data||[]));
   if(!data||data.length<500)break;
   if(offset>20000)throw new Error('This squad is too large to export. Contact support.');
  }
 }
 return {pdf:await buildTeamPlayerListPdf({team,tournament,players}),filename:`${fileSlug(team.name,'team')}-player-list.pdf`};
}
