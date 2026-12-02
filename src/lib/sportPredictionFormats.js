export const predictionFormats={winner:'Winner',exact_score:'Exact score',set_score:'Set score',podium:'Podium',qualifiers:'Qualifiers',innings_score:'Cricket innings'};
export function validateSportPick(event,format,pick){
 const ids=new Set((event.participants||[]).map(p=>p.id));
 if(!event.capabilities?.formats?.includes(format))return 'Choose an available format.';
 if(format==='winner')return ids.has(pick.winner)||(pick.winner==='draw'&&event.capabilities.draw_allowed)?null:'Choose a participant.';
 if(['podium','qualifiers'].includes(format)){const required=format==='podium'?3:Number(event.qualifier_count);return pick.participants?.length===required&&new Set(pick.participants).size===required&&pick.participants.every(id=>ids.has(id))?null:`Choose ${required} different participants.`;}
 const whole=value=>Number.isInteger(Number(value))&&String(value).trim()!==''&&Number(value)>=0&&Number(value)<=9999;
 if(format==='innings_score')return ids.has(pick.participant)&&whole(pick.runs)&&whole(pick.wickets)&&Number(pick.wickets)<=10?null:'Enter a team, runs and wickets (0–10).';
 if(!whole(pick.home)||!whole(pick.away))return 'Enter non-negative whole-number scores.';
 if(format==='set_score'){const needed=(Number(event.best_of)+1)/2;if(Math.max(Number(pick.home),Number(pick.away))!==needed||Math.min(Number(pick.home),Number(pick.away))>=needed)return `The winner must win ${needed} sets.`;}
 return null;
}
export function predictionPayload(format,pick){return ['exact_score','set_score'].includes(format)?{home:Number(pick.home),away:Number(pick.away)}:format==='innings_score'?{participant:pick.participant,runs:Number(pick.runs),wickets:Number(pick.wickets)}:format==='winner'?{winner:pick.winner}:{participants:pick.participants};}
