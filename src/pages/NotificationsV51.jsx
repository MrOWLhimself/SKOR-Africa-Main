import TelegramAccountLink from "@/components/notifications/TelegramAccountLink";
import React,{useEffect,useState}from'react';
import{Bell,CheckCheck,Smartphone,Goal,Flag,Timer,ClipboardList,Trophy,Newspaper,ShieldAlert,CalendarClock,Sparkles,ChevronRight}from'lucide-react';
import{useAuth}from'@/lib/AuthContext';
import{getNotificationPreferences,listNotifications,markNotification,markAllNotifications,saveNotificationPreferences}from'@/lib/notificationsV51';
import{useQueryClient}from'@tanstack/react-query';
import PushAlertsButton from'@/components/notifications/PushAlertsButton';
import{clearTrayNotifications}from'@/lib/appBadge';
import{supabase}from'@/lib/supabase';
const defaults={telegram:true,in_app:true,email:true,web_push:true,match_reminders:true,results:true,missions:true,rewards:true,club_activity:true,competition_updates:true,sponsor_campaigns:true};
export default function NotificationsV51(){const{user}=useAuth();const qc=useQueryClient();const[hasLivePush,setHasLivePush]=useState(false);useEffect(()=>{supabase.from('notification_preferences').select('push_live').limit(1).then(({error})=>setHasLivePush(!error))},[]);const markAll=async()=>{try{await markAllNotifications(user.id);setItems(list=>list.map(n=>n.read_at?n:{...n,read_at:new Date().toISOString()}));qc.invalidateQueries({queryKey:['notification-unread',user.id]});setNote('All alerts marked as read.')}catch(e){setNote(e.message)}};const[items,setItems]=useState([]),[prefs,setPrefs]=useState(defaults),[busy,setBusy]=useState(true),[note,setNote]=useState('');const load=async()=>{setBusy(true);try{const[n,p]=await Promise.all([listNotifications(),getNotificationPreferences(user.id)]);setItems(n);setPrefs({...defaults,...(p||{})})}catch(e){setNote(e.message)}finally{setBusy(false)}};useEffect(()=>{if(user?.id)load()},[user?.id]);useEffect(()=>{clearTrayNotifications()},[]);const save=async(next)=>{setPrefs(next);try{await saveNotificationPreferences(user.id,next);setNote('Notification preferences saved.')}catch(e){setNote(e.message)}};return <div className="min-h-screen bg-[#080d0a] text-white"><div className="mx-auto max-w-6xl px-4 py-8 space-y-6"><header><p className="text-[10px] font-black tracking-[.2em] text-[#BFFE00]">SKOR NOTIFICATION CENTRE</p><h1 className="mt-2 text-4xl font-black">Your sports alerts</h1><p className="mt-2 text-white/40">Control match, result, club, mission and sponsor alerts in one place.</p></header>{note&&<div className="rounded-xl border border-white/10 bg-white/[.03] p-3 text-sm text-white/60">{note}</div>}<div className="grid gap-5 lg:grid-cols-[1.2fr_.8fr]"><section className="rounded-3xl border border-white/10 bg-white/[.025] overflow-hidden"><div className="flex items-center gap-2 border-b border-white/10 p-5"><Bell size={18} className="text-[#BFFE00]"/><h2 className="font-black">Inbox</h2><SoundToggle/>{items.some(n=>!n.read_at)&&<button type="button" onClick={markAll} className="ml-auto min-h-11 rounded-xl border border-white/15 px-3 text-xs font-bold text-[#BFFE00]">Mark all as read</button>}</div>{busy?<p className="p-5 text-white/40">Loading alerts...</p>:items.length?<Inbox items={items} open={async n=>{if(!n.read_at){await markNotification(n.id);setItems(x=>x.map(i=>i.id===n.id?{...i,read_at:new Date().toISOString()}:i));qc.invalidateQueries({queryKey:['notification-unread',user.id]})}if(n.action_url)location.href=n.action_url}}/>:<div className="p-10 text-center text-white/35"><CheckCheck className="mx-auto mb-3"/>No notifications yet.</div>}</section><section className="rounded-3xl border border-white/10 bg-white/[.025] p-5"><div className="flex items-center gap-2"><Smartphone size={18} className="text-[#BFFE00]"/><h2 className="font-black">Alert settings</h2></div><p className="mt-1 text-xs text-white/40">Changes save as you tap.</p>
<div className="mt-4 overflow-hidden rounded-2xl border border-[#BFFE00]/25 bg-gradient-to-br from-[#BFFE00]/[.09] to-transparent"><div className="p-4"><p className="flex items-center gap-2 text-sm font-black"><span className="relative flex h-2.5 w-2.5"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#FF3B30] opacity-60"/><span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[#FF3B30]"/></span>On your phone</p><p className="mt-1 mb-3 text-xs leading-5 text-white/55">Alerts on your lock screen, even when SKOR is closed. On Android the app icon shows a red dot while an alert is waiting.</p><PushAlertsButton onChange={load}/></div>
<div className="divide-y divide-white/[.06] border-t border-white/[.08] bg-black/20"><PrefSwitch label="Results and reminders" hint="Full-time scores, match reminders and personal notices" on={!!prefs.web_push} onChange={v=>save({...prefs,web_push:v})}/>{hasLivePush&&<PrefSwitch label="Goals, kick-off and half time" hint="Live moments from competitions you follow (at most 8 a day)" live on={!!prefs.push_live} disabled={!prefs.web_push} onChange={v=>save({...prefs,push_live:v})}/>}</div></div>
<PrefGroup title="Also send to">{[['in_app','This inbox','The bell and the list above'],['email','Email','Full-time results to your verified email'],['telegram','Telegram','Goals and results in the SKOR bot']].map(([k,l,h])=><PrefSwitch key={k} label={l} hint={h} on={!!prefs[k]} onChange={v=>save({...prefs,[k]:v})}/>)}</PrefGroup>
<PrefGroup title="Alert me about">{[['results','Results','Final scores of matches you follow'],['match_reminders','Match reminders','Before your teams and competitions play'],['competition_updates','Competition news','Fixtures, tables and announcements'],['club_activity','Club activity','Squad, lineup and club role updates'],['missions','Fan missions','Daily streak and predictions'],['rewards','Rewards','Points and prizes you earn'],['sponsor_campaigns','Partner offers','Offers from SKOR partners']].map(([k,l,h])=><PrefSwitch key={k} label={l} hint={h} on={!!prefs[k]} onChange={v=>save({...prefs,[k]:v})}/>)}</PrefGroup>
<TelegramAccountLink/></section></div></div></div>}

