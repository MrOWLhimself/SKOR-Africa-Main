import React, { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, CheckCircle2, Clock3, RotateCcw, Search, ShieldCheck, UserRoundCheck } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { toast } from "sonner";

const V18_SPORTS = new Set(["futsal", "handball", "hockey", "rugby", "beach-volleyball", "basketball-3x3"]);
const C = "w-full rounded-xl border border-black/10 bg-[#F6F7F5] px-3 py-2.5 text-sm text-black outline-none";
const title = value => String(value || "").replaceAll("_", " ").replaceAll("-", " ").replace(/\b\w/g, char => char.toUpperCase());
const GROUPS = {
  futsal: [["Scoring", ["goal", "own_goal", "penalty", "shootout_score"]], ["Discipline", ["foul", "accumulated_foul", "yellow_card", "red_card"]], ["Control", ["assist", "timeout", "substitution"]]],
  handball: [["Scoring", ["goal", "seven_metre_goal", "seven_metre_miss"]], ["Performance", ["assist", "save", "turnover"]], ["Discipline", ["warning", "two_minute_suspension", "red_card", "blue_card"]], ["Control", ["timeout"]]],
  hockey: [["Scoring", ["goal", "penalty_stroke", "shootout_score"]], ["Attack", ["assist", "penalty_corner"]], ["Discipline", ["green_card", "yellow_card", "red_card"]], ["Control", ["substitution"]]],
  rugby: [["Scoring", ["try", "conversion", "penalty_goal", "drop_goal"]], ["Discipline", ["yellow_card", "red_card", "sin_bin"]], ["Control", ["substitution", "tmo_decision"]]],
  "beach-volleyball": [["Rally", ["point", "unit_won"]], ["Control", ["timeout", "side_switch", "injury"]], ["Decision", ["penalty", "retirement", "walkover"]]],
  "basketball-3x3": [["Scoring", ["one_point", "two_point", "free_throw"]], ["Performance", ["rebound", "assist", "steal", "block", "turnover"]], ["Discipline", ["foul", "technical_foul", "unsportsmanlike_foul"]], ["Control", ["timeout", "substitution"]]],
};

