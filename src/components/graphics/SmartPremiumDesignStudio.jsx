import React,{useState}from'react';
import PremiumDesignStudio from'@/components/graphics/PremiumDesignStudio';
import SportsSmartDataPanel from'@/components/graphics/SportsSmartDataPanel';
import SquadBuilder from'@/components/graphics/SquadBuilder';
export default function SmartPremiumDesignStudio({tournament,matches=[]}){
 const[type,setType]=useState('fixture'),[smart,setSmart]=useState({}),[squad,setSquad]=useState(null);
 const sport=String(tournament?.sport||tournament?.sport_name||'football').toLowerCase();
 const smartContext={...smart,lineup_formation:squad?.formation||'',lineup_players:squad?.players||smart?.lineup_players||[],lineup_text:(squad?.players||smart?.lineup_players||[]).map((p,i)=>`${i+1}. ${p.name}${p.jersey?` #${p.jersey}`:''}`).join('\n')};
 return <div className="space-y-4"><SportsSmartDataPanel tournament={tournament} matches={matches} graphicType={type} onGraphicTypeChange={setType} onContextChange={setSmart}/>{type==='lineup'&&<SquadBuilder sport={sport.includes('basket')?'basketball':sport.includes('volley')?'volleyball':'football'} players={smart?.lineup_players||[]} onChange={setSquad}/>}<PremiumDesignStudio tournament={tournament} matches={matches} smartContext={smartContext} preferredCategory={type}/></div>
}
