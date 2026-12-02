import React, { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";

export default function SkorClubSelector({ side, value, onSelect, onExternal, accent = "#BFFE00" }) {
  const [q, setQ] = useState(value?.name || "");
  const { data: clubs = [], isLoading } = useQuery({
    queryKey: ["single-match-club-search"],
    queryFn: () => skor.entities.Club.filter({}, "name", 500),
    staleTime: 60000,
  });
  const results = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (needle.length < 2) return [];
    return clubs.filter(c => String(c.name || "").toLowerCase().includes(needle)).slice(0, 8);
  }, [clubs, q]);
  const choose = club => {
    setQ(club.name || "");
    onSelect?.({ id: club.id, name: club.name, badge_url: club.badge_url || club.logo_url || "", club });
  };
  return <div style={{position:"relative"}}>
    <input value={q} onChange={e => { setQ(e.target.value); onExternal?.(e.target.value); }} placeholder={`Search SKOR or enter ${side} team`}
      style={{width:"100%",background:"#1C2128",border:"1px solid rgba(255,255,255,.07)",borderRadius:10,padding:"12px 14px",fontSize:14,color:"#fff",outline:"none"}} />
    {value?.id && <div style={{fontSize:11,color:accent,marginTop:6}}>Registered SKOR club linked</div>}
    {!value?.id && q.trim() && <div style={{fontSize:11,color:"rgba(255,255,255,.4)",marginTop:6}}>External team unless you select a SKOR club below</div>}
    {results.length > 0 && !value?.id && <div style={{position:"absolute",zIndex:30,left:0,right:0,top:48,background:"#161B22",border:"1px solid rgba(255,255,255,.12)",borderRadius:10,overflow:"hidden",boxShadow:"0 12px 30px rgba(0,0,0,.4)"}}>
      {results.map(c => <button key={c.id} type="button" onClick={() => choose(c)} style={{width:"100%",display:"flex",alignItems:"center",gap:10,padding:"10px 12px",background:"transparent",border:0,borderBottom:"1px solid rgba(255,255,255,.06)",color:"#fff",cursor:"pointer",textAlign:"left"}}>
        {(c.badge_url || c.logo_url) ? <img src={c.badge_url || c.logo_url} alt="" style={{width:28,height:28,objectFit:"contain"}}/> : <div style={{width:28,height:28,borderRadius:14,background:"#1C2128"}}/>}
        <span style={{flex:1,fontSize:13,fontWeight:700}}>{c.name}</span><span style={{fontSize:10,color:accent}}>USE CLUB</span>
      </button>)}
    </div>}
    {isLoading && <div style={{fontSize:10,color:"rgba(255,255,255,.3)",marginTop:5}}>Searching SKOR clubs...</div>}
  </div>;
}