export default function UniversalSportOperatorConsole({ sportSlug, runtime, events = [], institutions = [], athletes = [], onRefresh }) {
  const qc = useQueryClient();
  const [eventId, setEventId] = useState("");
  const [side, setSide] = useState("");
  const [athleteId, setAthleteId] = useState("");
  const [query, setQuery] = useState("");
  const [unit, setUnit] = useState("1");
  const [clock, setClock] = useState("");
  const [busy, setBusy] = useState("");
  const [official, setOfficial] = useState({ name: "", role: runtime?.officials_schema?.[0] || "chief_official" });
  const [review, setReview] = useState({ type: "correction", reason: "" });
  const event = events.find(item => String(item.id) === String(eventId)) || events[0];
  const activeEventId = event?.id || "";
  const sides = [event?.home_participant_id, event?.away_participant_id].filter(Boolean);
  const sideInstitutions = institutions.filter(item => sides.includes(item.id));
  const availableAthletes = useMemo(() => athletes.filter(item => (!side || String(item.institution_id) === String(side)) && (!query || item.full_name?.toLowerCase().includes(query.toLowerCase()))), [athletes, side, query]);
  const actionGroups = GROUPS[sportSlug] || [["Events", runtime?.event_types || []]];
  const allowed = new Set(runtime?.event_types || []);
  const officialRoles = runtime?.officials_schema || ["chief_official"];
  const selectedOfficialRole = officialRoles.includes(official.role) ? official.role : officialRoles[0];
  const { data: actions = [] } = useQuery({ queryKey: ["sport-operator-actions", activeEventId], enabled: !!activeEventId, queryFn: async () => { const { data, error } = await supabase.from("sport_engine_event_actions").select("*").eq("event_id", activeEventId).order("recorded_at", { ascending: false }).limit(80); if (error) throw error; return data || []; }, refetchInterval: 10000 });
  const { data: officials = [] } = useQuery({ queryKey: ["sport-operator-officials", activeEventId], enabled: !!activeEventId, queryFn: async () => { const { data, error } = await supabase.from("sport_engine_event_officials").select("*").eq("event_id", activeEventId).order("is_chief", { ascending: false }); if (error) throw error; return data || []; } });
  if (!V18_SPORTS.has(sportSlug)) return null;
  const refresh = () => { qc.invalidateQueries({ queryKey: ["sport-operator-actions", activeEventId] }); qc.invalidateQueries({ queryKey: ["sport-operator-officials", activeEventId] }); onRefresh?.(); };
  const record = async actionType => {
    if (!activeEventId) return toast.error("Choose an event first.");
    setBusy(actionType);
    const selected = athletes.find(item => String(item.id) === String(athleteId));
    const { error } = await supabase.rpc("record_sport_engine_action", { p_event_id: activeEventId, p_action_type: actionType, p_participant_id: selected?.id || side || null, p_team_id: side || null, p_athlete_id: selected?.sport_person_id || selected?.profile_id || selected?.id || null, p_unit_number: Number(unit) || null, p_clock_value: clock || null, p_value: null, p_secondary_value: null, p_detail: { athlete_name: selected?.full_name || null, sport_slug: sportSlug, source: "v18_operator_console" } });
    setBusy("");
    if (error) return toast.error(error.message);
    toast.success(title(actionType) + " recorded."); refresh();
  };
  const addOfficial = async () => {
    if (!activeEventId || !official.name.trim()) return toast.error("Event and official name are required.");
    const { error } = await supabase.rpc("assign_sport_engine_official", { p_event_id: activeEventId, p_official_name: official.name.trim(), p_role_code: selectedOfficialRole, p_official_id: null, p_accreditation_code: null, p_is_chief: officials.length === 0, p_metadata: { source: "v18_operator_console" } });
    if (error) return toast.error(error.message);
    setOfficial({ ...official, name: "" }); refresh(); toast.success("Official assigned.");
  };
  const submitReview = async () => {
    if (!activeEventId || !review.reason.trim()) return toast.error("Enter the reason for this review.");
    const { error } = await supabase.rpc("submit_sport_engine_result_review", { p_event_id: activeEventId, p_review_type: review.type, p_reason: review.reason.trim(), p_proposed_result: {} });
    if (error) return toast.error(error.message);
    setReview({ ...review, reason: "" }); toast.success("Review opened with an audit record.");
  };
  const selectedName = institutions.find(item => String(item.id) === String(side))?.short_name || institutions.find(item => String(item.id) === String(side))?.name;
  return <section className="overflow-hidden rounded-3xl border border-white/10 bg-[#F6F7F5] text-[#101612]">
    <header className="border-b border-black/10 bg-white px-4 py-4 sm:px-6"><div className="flex flex-wrap items-center justify-between gap-4"><div><p className="text-[10px] font-black uppercase tracking-[.2em] text-[#53705d]">SKOR universal operator</p><h2 className="mt-1 text-2xl font-black">{title(sportSlug)} match control</h2></div><div className="flex items-center gap-3"><span className="rounded-full bg-emerald-50 px-3 py-1.5 text-[10px] font-black uppercase text-emerald-700"><ShieldCheck className="mr-1 inline h-3 w-3"/>V18 synced</span><span className="font-mono text-xl font-black">{clock || "00:00"}</span></div></div>
      <select className="mt-4 w-full rounded-xl border border-black/10 bg-[#F5F6F4] px-3 py-3 text-sm font-bold" value={activeEventId} onChange={e => { setEventId(e.target.value); setSide(""); setAthleteId(""); }}><option value="">Select event</option>{events.map(item => <option key={item.id} value={item.id}>{item.title} · {item.home_name || "Side A"} vs {item.away_name || "Side B"}</option>)}</select>
    </header>
    <div className="grid min-h-[620px] xl:grid-cols-[280px_minmax(300px,.85fr)_minmax(360px,1.1fr)]">
      <aside className="border-b border-black/10 bg-white p-4 xl:border-b-0 xl:border-r"><p className="text-[10px] font-black uppercase tracking-widest text-black/40">Participants</p><div className="mt-3 grid grid-cols-2 gap-2">{sideInstitutions.map(item => <button key={item.id} onClick={() => { setSide(item.id); setAthleteId(""); }} className={"rounded-xl border p-3 text-left " + (side === item.id ? "border-[#198754] bg-[#198754] text-white" : "border-black/10 bg-[#F6F7F5]")}><b>{item.short_name || item.name}</b><small className="mt-1 block opacity-55">Select side</small></button>)}</div>
        <div className="relative mt-4"><Search className="absolute left-3 top-3 h-4 w-4 text-black/35"/><input className="w-full rounded-xl border border-black/10 bg-[#F6F7F5] py-2.5 pl-9 pr-3 text-sm" placeholder="Search athlete" value={query} onChange={e => setQuery(e.target.value)}/></div>
        <div className="mt-3 max-h-[410px] space-y-1 overflow-y-auto">{availableAthletes.map(item => <button key={item.id} onClick={() => { setAthleteId(item.id); setSide(item.institution_id || side); }} className={"w-full rounded-xl px-3 py-2.5 text-left text-sm " + (athleteId === item.id ? "bg-[#E8F8EE] ring-1 ring-[#198754]" : "hover:bg-black/[.035]")}><b>{item.full_name}</b><small className="block text-black/40">{institutions.find(inst => inst.id === item.institution_id)?.short_name || "Participant"}</small></button>)}</div>
        <div className="mt-4 rounded-xl bg-[#F3F4F2] p-3 text-xs text-black/45"><b className="text-black/70">{selectedName || "No side selected"}</b><br/>{athletes.find(item => item.id === athleteId)?.full_name || "No athlete selected"}</div>
      </aside>
      <div className="border-b border-black/10 p-4 sm:p-5 xl:border-b-0 xl:border-r"><div className="grid grid-cols-2 gap-2"><label className="text-xs font-bold text-black/50">Unit or period<input className="mt-1 w-full rounded-xl border border-black/10 px-3 py-2.5 text-black" type="number" min="1" value={unit} onChange={e => setUnit(e.target.value)}/></label><label className="text-xs font-bold text-black/50">Clock value<input className="mt-1 w-full rounded-xl border border-black/10 px-3 py-2.5 font-mono text-black" placeholder="08:42" value={clock} onChange={e => setClock(e.target.value)}/></label></div>
        <div className="mt-5 rounded-2xl border border-black/10 bg-[#173D2B] p-5 text-white"><div className="flex items-center justify-between"><span className="text-xs font-black uppercase tracking-widest text-white/55">Event state</span><Clock3 className="h-4 w-4 text-[#BFFE00]"/></div><p className="mt-5 text-3xl font-black">{event?.status ? title(event.status) : "Select event"}</p><p className="mt-2 text-sm text-white/50">{event?.home_name || "Side A"} <b className="px-2 text-[#BFFE00]">{event?.home_score ?? 0} : {event?.away_score ?? 0}</b> {event?.away_name || "Side B"}</p></div>
        <p className="mt-4 text-[10px] font-black uppercase tracking-widest text-black/40">Recent actions</p><div className="mt-2 max-h-[340px] divide-y divide-black/5 overflow-y-auto rounded-2xl border border-black/10 bg-white">{actions.length ? actions.map(item => <div key={item.id} className="flex items-center gap-3 p-3"><Activity className="h-4 w-4 text-[#198754]"/><div className="min-w-0 flex-1"><b className="block truncate text-sm">{title(item.action_type)}</b><small className="text-black/40">{item.detail?.athlete_name || institutions.find(inst => String(inst.id) === String(item.team_id))?.short_name || "Event"} · {item.clock_value || "Unit " + (item.unit_number || 1)}</small></div><span className="text-[9px] font-black uppercase text-emerald-700">{item.status}</span></div>) : <p className="p-5 text-sm text-black/35">No actions recorded.</p>}</div>
      </div>
      <div className="p-4 sm:p-5"><p className="text-[10px] font-black uppercase tracking-widest text-black/40">Sport actions</p><div className="mt-3 max-h-[500px] space-y-4 overflow-y-auto pr-1">{actionGroups.map(([group, actionTypes]) => <div key={group} className="rounded-2xl border border-black/10 bg-white p-3"><p className="mb-2 text-[10px] font-black uppercase tracking-widest text-black/45">{group}</p><div className="grid grid-cols-2 gap-2">{actionTypes.filter(action => allowed.has(action)).map(action => <button key={action} disabled={busy === action || !activeEventId} onClick={() => record(action)} className="min-h-12 rounded-xl bg-[#E8580C] px-3 py-2 text-xs font-black text-white transition hover:bg-[#C94705] disabled:opacity-35">{busy === action ? "Saving..." : title(action)}</button>)}</div></div>)}</div>
        <div className="mt-5 grid gap-3 lg:grid-cols-2"><div className="rounded-2xl border border-black/10 bg-white p-3"><p className="text-[10px] font-black uppercase text-black/40"><UserRoundCheck className="mr-1 inline h-3.5 w-3.5"/>Officials</p><input className={C + " mt-2"} placeholder="Official name" value={official.name} onChange={e => setOfficial({ ...official, name: e.target.value })}/><select className={C + " mt-2"} value={selectedOfficialRole} onChange={e => setOfficial({ ...official, role: e.target.value })}>{officialRoles.map(role => <option key={role} value={role}>{title(role)}</option>)}</select><button onClick={addOfficial} className="mt-2 w-full rounded-xl bg-[#173D2B] py-2.5 text-xs font-black text-white">Assign official</button><p className="mt-2 text-[10px] text-black/40">{officials.map(item => item.official_name + " (" + title(item.role_code) + ")").join(", ") || "No officials assigned"}</p></div>
          <div className="rounded-2xl border border-black/10 bg-white p-3"><p className="text-[10px] font-black uppercase text-black/40"><RotateCcw className="mr-1 inline h-3.5 w-3.5"/>Review</p><select className={C + " mt-2"} value={review.type} onChange={e => setReview({ ...review, type: e.target.value })}>{["correction","protest","appeal","technical_review"].map(typeValue => <option key={typeValue} value={typeValue}>{title(typeValue)}</option>)}</select><input className={C + " mt-2"} placeholder="Reason" value={review.reason} onChange={e => setReview({ ...review, reason: e.target.value })}/><button onClick={submitReview} className="mt-2 w-full rounded-xl border border-black/10 py-2.5 text-xs font-black">Open review</button></div></div>
        <div className="mt-3 flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-xs text-emerald-800"><CheckCircle2 className="h-4 w-4"/>Actions are validated against the {title(sportSlug)} contract and stored in the V18 audit ledger.</div>
      </div>
    </div>
  </section>;
}
