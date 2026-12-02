export const PLAYOFF_DRAW_OPTIONS = [
  ['random', 'Random draw'],
  ['position', 'Paired by league position'],
  ['manual', 'Manual pairing by organizer'],
];
export function playoffRanks(group) {
  const start = Number(group.playoff_rank_start), end = Number(group.playoff_rank_end);
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 1 || end < start || (end-start+1)%2 || end>256) throw new Error('Playoff positions must contain an even number of teams.');
  if (Number(group.direct_qualifiers || 0) >= start) throw new Error('Automatic qualifiers cannot also enter the playoff.');
  return Array.from({length:end-start+1},(_,i)=>start+i);
}
export function validatePlayoffPairs(group, pairs) {
  const eligible = playoffRanks(group);
  if (!Array.isArray(pairs) || pairs.some(p=>!Array.isArray(p)||p.length!==2)) throw new Error('Choose both opponents for every playoff.');
  const used=pairs.flat();
  if(used.length!==eligible.length || new Set(used).size!==eligible.length || used.some(r=>!eligible.includes(r))) throw new Error('Use each eligible position exactly once, within its own group.');
  return pairs;
}
export function createPlayoffPairs(group, mode, manual=[], random=Math.random) {
  const ranks=playoffRanks(group);
  if(mode==='manual')return validatePlayoffPairs(group,manual);
  if(mode==='position')return ranks.slice(0,ranks.length/2).map((rank,i)=>[rank,ranks[ranks.length-1-i]]);
  if(mode!=='random')throw new Error('Choose a playoff draw method.');
  for(let i=ranks.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[ranks[i],ranks[j]]=[ranks[j],ranks[i]];}
  return ranks.reduce((pairs,rank,i)=>{if(i%2===0)pairs.push([rank,ranks[i+1]]);return pairs;},[]);
}
export function validatePlayoffRules(rules) {
  if (!rules.group_rules?.length) return;
  const names=new Set();let total=0;
  for(const group of rules.group_rules){
    if(!group.group_name?.trim()||names.has(group.group_name.trim().toLowerCase()))throw new Error('Each group needs a unique name.');
    names.add(group.group_name.trim().toLowerCase());
    const direct=Number(group.direct_qualifiers||0);
    if(!Number.isInteger(direct)||direct<0)throw new Error('Automatic qualifiers must be a whole number.');
    const ranks=playoffRanks(group);total+=direct+ranks.length/2;
    if(group.playoff_draw){
      if(!PLAYOFF_DRAW_OPTIONS.some(([key])=>key===group.playoff_draw))throw new Error('Choose a valid draw method.');
      if(group.playoff_draw==='manual'||group.playoff_pairs?.length)validatePlayoffPairs(group,group.playoff_pairs||[]);
    }
  }
  if(Number(rules.knockout_field)!==total)throw new Error(`These rules produce ${total} knockout teams. Update the knockout field to match.`);
}
