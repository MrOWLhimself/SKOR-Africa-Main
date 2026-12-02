export function knockoutPreparation(pairs,thirdPlace=true){
 if(pairs.length<2||(pairs.length&(pairs.length-1))!==0)throw new Error('Use a power-of-two knockout field with at least four teams.');
 const matches=[];let count=pairs.length,round=1,previous='';
 while(count>=1){
  const label=count===1?'Final':count===2?'Semi-finals':count===4?'Quarter-finals':`Round of ${count*2}`;
  const code=count===1?'FINAL':count===2?'SF':count===4?'QF':`R${count*2}`;
  for(let i=0;i<count;i++){
   const pair=round===1?pairs[i]:null;
   matches.push({round_name:label,round_number:round,match_number:i+1,match_label:code+(count===1?'':i+1),
    home_team_id:pair?.home?.team_id||null,home_team_name:pair?.home?.team_name||'',away_team_id:pair?.away?.team_id||null,away_team_name:pair?.away?.team_name||'',
    home_placeholder:pair?`Winner ${pair.home.group_name}`:`Winner ${previous}${i*2+1}`,away_placeholder:pair?`Runner-up ${pair.away.group_name}`:`Winner ${previous}${i*2+2}`});
  }
  previous=code;count/=2;round++;
 }
 // Third-place match is listed (and played) before the final.
 if(thirdPlace)matches.splice(matches.length-1,0,{round_name:'3rd Place Playoff',round_number:round,match_number:1,match_label:'3RD',home_placeholder:'Loser SF1',away_placeholder:'Loser SF2',is_third_place_playoff:true});
 return matches;
}

// Pair order is bracket order: adjacent matches feed the same quarterfinal.
export function protectedGroupPairs(winners, runnersUp) {
 if (winners.length !== 8 || runnersUp.length !== 8) throw new Error('This option requires eight groups with two qualifiers per group.');
 const names = winners.map(t => t.group_name);
 if (names.some(n => !n) || new Set(names).size !== 8 ||
     new Set(runnersUp.map(t => t.group_name)).size !== 8) throw new Error('Each qualifier must have a unique group.');
 const runners = names.map(name => runnersUp.find(t => t.group_name === name));
 if (runners.some(t => !t)) throw new Error('Each group must have a winner and a runner-up.');
 const ids = [...winners, ...runners].map(t => t.team_id).filter(Boolean);
 if (new Set(ids).size !== ids.length) throw new Error('A team cannot occupy two qualifier slots.');
 return [0, 2, 4, 6, 1, 3, 5, 7].map(i => ({home: winners[i], away: runners[i ^ 1]}));
}
