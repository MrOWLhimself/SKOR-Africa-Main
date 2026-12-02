import React from 'react';

const field='mt-2 min-h-11 w-full rounded-xl border bg-white px-3 py-2 text-base';
const types=[['motm','Player of the match'],['most_valuable_player','Most valuable player'],['best_goalkeeper','Best goalkeeper'],['top_scorer','Top scorer'],['best_athlete','Best athlete'],['fair_play','Fair play'],['custom','Other approved award']];

export default function WaugAwardsEditor({value=[],onChange,entries=[],athletes=[]}){
 const recipients=athletes.filter(a=>entries.some(e=>e.athlete_id===a.id));
 const update=(index,data)=>onChange(value.map((row,i)=>i===index?{...row,...data}:row));
 return <section className="space-y-4"><h3 className="font-bold">Individual awards</h3><p className="text-xs leading-6 text-slate-600">Select an entered athlete and the award approved for this event. Awards are reviewed with the result and appear publicly after official publication. Ratings do not assign awards.</p>
 {value.map((row,index)=><div key={index} className="grid gap-3 rounded-xl bg-slate-50 p-4 sm:grid-cols-2">
 <label className="text-xs font-bold">Award<select aria-label="Award" className={field} value={types.some(([code])=>code===row.award_code)?row.award_code:'custom'} onChange={e=>{const pair=types.find(([code])=>code===e.target.value);update(index,{award_code:pair[0],award_label:pair[0]==='custom'?'':pair[1]});}}>{types.map(([code,name])=><option key={code} value={code}>{name}</option>)}</select></label>
 <label className="text-xs font-bold">Athlete<select aria-label="Athlete" className={field} value={row.athlete_id||''} onChange={e=>update(index,{athlete_id:e.target.value})}><option value="">Select entered athlete</option>{recipients.map(a=><option key={a.id} value={a.id}>{a.full_name}</option>)}</select></label>
 <label className="text-xs font-bold">Award title<input className={field} maxLength="120" value={row.award_label||''} onChange={e=>update(index,{award_label:e.target.value})}/></label>
 <label className="text-xs font-bold">Official award reference<input className={field} maxLength="500" value={row.reference||''} onChange={e=>update(index,{reference:e.target.value})}/></label>
 <button type="button" className="min-h-11 text-left text-sm text-red-700" onClick={()=>onChange(value.filter((_,i)=>i!==index))}>Remove award</button>
 </div>)}
 <button type="button" disabled={value.length>=50} className="min-h-11 rounded-xl border px-4 text-sm" onClick={()=>onChange([...value,{award_code:'motm',award_label:'Player of the match',athlete_id:''}])}>Add individual award</button>
 {!recipients.length&&<p className="text-xs text-slate-600">Add approved athletes to the event entries or submit the team lineups before assigning awards.</p>}
 </section>;
}
