import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Crown, Eye, Gift, Share2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/AuthContext";
import { usePageMeta } from "@/hooks/usePageMeta";
import { publicPlayerPath } from "@/lib/publicEntityRoutes";

const months = () => { const out = []; const d = new Date(); d.setDate(1); for (let i = 0; i < 6; i += 1) { out.push(new Date(d.getFullYear(), d.getMonth() - i, 1)); } return out; };
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
const initials = (n) => String(n || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]).join("").toUpperCase();

function Board({ title, rows, kind }) {
  return (
    <section className="rounded-3xl border border-white/10 bg-white/[.03] p-5">
      <h2 className="font-heading text-2xl uppercase">{title}</h2>
      {!rows?.length ? <p className="mt-3 text-sm text-white/50">No cards shared yet this month.</p> : (
        <ol className="mt-3 divide-y divide-white/5">
          {rows.map((r, i) => {
            const img = r.photo || r.logo;
            const to = kind === "player" && (r.public_slug || r.profile_id) ? publicPlayerPath(r) : null;
            const name = to ? <Link to={to} className="font-bold hover:text-[#BFFE00]">{r.name}</Link> : <b>{r.name}</b>;
            return (
              <li key={r.player_id || r.team_id || r.tournament_id || i} className="flex items-center gap-3 py-2.5">
                <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-sm font-black ${i === 0 ? "bg-[#BFFE00] text-black" : "bg-white/10"}`}>{i === 0 ? <Crown className="h-4 w-4" /> : i + 1}</span>
                {img ? <img src={img} alt="" className="h-10 w-10 rounded-full bg-white object-cover" loading="lazy" /> : <span className="grid h-10 w-10 place-items-center rounded-full bg-white/10 text-xs font-black">{initials(r.name)}</span>}
                <div className="min-w-0 flex-1"><p className="truncate">{name}</p>{r.team && <p className="truncate text-xs text-white/50">{r.team}</p>}{r.signups > 0 && <p className="text-xs text-[#BFFE00]">{r.signups} sign-up{r.signups === 1 ? "" : "s"} from cards</p>}</div>
                <div className="shrink-0 space-y-0.5 text-right text-xs text-white/60"><p className="flex items-center justify-end gap-1"><Eye className="h-3 w-3" />{Number(r.views || 0).toLocaleString()}</p><p className="flex items-center justify-end gap-1"><Share2 className="h-3 w-3" />{Number(r.shares || 0).toLocaleString()}</p></div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

/** /ambassadors: players, clubs and competitions whose SKOR cards travelled furthest this month, and my rewards. */
export default function Ambassadors() {
  usePageMeta({ title: "SKOR Ambassadors | Most shared players, clubs and competitions", description: "The players, clubs and competitions whose SKOR cards were seen and shared most this month.", canonical: "/ambassadors" });
  const { user } = useAuth();
  const list = months(); const [m, setM] = useState(iso(list[0]));
  const { data } = useQuery({ queryKey: ["ambassadors", m], staleTime: 300000, queryFn: async () => { const { data, error } = await supabase.rpc("skor_ambassador_board", { p_month: m, p_limit: 10 }); return error ? null : data; } });
  const { data: mine } = useQuery({ queryKey: ["my-card-rewards"], enabled: !!user?.id, queryFn: async () => { const { data, error } = await supabase.rpc("skor_my_card_rewards"); return error ? null : data; } });
  return (
    <main className="min-h-screen bg-[#080d0a] text-white">
      <section className="relative overflow-hidden border-b border-white/10">
        <div className="pointer-events-none absolute -top-40 left-1/2 h-96 w-[120%] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(191,254,0,.16),transparent)]" />
        <div className="relative mx-auto max-w-6xl px-4 py-12 sm:py-16">
          <p className="text-[11px] font-black uppercase tracking-[.3em] text-[#BFFE00]">SKOR Ambassadors</p>
          <h1 className="mt-3 max-w-4xl font-heading text-5xl uppercase leading-[.95] sm:text-7xl">Share your game. Top the board.</h1>
          <p className="mt-4 max-w-2xl text-white/65">Every SKOR card you post counts. The players, clubs and competitions whose cards are seen and shared most each month top the board. Organisers earn a free month for every new competition their cards bring to SKOR.</p>
          <div className="mt-6 flex flex-wrap gap-2">{list.map((d) => <button key={iso(d)} type="button" onClick={() => setM(iso(d))} className={`rounded-full border px-4 py-2 text-sm font-bold ${m === iso(d) ? "border-[#BFFE00] bg-[#BFFE00] text-black" : "border-white/15 text-white/70"}`}>{d.toLocaleDateString("en-GB", { month: "short", year: "numeric" })}</button>)}</div>
        </div>
      </section>
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-10">
        {user?.id && mine && (
          <section className="grid gap-4 rounded-3xl border border-[#BFFE00]/30 bg-[#BFFE00]/[.06] p-5 md:grid-cols-[1fr_auto]">
            <div>
              <p className="flex items-center gap-2 font-heading text-2xl uppercase"><Gift className="h-5 w-5 text-[#BFFE00]" />Your card rewards</p>
              <p className="mt-1 text-sm text-white/65">1 free month for every new competition created by someone who joined through one of your cards. SKOR applies earned months to your plan.</p>
              <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-6">{[["cards", "Cards"], ["views", "Views"], ["shares", "Shares"], ["signups", "Sign-ups"], ["competitions", "New competitions"], ["months_earned", "Months earned"]].map(([k, l]) => <div key={k} className="rounded-xl border border-white/10 bg-black/20 p-3"><p className="font-heading text-2xl text-[#BFFE00]">{Number(mine[k] || 0).toLocaleString()}</p><p className="text-[10px] uppercase tracking-widest text-white/50">{l}</p></div>)}</div>
              {mine.months_earned > mine.months_granted && <p className="mt-3 text-sm text-[#BFFE00]">{mine.months_earned - mine.months_granted} free month{mine.months_earned - mine.months_granted === 1 ? "" : "s"} waiting to be applied.</p>}
            </div>
            <div className="flex flex-col gap-2 self-end"><Link to="/my-cards" className="rounded-xl bg-[#BFFE00] px-4 py-2.5 text-center font-black text-black">My cards</Link><Link to="/dashboard" className="rounded-xl border border-white/20 px-4 py-2.5 text-center font-bold">Card Studio</Link></div>
          </section>
        )}
        <div className="grid gap-5 lg:grid-cols-3">
          <Board title="Players" rows={data?.players} kind="player" />
          <Board title="Clubs" rows={data?.clubs} kind="club" />
          <Board title="Competitions" rows={data?.competitions} kind="competition" />
        </div>
        <p className="text-xs text-white/40">Ranked by card page views plus three times shares, for cards made in the month. Cards featuring several players count for each of them.</p>
      </div>
    </main>
  );
}
