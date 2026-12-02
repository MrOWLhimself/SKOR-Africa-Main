import FootballDetailReport from '@/components/matchday/FootballDetailReport';
import React,{useEffect,useMemo,useRef,useState} from 'react';
import {useMutation,useQuery,useQueryClient} from '@tanstack/react-query';
import {useNavigate,useParams} from 'react-router-dom';
import {supabase} from '@/lib/supabase';
import {matchAnalysisService} from '@/lib/matchAnalysisService';
import {AnalysisSyncManager} from '@/lib/analysisSyncManager';
import {createQueuedEvent,listMutations,updateMutation} from '@/lib/analysisOfflineQueue';
import {toast} from 'sonner';
import MatchCommandHeader from '@/components/matchday/MatchCommandHeader';
import TeamPanel from '@/components/matchday/TeamPanel';
import SelectedPlayerBar from '@/components/matchday/SelectedPlayerBar';
import QuickEventPanel from '@/components/matchday/QuickEventPanel';
import SpatialCapturePanel from '@/components/matchday/SpatialCapturePanel';
import RecentEventFeed from '@/components/matchday/RecentEventFeed';
import SyncStatusPanel from '@/components/matchday/SyncStatusPanel';
import FullTimeHandoff from '@/components/matchday/FullTimeHandoff';

const idOf=p=>p?.tournament_player_id||p?.player_id||p?.lineup_player_id;
const device=()=>{let x=localStorage.getItem('skor-analysis-device');if(!x){x=crypto.randomUUID();localStorage.setItem('skor-analysis-device',x)}return x};
const initialQueue={total:0,PENDING:0,SYNCING:0,SYNCED:0,FAILED_RETRYABLE:0,FAILED_VALIDATION:0,CONFLICT:0,CANCELLED:0,health:'UNKNOWN',lastSync:null};
const THEME_KEY='skor-command-theme';
const KEEP_KEY='skor-analysis-keep-player';

