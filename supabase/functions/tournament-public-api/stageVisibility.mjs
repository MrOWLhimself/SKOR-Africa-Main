const normalized=value=>String(value||'').trim().toLowerCase();
const finished=m=>['completed','finished','ended','full_time','full time','ft'].includes(normalized(m.status));
export const knockoutMatch=m=>/knock|round of|quarter|semi|final/.test(normalized(`${m.stage||''} ${m.round_name||''}`))&&!/group/.test(normalized(m.stage));
export function publicStageProjection(stages=[],matches=[]) {
 const ordered=[...stages].sort((a,b)=>Number(a.order_index??a.stage_order??0)-Number(b.order_index??b.stage_order??0));
 const groupStages=ordered.filter(s=>normalized(s.stage_type||s.format).includes('group'));
 const groupMatches=matches.filter(m=>!knockoutMatch(m)&&(/group/.test(normalized(m.stage))||groupStages.some(s=>[s.id,`stage-projection-${s.id}`].includes(m.stage_id))));
 const groupPending=(groupStages.length>0||groupMatches.length>0)&&(!groupMatches.length||groupMatches.some(m=>!finished(m)));
 const visible=ordered.filter(s=>!/knock|round_of|quarter|semi|final/.test(normalized(s.stage_type||s.format))||(!groupPending&&(!groupStages.length||normalized(s.status)!=='draft')));
 const current=groupPending?groupStages.find(s=>s.is_current||s.is_active)||groupStages[0]:visible.find(s=>s.is_current)||visible.find(s=>s.is_active)||visible.find(s=>!['draft','completed','ended','finished'].includes(normalized(s.status)))||visible.at(-1)||null;
 return {stages:visible,matches:groupPending||(groupStages.length&&!visible.some(s=>/knock|round_of|quarter|semi|final/.test(normalized(s.stage_type||s.format))))?matches.filter(m=>!knockoutMatch(m)):matches,current,groupPending};
}

