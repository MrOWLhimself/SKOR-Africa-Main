import React from 'react';
export default function FootballPitch({points=[],lines=[],onPoint,selected=null,className=''}){
 const click=e=>{if(!onPoint)return;const r=e.currentTarget.getBoundingClientRect();const x=Math.max(0,Math.min(100,((e.clientX-r.left)/r.width)*100));const y=Math.max(0,Math.min(100,((e.clientY-r.top)/r.height)*100));onPoint({x:Number(x.toFixed(2)),y:Number(y.toFixed(2))});};
 return <svg viewBox="0 0 100 64" role="img" aria-label="Football pitch, attacking direction left to right" onClick={click} className={`w-full rounded-2xl bg-[#0d4f2b] touch-manipulation ${onPoint?'cursor-crosshair':''} ${className}`}>
  <rect x="1" y="1" width="98" height="62" fill="none" stroke="white" strokeOpacity=".78"/>
  <line x1="50" x2="50" y1="1" y2="63" stroke="white" strokeOpacity=".7"/><circle cx="50" cy="32" r="9.15" fill="none" stroke="white" strokeOpacity=".7"/><circle cx="50" cy="32" r=".7" fill="white"/>
  <rect x="1" y="13" width="16" height="38" fill="none" stroke="white" strokeOpacity=".7"/><rect x="83" y="13" width="16" height="38" fill="none" stroke="white" strokeOpacity=".7"/>
  <rect x="1" y="24" width="5" height="16" fill="none" stroke="white" strokeOpacity=".7"/><rect x="94" y="24" width="5" height="16" fill="none" stroke="white" strokeOpacity=".7"/>
  <circle cx="11" cy="32" r=".6" fill="white"/><circle cx="89" cy="32" r=".6" fill="white"/>
  {lines.map((l,i)=><g key={l.id||i}><line x1={l.start_x} y1={l.start_y*0.64} x2={l.end_x} y2={l.end_y*0.64} stroke={l.stroke||'white'} strokeOpacity={l.opacity??.55} strokeWidth={l.width||.45}/><circle cx={l.end_x} cy={l.end_y*0.64} r=".6" fill={l.stroke||'white'}/></g>)}
  {points.map((p,i)=><g key={p.id||i}><circle cx={p.x} cy={p.y*0.64} r={p.r||1.35} fill={p.fill||'white'} stroke={p.stroke||'#111'} strokeWidth=".35"/><title>{p.label||''}</title></g>)}
  {selected&&<g><circle cx={selected.x} cy={selected.y*0.64} r="2" fill="none" stroke="#bffe00" strokeWidth=".8"/><circle cx={selected.x} cy={selected.y*0.64} r=".8" fill="#bffe00"/></g>}
  <text x="50" y="61" textAnchor="middle" fill="white" fillOpacity=".55" fontSize="2.2">ATTACKING DIRECTION →</text>
 </svg>;
}
