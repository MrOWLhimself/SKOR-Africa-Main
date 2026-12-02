import React, {useState} from 'react';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {skor} from '@/api/skorClient';
import {toast} from 'sonner';
import PlayoffRulesEditor from '@/components/competition/PlayoffRulesEditor';
import {buildBracketPlan,bracketScopes,initialBracketMode,sourceLabel} from '@/lib/bracketPlan';

export default function ProgressionBracketModal({tournamentId,onClose}) {
 const qc=useQueryClient();
 const [mode,setMode]=useState(null),[scopes,setScopes]=useState(null),[method,setMethod]=useState('position'),[manual,setManual]=useState([]),[third,setThird]=useState(false),[plan,setPlan]=useState(null),[saving,setSaving]=useState(false);
 const {data,isLoading,error}=useQuery({queryKey:['bracket-setup-v188',tournamentId],queryFn:async()=>{
   const [t,groups]=await Promise.all([skor.entities.Tournament.get(tournamentId),skor.entities.TournamentGroup.filter({tournament_id:tournamentId})]);
   return {rules:t.qualification_rules||{},groups:[...groups].sort((a,b)=>(a.group_order||0)-(b.group_order||0)).map(g=>g.group_name)};
 }});
 const active=mode || initialBracketMode(data?.rules||{},data?.groups||[]);
 const current=scopes || bracketScopes(active,data?.rules||{},data?.groups||[]);
 const changeMode=value=>{setMode(value);if(method==='protected')setMethod('position');setScopes(bracketScopes(value,data?.rules||{},data?.groups||[]));setManual([]);setPlan(null);};
 let entrants=[];
 try {const preview=buildBracketPlan({scopes:current.map(g=>g.playoff_rank_start?{...g,playoff_draw:'position',playoff_pairs:[]}:g)});entrants=preview.matches.filter(m=>m.round===1).flatMap(m=>[m.home,m.away]);
 // Manual choices use the canonical direct-then-playoff ordering.
 const lastPo=preview.matches.filter(m=>/^Playoffs/.test(m.round_name));const fed=new Set(lastPo.flatMap(m=>[m.home.winner,m.away.winner]).filter(Boolean));
 entrants=[...current.flatMap(g=>Array.from({length:Number(g.direct_qualifiers||0)},(_,i)=>({group_name:g.group_name||'',rank:i+1}))),...lastPo.filter(m=>!fed.has(m.key)).map(m=>({winner:m.key}))];
 }catch{/* Invalid configuration is explained by Preview. */}
 const preview=()=>{try{setPlan(buildBracketPlan({scopes:current,method,manualOrder:manual,thirdPlace:third,protectedGroups:active==='groups'&&method==='protected'}));}catch(e){toast.error(e.message);}};
 const save=async()=>{setSaving(true);try{
   const {data:result,error:err}=await skor.supabase.rpc('create_progression_bracket_v188',{p_tournament_id:tournamentId,p_plan:plan});
   if(err)throw err;
   await qc.invalidateQueries();
   toast.success(result.message || 'Bracket created. Published winners advance automatically.');onClose();
 }catch(e){toast.error(e.message);}finally{setSaving(false);}};
 const control='w-full rounded-xl border border-border bg-background p-3';
 return <div className="fixed inset-0 z-[100] bg-black/75 flex items-center justify-center p-3"><section role="dialog" aria-modal="true" aria-label="Qualification and bracket" className="w-full max-w-3xl max-h-[92vh] overflow-auto bg-card rounded-2xl border border-border p-5 space-y-4">
 <div className="flex justify-between gap-4"><h2 className="font-heading text-2xl">Qualification and bracket</h2><button onClick={onClose} aria-label="Close bracket">Close</button></div>
 {isLoading?<p>Loading competition rules...</p>:error?<p role="alert">{error.message}</p>:<>
 <p className="text-sm text-muted-foreground">Save the knockout route now with group-position placeholders. Each group’s qualifiers fill automatically after its results are published and positions are settled. Existing brackets cannot be overwritten here.</p>
 {!plan?<>
 <label className="block">Qualification format<select className={control} value={active} onChange={e=>changeMode(e.target.value)}><option value="top4">League top 4 to semifinals</option><option value="top8">League top 8 to quarterfinals</option><option value="champions">League or campus tables, playoffs and knockout</option><option value="groups">Groups, top 2 to knockout</option></select></label>
 {active==='champions'&&<PlayoffRulesEditor rules={{group_rules:current,playoff_legs:1}} singleLegOnly onChange={r=>{setScopes(r.group_rules);setManual([]);}} onError={msg=>toast.error(msg)}/>}
 {active==='groups'&&<p>{current.length} groups. Two qualifiers per group.</p>}
 <label className="block">Knockout pairing<select className={control} value={method} onChange={e=>{setMethod(e.target.value);setManual([]);}}><option value="position">Seeded by position</option><option value="random">Random draw</option><option value="manual">Manual pairing by organiser</option>{active==='groups'&&<option value="protected">Fixed bracket: opposite halves (8 groups)</option>}</select></label>
 {method==='position'&&<p className="text-xs text-muted-foreground">Top 4: 1 vs 4 and 2 vs 3. Top 8: 1 vs 8, 4 vs 5, 2 vs 7, 3 vs 6. Direct qualifiers are seeded ahead of playoff winners.</p>}
 {method==='manual'&&entrants.map((_,i)=><label className="block text-sm" key={i}>Match {Math.floor(i/2)+1}, {i%2?'away':'home'}<select className={control} value={manual[i]??''} onChange={e=>{const next=[...manual];next[i]=e.target.value===''?null:Number(e.target.value);setManual(next);}}><option value="">Choose qualifier</option>{entrants.map((s,j)=><option value={j} key={j}>{sourceLabel(s)}</option>)}</select></label>)}
 <label className="flex gap-2"><input type="checkbox" checked={third} onChange={e=>setThird(e.target.checked)}/> Include third-place match</label>
 <p className="text-xs text-muted-foreground">With 2 playoff rounds, round-1 winners meet in order (winner of playoff 1 v winner of playoff 2, 3 v 4, ...). All playoffs and knockout ties in this builder are single leg. Match duration and tie-resolution rules come from the competition.</p>
 <button className="w-full rounded-xl bg-primary text-primary-foreground p-3" onClick={preview}>Preview bracket</button>
 </>:<>
 <p>{plan.field} knockout qualifiers, {plan.matches.filter(m=>/^Playoffs/.test(m.round_name)).length} playoff games{plan.playoff_rounds>1?` over ${plan.playoff_rounds} rounds`:''}. Dates and times remain unset.</p>
 {plan.matches.map(m=><div className="border border-border rounded-xl p-3" key={m.key}><p className="text-xs text-primary">{m.round_name} · {m.key}</p><p>{sourceLabel(m.home)} vs {sourceLabel(m.away)}</p></div>)}
 <div className="flex gap-3"><button className={control} disabled={saving} onClick={()=>setPlan(null)}>Change draw</button><button className="w-full rounded-xl bg-primary text-primary-foreground p-3 disabled:opacity-50" disabled={saving} onClick={save}>{saving?'Saving...':'Save bracket'}</button></div>
 </>}
 </>}
 </section></div>;
}
