const normalized=value=>String(value||'').trim().toLowerCase();
const finished=m=>['completed','finished','ended','full_time','full time','ft','closed','cancelled','canceled'].includes(normalized(m.status));
export const knockoutMatch=m=>/knock|playoff|round of|quarter|semi|final/.test(normalized(`${m.stage||''} ${m.stage_type||''} ${m.round_name||''}`))&&!/group/.test(normalized(m.stage));
export const sameStage=(match,stage)=>String(match.stage_id||'').replace(/^stage-projection-/,'')===String(stage.id||'').replace(/^stage-projection-/,'');
const knockoutStage=s=>/knock|round_of|round of|quarter|semi|final|playoff/.test(normalized(`${s.stage_type||''} ${s.format||''}`));
// Tournaments opt in to early brackets with qualification_rules.early_bracket (v190 backend).
export const earlyBracketEnabled=tournament=>{const v=tournament?.qualification_rules?.early_bracket;return v===true||normalized(v)==='true';};
export function publicStageProjection(stages=[],matches=[],{earlyBracket=false}={}) {
 const ordered=[...stages].sort((a,b)=>Number(a.order_index??a.stage_order??0)-Number(b.order_index??b.stage_order??0));
 const groupStages=ordered.filter(s=>normalized(s.stage_type||s.format).includes('group'));
 const groupMatches=matches.filter(m=>!knockoutMatch(m)&&(/group/.test(normalized(m.stage))||groupStages.some(s=>sameStage(m,s))));
 const groupPending=(groupStages.length>0||groupMatches.length>0)&&(!groupMatches.length||groupMatches.some(m=>!finished(m)));
 // While group fixtures are unfinished, a knockout the organizer has only prepared (a draft stage, or
 // fixtures not attached to any published knockout stage) stays private. A published knockout stage
 // shows its saved bracket early with placeholders such as "A1 vs B2". Tournaments that opt in to
 // qualification_rules.early_bracket keep the full early bracket, drafts included.
 const restrictKnockout=groupPending&&!earlyBracket;
 const isDraft=s=>normalized(s.status)==='draft';
 const visible=ordered.filter(s=>!(restrictKnockout&&knockoutStage(s)&&isDraft(s))&&(!isDraft(s)||matches.some(m=>sameStage(m,s))));
 const publicMatches=restrictKnockout?matches.filter(m=>{
  const inKnockout=knockoutMatch(m)||ordered.some(s=>knockoutStage(s)&&sameStage(m,s));
  return !inKnockout||visible.some(s=>knockoutStage(s)&&sameStage(m,s));
 }):matches;
 const current=(groupPending?groupStages.find(s=>s.is_current||s.is_active)||groupStages[0]:null)||visible.find(s=>s.is_current)||visible.find(s=>s.is_active)||visible.find(s=>!['draft','completed','ended','finished'].includes(normalized(s.status)))||visible.at(-1)||null;
 return {stages:visible,matches:publicMatches,current,groupPending};
}
