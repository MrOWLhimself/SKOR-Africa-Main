export const audienceNumber = v => v != null && Number.isFinite(Number(v)) ? Number(v).toLocaleString('en-NG') : 'Unavailable';
export const audienceLabel = v => String(v || 'Unknown').replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
export function audienceRecommendations(r) {
  if (!r?.summary?.views) return [{title:'Build a first audience',evidence:'No attributed page visits in this range.',action:'Share the competition link with team managers, then review traffic after matchday.'}];
  const out=[], top=[...(r.traffic_sources||[])].sort((a,b)=>b.views-a.views)[0], tab=[...(r.tabs||[])].sort((a,b)=>b.views-a.views)[0];
  if(top) out.push({title:'Test your next promotion',evidence:`${audienceLabel(top.source)} accounts for ${audienceNumber(top.views)} visits (${top.share_percent ?? 0}%).`,action:'Use a different tagged link for each social channel and partner. Compare results after matchday. Direct and referral visits alone cannot identify a campaign.'});
  if(tab) out.push({title:'Keep the busiest section current',evidence:`${audienceLabel(tab.section)} has ${audienceNumber(tab.views)} tab openings.`,action:`Check ${audienceLabel(tab.section)} before sharing the next update. Test a clear link there to the next match or latest result.`});
  const mobile=(r.devices||[]).find(d=>d.device_type==='mobile');
  if(mobile?.views/r.summary.views>=0.5) out.push({title:'Review the phone experience first',evidence:`${Math.round(mobile.views*100/r.summary.views)}% of page visits use mobile devices.`,action:'Check fixtures, standings and follow controls on a phone before each matchday.'});
  const h=r.focus?.busiest_hour_lagos;
  if(Number.isInteger(h)) out.push({title:'Test a posting time',evidence:`The busiest recorded hour starts at ${String(h).padStart(2,'0')}:00 Lagos time.`,action:'Try a useful update shortly before that hour. Compare several matchdays before choosing a regular posting time.'});
  if(!r.data_quality?.tabs_with_duration) out.push({title:'Measure attention before judging it',evidence:'No tab time-spent measurements in this range.',action:'Use openings to plan content for now. Time spent and drop-off need verified tracking before drawing conclusions.'});
  return out;
}
export function audiencePageName(p,matches=[],editions=[]) {
 if(p.page_kind==='competition')return 'Competition landing page';
 if(p.page_kind==='tournament')return editions.find(e=>e.id===p.tournament_id)?.name||'Tournament page';
 const m=matches.find(m=>String(m.id)===p.page_id);
 return m?`${m.home_team_name||m.homeName||'Home'} vs ${m.away_team_name||m.awayName||'Away'}`:p.page_id==='unresolved_match'?'Match page, fixture not identified':`Match ${p.page_id}`;
}