// Chime + vibration when a new notification arrives (see NotificationBell). Remembered on this device.
function SoundToggle(){const[on,setOn]=useState(()=>{try{return localStorage.getItem('skor-notification-sound')!=='off'}catch{return true}});const flip=()=>{const next=!on;setOn(next);try{localStorage.setItem('skor-notification-sound',next?'on':'off')}catch{/* storage blocked */}if(next)import('@/components/layout/NotificationBell').then(m=>m.alertNewNotification())};return <button type="button" onClick={flip} aria-pressed={on} className="ml-3 min-h-9 rounded-full border border-white/15 px-3 text-xs font-bold text-white/70">{on?'Sound on':'Sound off'}</button>}

// Alerts that need someone to do something come first; live match updates (one per match) next; the rest last.
export const isActionAlert = (t = "") => /^(lineup_|squad_|team_registered|discipline_|transfer|club_role|club_claim|match_desk|registration)/.test(t);
const isMatchAlert = (t = "") => /^match_(live|goals|halftime|fulltime)$/.test(t);
function Inbox({ items, open }) {
  const [tab, setTab] = useState("all");
  const action = items.filter(n => isActionAlert(n.type)), matches = items.filter(n => isMatchAlert(n.type)), other = items.filter(n => !isActionAlert(n.type) && !isMatchAlert(n.type));
  const unread = list => list.filter(n => !n.read_at).length;
  const groups = tab === "action" ? [["Needs your action", action]] : tab === "matches" ? [["Match updates", matches]] : [["Needs your action", action], ["Match updates", matches], ["Other", other]];
  return <div>
    <div className="flex gap-2 overflow-x-auto border-b border-white/10 px-5 py-3">{[["all", "All", unread(items)], ["action", "Needs action", unread(action)], ["matches", "Matches", unread(matches)]].map(([k, l, c]) => <button key={k} type="button" onClick={() => setTab(k)} className={`min-h-9 shrink-0 rounded-full px-3 text-xs font-bold ${tab === k ? "bg-[#BFFE00] text-black" : "border border-white/15 text-white/60"}`}>{l}{c ? ` (${c})` : ""}</button>)}</div>
    {groups.map(([title, list]) => list.length ? <div key={title}>
      <p className="bg-white/[.02] px-5 py-2 text-[10px] font-black uppercase tracking-[.18em] text-white/40">{title}</p>
      <div className="divide-y divide-white/[.06]">{list.map(n => { const look = alertLook(n.type); const Icon = look.icon; const fresh = !n.read_at; return <button key={n.id} type="button" onClick={() => open(n)} className={`group flex w-full items-start gap-3 px-4 py-4 text-left transition-colors hover:bg-white/[.035] sm:px-5 ${fresh ? "bg-white/[.02]" : ""}`}>
        <span className={`mt-0.5 grid h-10 w-10 shrink-0 place-items-center rounded-2xl border ${fresh ? look.ring : "border-white/10 bg-white/[.03] text-white/35"}`}><Icon size={18} /></span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2"><span className={`text-[9px] font-black uppercase tracking-[.18em] ${fresh ? look.text : "text-white/30"}`}>{look.label}</span><span className="text-[10px] text-white/30">· {timeAgo(n.created_at)}</span></span>
          <span className={`mt-0.5 block font-bold leading-snug ${fresh ? "text-white" : "text-white/55"}`}>{n.title}</span>
          {n.body && <span className="mt-1 block text-sm leading-5 text-white/40 line-clamp-2">{n.body}</span>}
        </span>
        <span className="flex shrink-0 flex-col items-end gap-2 pt-1">{fresh && <span className="h-2.5 w-2.5 rounded-full bg-[#FF3B30] shadow-[0_0_10px_rgba(255,59,48,.6)]" />}{n.action_url && <ChevronRight size={16} className="text-white/20 group-hover:text-white/50" />}</span>
      </button>; })}</div>
    </div> : (tab !== "all" ? <p key={title} className="p-8 text-center text-sm text-white/35">Nothing here.</p> : null))}
  </div>;
}