export default function AdvancedMatchAnalystConsole(){
 const {matchId}=useParams(),navigate=useNavigate(),qc=useQueryClient(),syncRef=useRef(null),sessionRef=useRef(null);
 const [captureMode,setCaptureMode]=useState('ADVANCED'),[mobileTab,setMobileTab]=useState('CONTROL'),[teamId,setTeamId]=useState(''),[playerId,setPlayerId]=useState(''),[armed,setArmed]=useState(null),[origin,setOrigin]=useState(null),[end,setEnd]=useState(null),[receiverId,setReceiverId]=useState(null),[pitchStep,setPitchStep]=useState('ORIGIN'),[keep,setKeep]=useState(localStorage.getItem(KEEP_KEY)==='1'),[browserOnline,setBrowserOnline]=useState(navigator.onLine),[connection,setConnection]=useState('CONNECTING'),[queue,setQueue]=useState(initialQueue),[localRows,setLocalRows]=useState([]),[user,setUser]=useState(null),[fullscreen,setFullscreen]=useState(false),[theme,setTheme]=useState(localStorage.getItem(THEME_KEY)||'system');
 const {data:match,isLoading:matchLoading}=useQuery({queryKey:['a-match',matchId],queryFn:async()=>{const {data,error}=await supabase.from('matches').select('*').eq('id',matchId).single();if(error)throw error;return data;},refetchInterval:5000});
 const {data:defs=[],isLoading:defsLoading}=useQuery({queryKey:['analysis-defs'],queryFn:matchAnalysisService.listDefinitions,staleTime:60000});
 const {data:part,isLoading:playersLoading}=useQuery({queryKey:['a-players',matchId],queryFn:()=>matchAnalysisService.getPlayers(matchId),enabled:!!matchId});
 const {data:serverEvents=[]}=useQuery({queryKey:['a-events',matchId],queryFn:()=>matchAnalysisService.recent(matchId,100),enabled:!!matchId});
 const {data:diag}=useQuery({queryKey:['a-diag',matchId],queryFn:()=>matchAnalysisService.diagnostics(matchId),enabled:!!matchId,refetchInterval:10000});
 const session=useMutation({mutationFn:()=>matchAnalysisService.startSession({matchId,inputMode:'COMMAND_CENTRE',deviceId:device()}),onSuccess:d=>{sessionRef.current=d?.id;toast.success('Matchday analysis session ready')},onError:e=>toast.error(e.message||'Could not start analysis session')});
 const del=useMutation({mutationFn:id=>matchAnalysisService.remove(id,'Matchday command centre undo'),onSuccess:()=>qc.invalidateQueries({queryKey:['a-events',matchId]}),onError:e=>toast.error(e.message)});

 useEffect(()=>{localStorage.setItem(THEME_KEY,theme);localStorage.setItem(KEEP_KEY,keep?'1':'0');document.documentElement.dataset.commandTheme=theme;},[theme,keep]);
 useEffect(()=>{supabase.auth.getUser().then(({data})=>setUser(data.user||null));const {data:sub}=supabase.auth.onAuthStateChange((_e,s)=>setUser(s?.user||null));return()=>sub.subscription.unsubscribe()},[]);
 const refreshLocal=async()=>{if(user){const rows=await listMutations(user.id,matchId);setLocalRows(rows.filter(r=>r.sync_status!=='CANCELLED'));}};
 useEffect(()=>{if(!user)return;const mgr=new AnalysisSyncManager({userId:user.id,matchId,sessionId:sessionRef.current,onChange:s=>{setQueue(s);refreshLocal();}});syncRef.current=mgr;refreshLocal();mgr.healthCheck().then(ok=>ok&&mgr.sync()).catch(()=>{});return()=>{syncRef.current=null}},[user?.id,matchId]);
 useEffect(()=>{const on=()=>{setBrowserOnline(true);syncRef.current?.sync().catch(()=>{})},off=()=>{setBrowserOnline(false);setQueue(q=>({...q,health:'OFFLINE'}))};addEventListener('online',on);addEventListener('offline',off);return()=>{removeEventListener('online',on);removeEventListener('offline',off)}},[]);
 useEffect(()=>matchAnalysisService.subscribe(matchId,{onAnalysisEvent:p=>{const ev=p.new||p.old;if(ev?.id){qc.setQueryData(['a-events',matchId],old=>{const rest=(old||[]).filter(x=>x.id!==ev.id&&x.idempotency_key!==ev.idempotency_key);return p.eventType==='DELETE'?rest:[ev,...rest].slice(0,120)});refreshLocal()}},onMatch:async()=>{qc.invalidateQueries({queryKey:['a-match',matchId]});const r=await syncRef.current?.reconcile();if(r?.match)qc.setQueryData(['a-match',matchId],r.match);if(r?.participation)qc.setQueryData(['a-players',matchId],{match_id:matchId,players:r.participation})},onParticipation:()=>qc.invalidateQueries({queryKey:['a-players',matchId]}),onAssignment:async()=>{qc.invalidateQueries({queryKey:['a-diag',matchId]});await syncRef.current?.reconcile()},onStatus:s=>{setConnection(s);if(s==='SUBSCRIBED')syncRef.current?.reconcile().catch(()=>{})}}),[matchId,user?.id]);
 useEffect(()=>{if(!sessionRef.current)return;const t=setInterval(()=>matchAnalysisService.heartbeat({sessionId:sessionRef.current,pendingCount:(queue.PENDING||0)+(queue.FAILED_RETRYABLE||0),syncState:queue.health==='ONLINE'?'ONLINE':queue.health==='OFFLINE'?'OFFLINE':'SYNC_ISSUE'}).catch(()=>{}),45000);return()=>clearInterval(t)},[queue.PENDING,queue.FAILED_RETRYABLE,queue.health]);
 useEffect(()=>{const unsynced=(queue.PENDING||0)+(queue.SYNCING||0)+(queue.FAILED_RETRYABLE||0)+(queue.FAILED_VALIDATION||0)+(queue.CONFLICT||0);const warn=e=>{if(unsynced){e.preventDefault();e.returnValue='Unsynced analysis events remain on this device.'}};addEventListener('beforeunload',warn);return()=>removeEventListener('beforeunload',warn)},[queue]);

 const players=part?.players||[],teamIds=useMemo(()=>[...new Set(players.map(p=>p.team_id))],[players]);
 useEffect(()=>{if(!teamId&&teamIds[0])setTeamId(teamIds[0])},[teamIds,teamId]);
 const selected=players.find(p=>idOf(p)===playerId)||null;
 const status=String(match?.status||'').toUpperCase(),period=String(match?.match_period||'PRE_MATCH').toUpperCase();
 const canLive=status==='LIVE'&&!['HALF_TIME','EXTRA_TIME_BREAK','PENALTY_SHOOTOUT','FULL_TIME','SUSPENDED','ABANDONED'].includes(period);
 const unsynced=(queue.PENDING||0)+(queue.SYNCING||0)+(queue.FAILED_RETRYABLE||0)+(queue.FAILED_VALIDATION||0)+(queue.CONFLICT||0);
 const health=!browserOnline?'OFFLINE':queue.health==='ONLINE'&&connection==='SUBSCRIBED'?'ONLINE':queue.SYNCING>0?'SYNCING':queue.health==='SYNC_ISSUE'?'SYNC ISSUE':connection;
 const events=useMemo(()=>{const optimistic=localRows.filter(r=>r.sync_status!=='SYNCED').map(r=>({id:`local-${r.local_event_id}`,client_event_id:r.local_event_id,idempotency_key:r.idempotency_key,event_type:r.event_type,outcome:r.outcome,player_id:r.player_id,team_id:r.team_id,minute:r.minute,second:r.second,created_at:r.original_created_at,local:true,sync_status:r.sync_status,last_error:r.last_error}));const server=serverEvents.filter(s=>!optimistic.some(o=>o.idempotency_key===s.idempotency_key));return [...optimistic,...server].sort((a,b)=>new Date(b.created_at)-new Date(a.created_at));},[localRows,serverEvents]);

 const clearSpatial=()=>{setOrigin(null);setEnd(null);setReceiverId(null);setPitchStep('ORIGIN')};
 const saveEvent=async(def,pid=playerId)=>{if(!user)return toast.error('AUTHENTICATION REQUIRED');if(!pid)return toast.error('Select an active player');const p=players.find(x=>idOf(x)===pid);if(!p||p.state!=='ACTIVE')return toast.error('PLAYER NO LONGER ACTIVE');if(!canLive)return toast.error(period==='SUSPENDED'?'MATCH SUSPENDED':'Live capture is paused by official match state');if((captureMode==='SPATIAL'||def.location_mode==='REQUIRED')&&!origin){setMobileTab('PITCH');return toast.error('Select pitch origin first');}
 const row=createQueuedEvent({userId:user.id,matchId,teamId:p.team_id,playerId:pid,eventCode:def.code,outcome:def.outcome||def.default_outcome||null,minute:match?.match_minute??0,second:match?.match_clock_second??0,period:match?.match_period||'FIRST_HALF',x:origin?.x??null,y:origin?.y??null,endX:end?.x??null,endY:end?.y??null,receiverPlayerId:receiverId,metadata:{capture_mode:captureMode,command_centre:'PHASE12_1'}});
 try{await syncRef.current.enqueue(row);toast.success(`${def.quick_label||def.name} saved locally`,{duration:800});if(!keep)setPlayerId('');setArmed(null);clearSpatial();}catch(e){toast.error(`OFFLINE STORAGE FAILED: ${e.message}`)}};
 const armEvent=def=>{setArmed(def);if(captureMode==='SPATIAL'||def?.location_mode==='REQUIRED'||def?.supports_end_location){setMobileTab('PITCH');return;} if(playerId)saveEvent(def,playerId);else setMobileTab('PLAYERS')};
 const choosePlayer=pid=>{setPlayerId(pid);const p=players.find(x=>idOf(x)===pid);if(p)setTeamId(p.team_id);if(armed&&captureMode!=='SPATIAL'&&armed.location_mode!=='REQUIRED')saveEvent(armed,pid)};
 const retryOne=async id=>{await updateMutation(id,{sync_status:'PENDING',last_error:null});await refreshLocal();syncRef.current?.sync()};
 const onPitchPoint=pt=>{if(pitchStep==='ORIGIN'){setOrigin(pt);if(armed?.supports_end_location||armed?.code==='PASS'||armed?.code==='CROSS')setPitchStep('DESTINATION')}else{setEnd(pt);setPitchStep('ORIGIN')}};
 const lockedReady=teamIds.length>=2;
 const coverage=diag?.spatial_coverage||diag?.coverage||{};

 if(matchLoading||playersLoading||defsLoading)return <div className="command-loading">Loading Matchday Command Centre…</div>;
 if(!match)return <div className="command-loading">Match not found.</div>;
 if(!lockedReady)return <div className="command-loading"><div><b>MATCH NOT READY</b><span>Both Phase 3 lineups must be locked before live operation.</span></div></div>;

 return <div className={`matchday-command ${fullscreen?'matchday-fullscreen':''}`}>
  <MatchCommandHeader match={match} health={health} unsynced={unsynced} mode={captureMode} setMode={setCaptureMode} theme={theme} setTheme={setTheme} fullscreen={fullscreen} setFullscreen={setFullscreen}/>
  <FootballDetailReport matchId={matchId}/>
  {!sessionRef.current&&<div className="session-banner"><div><b>MATCHDAY SESSION</b><span>Start analysis to activate heartbeat and sync diagnostics.</span></div><button onClick={()=>session.mutate()} disabled={session.isPending}>START ANALYSIS</button></div>}
  {period==='SUSPENDED'&&<div className="state-banner danger">MATCH SUSPENDED · live analytical capture is locked</div>}
  {period==='HALF_TIME'&&<div className="state-banner warning">HALF TIME · review and sync first-half actions</div>}
  <nav className="mobile-command-nav">{['CONTROL','PLAYERS','PITCH','FEED'].map(x=><button key={x} onClick={()=>setMobileTab(x)} className={mobileTab===x?'active':''}>{x}</button>)}</nav>
  {period==='FULL_TIME'?<FullTimeHandoff match={match} eventCount={diag?.events??serverEvents.length} unsynced={unsynced} diag={diag} onReview={()=>navigate(`/matches/${matchId}/statistics`)}/>:<>
  <SelectedPlayerBar player={selected} keep={keep} setKeep={setKeep} onClear={()=>setPlayerId('')}/>
  <main className="command-grid">
   <div className={`command-home mobile-section ${mobileTab==='PLAYERS'?'mobile-active':''}`}><TeamPanel title={`HOME · ${match.home_team_name}`} teamId={match.home_team_id||teamIds[0]} players={players} selectedPlayer={playerId} onSelect={choosePlayer}/></div>
   <div className={`command-centre mobile-section ${mobileTab==='CONTROL'?'mobile-active':''}`}><QuickEventPanel defs={defs} armed={armed} onArm={armEvent} disabled={!canLive}/><div className="mobile-team-switch">{teamIds.map((t,i)=><button key={t} onClick={()=>setTeamId(t)} className={teamId===t?'active':''}>{i===0?`HOME: ${match.home_team_name}`:`AWAY: ${match.away_team_name}`}</button>)}</div></div>
   <div className={`command-away mobile-section ${mobileTab==='PLAYERS'?'mobile-active':''}`}><TeamPanel title={`AWAY · ${match.away_team_name}`} teamId={match.away_team_id||teamIds[1]} players={players} selectedPlayer={playerId} onSelect={choosePlayer}/></div>
   <div className={`command-pitch mobile-section ${mobileTab==='PITCH'?'mobile-active':''}`}><SpatialCapturePanel origin={origin} end={end} step={pitchStep} onPoint={onPitchPoint} onClear={clearSpatial} receiverId={receiverId} setReceiverId={setReceiverId} players={players.filter(p=>p.team_id===teamId)} selectedPlayer={playerId}/>{armed&&origin&&<button className="confirm-spatial" onClick={()=>saveEvent(armed)} disabled={!playerId}>CONFIRM {armed.quick_label||armed.name}</button>}</div>
  </main>
  <section className={`operations-grid mobile-section ${mobileTab==='FEED'?'mobile-active':''}`}><RecentEventFeed events={events} onRetry={retryOne} onUndo={id=>del.mutate(id)}/><SyncStatusPanel health={health} queue={queue} onSync={()=>syncRef.current?.sync()} onRetry={()=>syncRef.current?.retryAll()}/><section className="ops-panel"><div className="ops-title"><span>SPATIAL COVERAGE</span><strong>{coverage.overall??coverage.coverage_percent??'—'}%</strong></div><div className="coverage-bars"><Coverage label="Shots" value={coverage.shots??coverage.shot_location_percent}/><Coverage label="Pass origin" value={coverage.pass_origin??coverage.pass_origin_percent}/><Coverage label="Pass destination" value={coverage.pass_destination??coverage.pass_destination_percent}/><Coverage label="Receiver" value={coverage.receiver??coverage.receiver_percent}/></div></section><section className="ops-panel"><div className="ops-title"><span>MATCH TOOLS</span><strong>Operational</strong></div><div className="tool-links"><button onClick={()=>navigate(`/match-documents?match=${matchId}`)}>Match Sheet</button><button onClick={()=>navigate(`/matches/${matchId}`)}>Normal Match Centre</button><button onClick={()=>navigate(`/matches/${matchId}/statistics`)}>Statistics</button></div></section></section>
  </>}
 </div>;
}

function Coverage({label,value}){const n=Math.max(0,Math.min(100,Number(value)||0));return <div><div><span>{label}</span><b>{Number.isFinite(Number(value))?`${Math.round(n)}%`:'—'}</b></div><i><em style={{width:`${n}%`}}/></i></div>}
