import React from "react";
import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { usePageMeta } from "@/hooks/usePageMeta";

const ENDPOINTS = [
  ["skor_sports_summary", "{}", "Competitions, matches, live games and players per sport across SKOR."],
  ["skor_sport_overview", '{ "p_sports": ["basketball"] }', "One sport: counts, live games, upcoming fixtures, latest results and recent competitions."],
  ["skor_sport_leaders", '{ "p_sport": "volleyball", "p_limit": 10 }', "Leaders in a sport: points per game in basketball, points and kills in volleyball, wins in racket sports, best marks in athletics."],
  ["skor_sport_records", '{ "p_sport": "basketball" }', "Records in a sport: single-game highs, meet records, best marks and champions."],
  ["skor_player_sport_stats", '{ "p_profile_id": "<player profile id>" }', "A player's stats in every sport they play, with competitions."],
  ["skor_club_sports", '{ "p_club_id": "<club id>" }', "The sports a club plays, with its teams and competitions."],
  ["skor_bbx_feed", '{ "p_match_id": "<match id>" }', "Basketball play-by-play for a game: players, events, clock and staff. Build the FIBA box score from it."],
  ["skor_point_feed", '{ "p_match_id": "<match id>" }', "Volleyball, tennis, table tennis, badminton and squash rally log with set state and actions."],
];

const Code = ({ children }) => <pre className="overflow-x-auto rounded-2xl border border-white/10 bg-black/40 p-4 text-[12px] leading-6 text-white/80">{children}</pre>;

/** /developers: public data API and embeds. */
export default function Developers() {
  usePageMeta({ title: "SKOR Africa for developers | Sports data API and embeds", description: "Read live scores, results, leaders, records and player stats from SKOR Africa for football, basketball, volleyball, tennis, athletics and more, or embed widgets on any site.", canonical: "/developers" });
  return (
    <main className="min-h-screen bg-[#080d0a] text-white">
      <div className="mx-auto max-w-5xl px-4 py-12">
        <p className="text-[11px] font-black uppercase tracking-[.3em] text-[#BFFE00]">Developers</p>
        <h1 className="mt-3 font-heading text-5xl uppercase leading-[.95] sm:text-6xl">Build on African sport data.</h1>
        <p className="mt-4 max-w-2xl text-white/65">Media houses, federations, sponsors and app builders can show SKOR scores and stats in their own products. Start with a widget, or read the public data directly.</p>

        <section className="mt-10 grid gap-4 md:grid-cols-3">
          {[["1. Widgets", "Copy an iframe for live scores, results, fixtures, leaders or a table. No key needed.", "/widgets", "Build a widget"],
            ["2. Public data", "The read-only functions below return JSON. They serve the same public data as the website.", "#endpoints", "See the functions"],
            ["3. Partner access", "Higher volumes, webhooks, private competitions or your own branding. Tell us what you are building.", "/contact?subject=API%20and%20data%20access", "Request access"]].map(([t, d, to, l]) => (
            <div key={t} className="flex flex-col rounded-3xl border border-white/10 bg-white/[.03] p-5"><h2 className="font-heading text-2xl uppercase">{t}</h2><p className="mt-2 flex-1 text-sm leading-6 text-white/60">{d}</p>{to.startsWith("#") ? <a href={to} className="mt-4 inline-flex items-center gap-1 text-sm font-bold text-[#BFFE00]">{l} <ArrowRight className="h-4 w-4" /></a> : <Link to={to} className="mt-4 inline-flex items-center gap-1 text-sm font-bold text-[#BFFE00]">{l} <ArrowRight className="h-4 w-4" /></Link>}</div>
          ))}
        </section>

        <section className="mt-12 space-y-4">
          <h2 className="font-heading text-3xl uppercase">Embed in one line</h2>
          <Code>{`<iframe src="https://skor.africa/embed/sport?sport=basketball&view=live&theme=dark&limit=6"
        width="100%" height="420" style="border:0" loading="lazy"></iframe>`}</Code>
          <div className="overflow-x-auto rounded-2xl border border-white/10">
            <table className="w-full min-w-[560px] text-sm"><thead><tr className="text-left text-[11px] uppercase tracking-widest text-white/40"><th className="p-3">Parameter</th><th className="p-3">Values</th></tr></thead>
              <tbody className="divide-y divide-white/5">
                <tr><td className="p-3 font-mono text-[#BFFE00]">sport</td><td className="p-3 text-white/70">football, basketball, basketball-3x3, volleyball, beach-volleyball, tennis, table-tennis, badminton, squash, athletics</td></tr>
                <tr><td className="p-3 font-mono text-[#BFFE00]">view</td><td className="p-3 text-white/70">live, results, upcoming, leaders, table</td></tr>
                <tr><td className="p-3 font-mono text-[#BFFE00]">tournament</td><td className="p-3 text-white/70">Competition id, needed for table</td></tr>
                <tr><td className="p-3 font-mono text-[#BFFE00]">theme</td><td className="p-3 text-white/70">dark or light</td></tr>
                <tr><td className="p-3 font-mono text-[#BFFE00]">limit</td><td className="p-3 text-white/70">1 to 20 rows</td></tr>
                <tr><td className="p-3 font-mono text-[#BFFE00]">accent, title</td><td className="p-3 text-white/70">Hex colour without # (e.g. FFB000) and a custom heading</td></tr>
              </tbody></table>
          </div>
        </section>

        <section id="endpoints" className="mt-12 space-y-4">
          <h2 className="font-heading text-3xl uppercase">Public data functions</h2>
          <p className="text-sm leading-6 text-white/60">Call them over HTTPS with a POST to <span className="font-mono text-white/80">/rest/v1/rpc/&lt;function&gt;</span> on the SKOR data host, using the public key from Partner access. Responses are JSON. Only public competitions and public player data are returned; contact details are never included.</p>
          <Code>{`curl -X POST "https://<skor-data-host>/rest/v1/rpc/skor_sport_leaders" \\
  -H "apikey: <public key>" -H "Content-Type: application/json" \\
  -d '{ "p_sport": "basketball", "p_limit": 5 }'`}</Code>
          <div className="space-y-3">
            {ENDPOINTS.map(([name, args, desc]) => (
              <div key={name} className="rounded-2xl border border-white/10 p-4"><p className="font-mono text-sm font-bold text-[#BFFE00]">{name}</p><p className="mt-1 text-sm text-white/65">{desc}</p><p className="mt-2 font-mono text-[11px] text-white/45">{args}</p></div>
            ))}
          </div>
          <p className="text-sm text-white/55">Please cache responses for at least 30 seconds, show "Data: SKOR Africa" with a link back, and do not resell the data. Fair use limits apply; partners with higher volumes get their own access.</p>
        </section>

        <div className="mt-12 rounded-3xl border border-[#BFFE00]/30 bg-[#BFFE00]/[.06] p-6 text-center">
          <h2 className="font-heading text-3xl uppercase">Building something?</h2>
          <p className="mx-auto mt-2 max-w-xl text-white/65">Tell us about your site or app and the sports you cover. We will send your access details.</p>
          <Link to="/contact?subject=API%20and%20data%20access" className="mt-5 inline-flex min-h-12 items-center gap-2 rounded-xl bg-[#BFFE00] px-5 font-black text-black">Request partner access <ArrowRight className="h-4 w-4" /></Link>
        </div>
      </div>
    </main>
  );
}