// Icon, colour and short label for each alert type in the inbox.
const LOOKS = [
  [/^match_goals?$/, { icon: Goal, label: "Goal", ring: "border-[#BFFE00]/40 bg-[#BFFE00]/10 text-[#BFFE00]", text: "text-[#BFFE00]" }],
  [/^match_(live|halftime|fulltime)$/, { icon: Timer, label: "Match", ring: "border-sky-400/40 bg-sky-400/10 text-sky-300", text: "text-sky-300" }],
  [/^discipline_/, { icon: ShieldAlert, label: "Discipline", ring: "border-amber-400/40 bg-amber-400/10 text-amber-300", text: "text-amber-300" }],
  [/^(lineup_|squad_|team_registered|team_joined|registration|transfer|club_role|club_claim|match_desk|assignment|referee_)/, { icon: ClipboardList, label: "Action needed", ring: "border-[#FF3B30]/40 bg-[#FF3B30]/10 text-[#FF6B61]", text: "text-[#FF6B61]" }],
  [/(reminder|deadline)/, { icon: CalendarClock, label: "Coming up", ring: "border-violet-400/40 bg-violet-400/10 text-violet-300", text: "text-violet-300" }],
  [/^(totw|potm|fan_motm|certificate|prediction|acca)/, { icon: Trophy, label: "Awards & fan", ring: "border-yellow-400/40 bg-yellow-400/10 text-yellow-300", text: "text-yellow-300" }],
  [/^(publication|news|story)/, { icon: Newspaper, label: "News", ring: "border-white/25 bg-white/10 text-white", text: "text-white/70" }],
  [/^weekly_recap$/, { icon: Sparkles, label: "Your week", ring: "border-[#BFFE00]/40 bg-[#BFFE00]/10 text-[#BFFE00]", text: "text-[#BFFE00]" }],
];
const DEFAULT_LOOK = { icon: Flag, label: "SKOR", ring: "border-white/20 bg-white/[.06] text-white/80", text: "text-white/60" };
export const alertLook = (t = "") => (LOOKS.find(([re]) => re.test(t)) || [null, DEFAULT_LOOK])[1];
function timeAgo(at) {
  const s = Math.max(0, (Date.now() - new Date(at).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 604800) return `${Math.floor(s / 86400)}d ago`;
  return new Date(at).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}


// Settings rows: a label, a short line of help and a switch.
function PrefGroup({ title, children }) {
  return <div className="mt-5"><p className="mb-2 px-1 text-[10px] font-black uppercase tracking-[.18em] text-white/40">{title}</p><div className="divide-y divide-white/[.06] overflow-hidden rounded-2xl border border-white/[.08] bg-white/[.02]">{children}</div></div>;
}
function PrefSwitch({ label, hint, on, onChange, live = false, disabled = false }) {
  return <button type="button" role="switch" aria-checked={on} disabled={disabled} onClick={() => onChange(!on)} className="flex min-h-[60px] w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-white/[.03] disabled:opacity-40">
    <span className="min-w-0 flex-1"><span className="flex items-center gap-2 text-sm font-bold">{label}{live && <span className="rounded bg-[#FF3B30] px-1.5 py-px text-[9px] font-black tracking-wider text-white">LIVE</span>}</span>{hint && <span className="mt-0.5 block text-xs leading-4 text-white/40">{hint}</span>}</span>
    <span aria-hidden="true" className={`relative h-7 w-12 shrink-0 rounded-full transition-colors duration-200 ${on ? "bg-[#BFFE00]" : "bg-white/15"}`}><span className={`absolute top-0.5 h-6 w-6 rounded-full shadow-md transition-all duration-200 ${on ? "left-[22px] bg-black" : "left-0.5 bg-white"}`}/></span>
  </button>;
}
