import React, { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import { CheckCircle2, Loader2, Mail, Shield, Users } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/AuthContext";
import { getPublicSportsRow, getPublicSportsRows } from "@/lib/publicSportsCatalog";

const field = "mt-1.5 min-h-12 w-full rounded-xl border border-white/10 bg-[#111711] px-3 text-white placeholder:text-white/30";
const intake = async (body) => {
  const { data, error } = await supabase.functions.invoke("public-join-intake-v1", { body: { action: "club_competition", ...body } });
  if (error) {
    let msg = error.message;
    try { msg = (await error.context?.json())?.error || msg; } catch { /* keep message */ }
    throw new Error(msg);
  }
  if (data && data.success === false) throw new Error(data.error || "Could not join");
  return data;
};

/**
 * One straight process to join a competition:
 * club name + email -> 6-digit code from the email -> joined (club, team in the competition and registration created).
 * People who already manage a club on SKOR can pick it instead.
 */
export default function CompetitionClubJoin() {
  const { slug } = useParams();
  const { user } = useAuth();
  const qc = useQueryClient();
  const { data: competition, isLoading } = useQuery({ queryKey: ["competition-join", slug], queryFn: () => getPublicSportsRow("competitions", { slug }) });
  const { data: tournament } = useQuery({ queryKey: ["competition-join-tournament", competition?.id], enabled: !!competition?.id,
    queryFn: async () => (await getPublicSportsRows("tournaments", { competition_id: competition.id }, 1))[0] || null });
  const { data: managedClubs = [] } = useQuery({ queryKey: ["competition-join-clubs", user?.id], enabled: !!user, queryFn: async () => {
    const email = (user.email || "").toLowerCase();
    const { data, error } = await supabase.from("clubs").select("id,name,slug,logo_url").or(`owner_user_id.eq.${user.id}${email ? `,manager_email.ilike.${email}` : ""}`);
    if (error) throw error;
    return (data || []).sort((a, b) => a.name.localeCompare(b.name));
  } });

  const [mode, setMode] = useState("form"); // form | code | done | existing
  const [f, setF] = useState({ club_name: "", manager_name: "", manager_email: "", manager_phone: "", city: "" });
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [check, setCheck] = useState(null); // live name check
  const [joined, setJoined] = useState(null);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  useEffect(() => { if (user?.email && !f.manager_email) set("manager_email", user.email); }, [user]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (user && managedClubs.length && mode === "form" && !f.club_name) setMode("existing"); }, [managedClubs.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // Live check while typing: is the club name free in this competition?
  useEffect(() => {
    setCheck(null);
    const name = f.club_name.trim(), email = f.manager_email.trim();
    if (!tournament?.id || name.length < 3 || !email.includes("@")) return undefined;
    const t = setTimeout(async () => {
      try { await intake({ dry_run: true, tournament_id: tournament.id, competition_id: competition?.id, club_name: name, manager_email: email }); setCheck({ ok: true }); }
      catch (e) { setCheck({ ok: false, msg: e.message }); }
    }, 700);
    return () => clearTimeout(t);
  }, [f.club_name, f.manager_email, tournament?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const returnPath = `/competition/${competition?.slug || slug}?joined=1`;
  const submit = async (e) => {
    e.preventDefault();
    if (!tournament) return toast.error("This competition is not open for teams yet.");
    setBusy(true);
    try {
      const r = await intake({ tournament_id: tournament.id, competition_id: competition.id, ...f, return_path: returnPath });
      setJoined(r);
      if (user && user.email?.toLowerCase() === f.manager_email.trim().toLowerCase()) { await finish(); return; }
      setMode("code");
    } catch (err) { toast.error(err.message); } finally { setBusy(false); }
  };
  const finish = async () => {
    const { data, error } = await supabase.rpc("claim_my_join_intakes");
    if (error) throw error;
    qc.invalidateQueries();
    setJoined((j) => ({ ...(j || {}), claimed: data }));
    setMode("done");
  };
  const verify = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const { error } = await supabase.auth.verifyOtp({ email: f.manager_email.trim().toLowerCase(), token: code.trim(), type: "email" });
      if (error) throw new Error(error.message.includes("expired") ? "That code has expired. Tap resend." : "That code is not right. Check the email and try again.");
      await finish();
    } catch (err) { toast.error(err.message); } finally { setBusy(false); }
  };
  const resend = async () => {
    setBusy(true);
    try { await intake({ tournament_id: tournament.id, competition_id: competition.id, ...f, return_path: returnPath }); toast.success("New code sent"); }
    catch (err) { toast.error(err.message); } finally { setBusy(false); }
  };
  const joinWithClub = async (club) => {
    setBusy(true);
    try {
      await intake({ tournament_id: tournament.id, competition_id: competition.id, club_name: club.name, manager_email: user.email, return_path: returnPath });
      await finish(); setJoined((j) => ({ ...(j || {}), club_name: club.name }));
    } catch (err) { toast.error(err.message); } finally { setBusy(false); }
  };

  const header = useMemo(() => competition && (
    <>{competition.logo_url && <img src={competition.logo_url} alt="" className="mx-auto h-20 w-20 rounded-2xl object-cover" />}
      <p className="mt-5 text-[10px] font-black tracking-[.18em] text-[#BFFE00]">COMPETITION INVITATION</p>
      <h1 className="mt-2 text-3xl font-black sm:text-4xl">Join {competition.name}</h1>
      <p className="mt-1 text-sm text-white/50">{[competition.sport, competition.location_city].filter(Boolean).join(" · ")}</p></>
  ), [competition]);

  if (isLoading) return <Shell><Loader2 className="mx-auto h-6 w-6 animate-spin text-[#BFFE00]" /></Shell>;
  if (!competition) return <Shell><Card><Shield className="mx-auto h-12 w-12 text-[#BFFE00]" /><h1 className="mt-4 text-3xl font-black">Invitation unavailable</h1><p className="mt-2 text-white/50">This competition link is invalid or no longer available.</p></Card></Shell>;

  if (mode === "done") return (
    <Shell><Card>
      <CheckCircle2 className="mx-auto h-14 w-14 text-[#BFFE00]" />
      <p className="mt-5 text-[10px] font-black tracking-[.18em] text-[#BFFE00]">YOU'RE IN</p>
      <h1 className="mt-2 text-3xl font-black">{joined?.club_name || f.club_name} has joined {competition.name}</h1>
      <p className="mt-3 text-sm leading-6 text-white/60">Your club and team are set up. The organiser has been told and will confirm your place. Next, add your players.</p>
      <div className="mt-6 grid gap-2">
        <Link to={returnPath} className="rounded-xl bg-[#BFFE00] px-4 py-3 font-black text-black">Go to the competition</Link>
        <Link to="/dashboard" className="flex items-center justify-center gap-2 rounded-xl border border-white/15 px-4 py-3 font-bold"><Users size={16} />Add players</Link>
      </div>
    </Card></Shell>
  );

  if (mode === "code") return (
    <Shell><Card>
      <Mail className="mx-auto h-12 w-12 text-[#BFFE00]" />
      <h1 className="mt-4 text-3xl font-black">Check your email</h1>
      <p className="mt-2 text-sm leading-6 text-white/60">We sent a 6-digit code to <b className="text-white">{f.manager_email}</b>. Enter it here, or tap the link in the email.</p>
      <form onSubmit={verify} className="mt-6 text-left">
        <input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" placeholder="123456" aria-label="6-digit code"
          className={`${field} text-center text-2xl font-black tracking-[.5em]`} />
        <button type="submit" disabled={code.length !== 6 || busy} className="mt-4 w-full rounded-xl bg-[#BFFE00] px-4 py-3 font-black text-black disabled:opacity-40">{busy ? "Checking…" : "Verify and join"}</button>
      </form>
      <div className="mt-4 flex justify-center gap-4 text-xs font-bold text-white/50">
        <button type="button" onClick={resend} disabled={busy}>Resend code</button>
        <button type="button" onClick={() => setMode("form")}>Change email</button>
      </div>
    </Card></Shell>
  );

  if (mode === "existing") return (
    <Shell><Card>{header}
      <p className="mt-6 text-left text-xs font-bold text-white/60">Choose the club you're entering</p>
      <div className="mt-2 grid gap-2">{managedClubs.map((c) => (
        <button key={c.id} type="button" disabled={busy} onClick={() => joinWithClub(c)} className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[.03] p-3 text-left hover:border-[#BFFE00] disabled:opacity-50">
          {c.logo_url ? <img src={c.logo_url} alt="" className="h-10 w-10 rounded-lg object-cover" /> : <span className="grid h-10 w-10 place-items-center rounded-lg bg-white/10 font-black">{c.name[0]}</span>}
          <span className="font-bold">{c.name}</span></button>))}</div>
      <button type="button" onClick={() => setMode("form")} className="mt-4 text-sm font-bold text-[#BFFE00]">My club isn't on SKOR yet</button>
    </Card></Shell>
  );

  return (
    <Shell><Card>{header}
      <form onSubmit={submit} className="mt-7 grid gap-3 text-left">
        <label className="text-xs font-bold text-white/60">Club name
          <input required value={f.club_name} onChange={(e) => set("club_name", e.target.value)} placeholder="e.g. G-14 Boys FC" className={field} /></label>
        {check && !check.ok && <p className="-mt-1 rounded-lg bg-red-500/10 px-3 py-2 text-xs text-red-300">{check.msg}</p>}
        {check?.ok && <p className="-mt-1 text-xs text-[#BFFE00]">✓ Name is available</p>}
        <label className="text-xs font-bold text-white/60">Your email
          <input required type="email" value={f.manager_email} onChange={(e) => set("manager_email", e.target.value)} placeholder="you@example.com" className={field} /></label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-xs font-bold text-white/60">Your name <span className="font-normal text-white/35">(optional)</span>
            <input value={f.manager_name} onChange={(e) => set("manager_name", e.target.value)} className={field} /></label>
          <label className="text-xs font-bold text-white/60">Phone / WhatsApp <span className="font-normal text-white/35">(optional)</span>
            <input value={f.manager_phone} onChange={(e) => set("manager_phone", e.target.value)} inputMode="tel" className={field} /></label>
        </div>
        <button type="submit" disabled={busy || (check && !check.ok)} className="mt-2 w-full rounded-xl bg-[#BFFE00] px-4 py-3 font-black text-black disabled:opacity-40">{busy ? "Sending…" : "Join competition"}</button>
        <p className="text-center text-xs leading-5 text-white/40">We'll email you a code to confirm. No password needed.</p>
        {user && managedClubs.length > 0 && <button type="button" onClick={() => setMode("existing")} className="text-sm font-bold text-[#BFFE00]">Use a club I already manage</button>}
      </form>
    </Card></Shell>
  );
}
function Shell({ children }) { return <div className="min-h-screen bg-[#090d0a] px-4 py-12 text-white"><div className="mx-auto max-w-xl">{children}</div></div>; }
function Card({ children }) { return <div className="rounded-3xl border border-white/10 bg-[#0f1510] p-6 text-center sm:p-8">{children}</div>; }
