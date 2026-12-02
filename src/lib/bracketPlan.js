import { createPlayoffPairs, validatePlayoffPairs } from './playoffDraw.js';

export const sourceLabel = s => s.winner ? 'Winner ' + s.winner : s.loser ? 'Loser ' + s.loser : (s.group_name || 'League') + ' position ' + s.rank;
const rankSource = (group_name, rank) => ({group_name, rank});
export function bracketScopes(mode, rules = {}, groupNames = []) {
  if (mode === 'top4' || mode === 'top8') return [{group_name:'', direct_qualifiers: mode === 'top4' ? 4 : 8}];
  if (mode === 'groups') return groupNames.map(group_name => ({group_name, direct_qualifiers:2}));
  if (rules.group_rules?.length) return rules.group_rules.map(g => ({...g}));
  return [{group_name:'', direct_qualifiers:Number(rules.direct_qualifiers ?? 8), playoff_rank_start:Number(rules.playoff_rank_start ?? 9), playoff_rank_end:Number(rules.playoff_rank_end ?? 24), playoff_draw:rules.playoff_draw || '', playoff_pairs:rules.playoff_pairs || []}];
}
function seedOrder(n) {
  let seeds=[1,2];
  while(seeds.length<n) { const sum=seeds.length*2+1; seeds=seeds.flatMap(s=>[s,sum-s]); }
  return seeds;
}
export function buildBracketPlan({scopes, method='position', manualOrder=[], thirdPlace=false, protectedGroups=false}, random=Math.random) {
  if(!scopes?.length) throw new Error('Choose qualification rules.');
  const names=scopes.map(g=>g.group_name || '');
  if(new Set(names.map(n=>n.toLowerCase())).size!==names.length) throw new Error('Each table must have a unique name.');
  const playoffs=[],direct=[],winners=[];
  // Playoff rounds per table: 1 = one playoff game per pairing; 2 = round-1 winners meet again
  // (winner PO1 v winner PO2, PO3 v PO4, ...) and only round-2 winners go through, and so on.
  const roundsOf=g=>(g.playoff_rank_start||g.playoff_rank_end)?Number(g.playoff_rounds||1):1;
  const maxRounds=Math.max(1,...scopes.map(roundsOf));
  const playoffName=r=>maxRounds>1?'Playoffs round '+(r+1):'Playoffs';
  const normalized=scopes.map(g=>{
    const name=g.group_name || '', count=Number(g.direct_qualifiers || 0);
    if(!Number.isInteger(count)||count<0||count>32) throw new Error('Choose a whole number of automatic qualifiers, up to 32.');
    for(let rank=1;rank<=count;rank++) direct.push(rankSource(name,rank));
    if(!g.playoff_rank_start && !g.playoff_rank_end) return {...g, group_name:name, direct_qualifiers:count, playoff_pairs:[]};
    if(!g.playoff_draw) throw new Error('Choose a playoff draw method for each table.');
    const rounds=roundsOf(g);
    if(!Number.isInteger(rounds)||rounds<1||rounds>4) throw new Error('Choose 1 to 4 playoff rounds.');
    const pairs=g.playoff_pairs?.length ? validatePlayoffPairs(g,g.playoff_pairs) : createPlayoffPairs(g,g.playoff_draw,[],random);
    const need=2**(rounds-1);
    if(pairs.length%need) throw new Error(`${name||'The league'}: ${rounds} playoff rounds need the first round to have a multiple of ${need} games (it has ${pairs.length}).`);
    let prev=[];
    pairs.forEach(pair=>{
      const key='PO'+(playoffs.length+1);
      playoffs.push({key,round:0,slot:playoffs.length+1,round_name:playoffName(0),home:rankSource(name,pair[0]),away:rankSource(name,pair[1])});
      prev.push({winner:key});
    });
    for(let r=1;r<rounds;r++){
      const next=[];
      for(let i=0;i<prev.length;i+=2){
        const key='PO'+(playoffs.length+1);
        playoffs.push({key,round:r,slot:playoffs.length+1,round_name:playoffName(r),home:prev[i],away:prev[i+1]});
        next.push({winner:key});
      }
      prev=next;
    }
    winners.push(...prev);
    return {...g,group_name:name,direct_qualifiers:count,playoff_pairs:pairs,playoff_rounds:rounds};
  });
  const entrants=[...direct,...winners], n=entrants.length;
  if(n<4||n>32||(n&(n-1))) throw new Error('Automatic qualifiers plus playoff winners must total 4, 8, 16 or 32.');
  let order;
  if(protectedGroups) {
    if(normalized.length!==8 || playoffs.length || normalized.some(g=>g.direct_qualifiers!==2)) throw new Error('Group separation requires eight groups with two direct qualifiers each.');
    order=[0,2,4,6,1,3,5,7].flatMap(i=>[rankSource(names[i],1),rankSource(names[i^1],2)]);
  } else if(method==='manual') {
    if(manualOrder.length!==n || new Set(manualOrder).size!==n || manualOrder.some(i=>!Number.isInteger(i)||i<0||i>=n)) throw new Error('Place every qualifier exactly once in the knockout draw.');
    order=manualOrder.map(i=>entrants[i]);
  } else if(method==='random') {
    order=[...entrants];
    for(let i=n-1;i>0;i--){const j=Math.floor(random()*(i+1));[order[i],order[j]]=[order[j],order[i]];}
  } else if(method==='position') order=seedOrder(n).map(i=>entrants[i-1]);
  else throw new Error('Choose a knockout draw method.');
  // Knockout rounds come after the playoff rounds (one playoff round: playoffs are round 0, knockout starts at 1).
  const matches=[...playoffs]; let round=maxRounds,current=order;
  while(current.length>=2){
    const size=current.length, code=size===2?'FINAL':size===4?'SF':size===8?'QF':'R'+size;
    const next=[];
    for(let i=0;i<size;i+=2){
      const key=code+(size===2?'':i/2+1);
      matches.push({key,round,slot:i/2+1,round_name:size===2?'Final':size===4?'Semi-finals':size===8?'Quarter-finals':'Round of '+size,home:current[i],away:current[i+1]});
      next.push({winner:key});
    }
    current=next; round++;
  }
  // Third-place match is listed (and played) before the final.
  if(thirdPlace) matches.splice(matches.length-1,0,{key:'3RD',round,slot:1,round_name:'Third place',home:{loser:'SF1'},away:{loser:'SF2'}});
  return {scopes:normalized,field:n,playoff_rounds:maxRounds,third_place:thirdPlace,protected_groups:protectedGroups,method,matches};
}
export function initialBracketMode(rules, groups=[]) {
 if(rules.group_rules?.length || rules.playoff_rank_start) return 'champions';
 if(groups.length) return 'groups';
 return Number(rules.knockout_field || rules.playoff_teams)===8?'top8':'top4';
}
