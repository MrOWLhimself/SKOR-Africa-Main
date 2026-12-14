import React from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { usePageMeta } from "@/hooks/usePageMeta";
import { SportStaticPage, StatBlock } from "@/components/static/SportStaticPage";
import { MORE_SPORTS, PLATFORM_FEATURES, SPORT_ENGINES } from "@/data/sportEngines";

const STEPS = [
  ["Create", "The organiser picks the sport and format. The sport's rules, scoring and table come built in."],
  ["Register", "Clubs, schools and individual athletes register online. The organiser approves every player."],
  ["Play and record", "Officials score live on the Match Desk: goals, baskets, rallies, serves, times and marks."],
  ["Publish", "Results, box scores, tables, leaders and records update instantly for fans, media and scouts."],
];

export default function About() {
  usePageMeta({
    title: "About SKOR Africa | The multi-sport platform for African competitions",
    description: "SKOR Africa runs and records competitions in football, basketball, volleyball, tennis, table tennis, badminton, squash, athletics and more: registration, live scoring consoles, official reports, player statistics and rankings.",
    url: "https://skor.africa/about",
    structuredData: { "@context": "https://schema.org", "@type": "Organization", name: "SKOR Africa", url: "https://skor.africa", logo: "https://skor.africa/icon-512.png",
      description: "Multi-sport competition and sports data platform for Africa.", knowsAbout: SPORT_ENGINES.map((s) => s.name) },
  });
  const { data: summary = [] } = useQuery({ queryKey: ["sports-summary"], staleTime: 300000, queryFn: async () => { const { data, error } = await supabase.rpc("skor_sports_summary"); return error ? [] : data || []; } });
  const total = (k) => summary.reduce((n, r) => n + (Number(r[k]) || 0), 0);
  const sportsActive = summary.filter((r) => Number(r.competitions) > 0).length;
  return (
    <SportStaticPage
      eyebrow="ABOUT SKÔR AFRICA"
      title="African Sport Deserves A Record."
      intro="Skôr Africa is the multi-sport home of African competitions. Organisers run football, basketball, volleyball, tennis, table tennis, badminton, squash, athletics and more on one platform, and every player gets a record that follows them beyond the final whistle."
      cta={{ title: "Every Match. Every Race. Every Player.", text: "See the sports, competitions, players and clubs already building their record on Skôr.", to: "/sports", label: "EXPLORE THE SPORTS" }}
    >
      <div className="space-y-14">
        <div className="grid grid-cols-2 gap-7 border-b border-white/8 pb-12 md:grid-cols-4">
          <StatBlock value={sportsActive || SPORT_ENGINES.length} label="Sports with competitions" />
          <StatBlock value={total("competitions").toLocaleString() || "–"} label="Competitions" />
          <StatBlock value={total("matches").toLocaleString() || "–"} label="Matches recorded" />
          <StatBlock value={total("players").toLocaleString() || "–"} label="Registered players" />
        </div>

        <div className="grid gap-8 border-b border-white/8 pb-12 md:grid-cols-[1fr_1.5fr]">
          <h2 className="font-heading text-4xl uppercase tracking-wide sm:text-5xl">Built for every sport Africa plays.</h2>
          <div className="space-y-5 leading-8 text-white/62">
            <p>Some of the most important sporting stories in Africa happen on school fields, campus courts, community pitches, club tables and university tracks. Too many of them are played, celebrated and forgotten because nothing official records what happened.</p>
            <p>SKOR gives each sport its own engine: the real rules, a live scoring console, official reports, player statistics and rankings. A FIBA box score for a campus basketball final, an FIVB table for a schools volleyball league, break points in a tennis open, heats and records at an athletics meet.</p>
            <p>The same platform registers players, issues player passes, publishes fixtures and results, and gives fans, sponsors, media and scouts one place to follow it all.</p>
          </div>
        </div>

        <div className="border-b border-white/8 pb-12">
          <div className="flex flex-wrap items-end justify-between gap-3"><h2 className="font-heading text-3xl uppercase">The sports on Skôr</h2><Link to="/sports" className="text-sm font-bold text-[#BFFE00]">All sport engines →</Link></div>
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {SPORT_ENGINES.map((s) => (
              <Link key={s.slug} to={`/sports/${s.slug}`} className="rounded-2xl border border-white/10 bg-white/[0.02] p-4 transition hover:border-[#BFFE00]/40">
                <span className="text-3xl" aria-hidden>{s.icon}</span>
                <p className="mt-2 font-heading text-xl uppercase">{s.name}</p>
                <p className="mt-1 text-xs leading-5 text-white/50">{s.tagline}</p>
              </Link>
            ))}
          </div>
          <p className="mt-4 text-sm text-white/45">Also used for results and medal tables at multi-sport Games: {MORE_SPORTS.join(", ")}.</p>
        </div>

        <div className="border-b border-white/8 pb-12">
          <h2 className="font-heading text-3xl uppercase">How it works</h2>
          <ol className="mt-6 grid gap-4 md:grid-cols-4">{STEPS.map(([t, d], i) => <li key={t} className="rounded-2xl border border-white/10 p-5"><p className="font-heading text-4xl text-[#BFFE00]">0{i + 1}</p><p className="mt-2 font-black uppercase">{t}</p><p className="mt-2 text-sm leading-6 text-white/55">{d}</p></li>)}</ol>
        </div>

        <div className="grid gap-8 md:grid-cols-2">
          <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-7">
            <p className="mb-4 text-[11px] font-black uppercase tracking-[0.2em] text-[#BFFE00]">Our Mission</p>
            <h3 className="font-heading text-3xl uppercase sm:text-4xl">Make African sport visible, organised, documented and accessible, at every level.</h3>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-7">
            <p className="mb-4 text-[11px] font-black uppercase tracking-[0.2em] text-[#BFFE00]">Our Vision</p>
            <h3 className="font-heading text-3xl uppercase sm:text-4xl">Be the trusted record of every match and every race played in Africa.</h3>
          </div>
        </div>

        <div className="border-t border-white/8 pt-12">
          <h2 className="font-heading text-3xl uppercase">What every competition gets</h2>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{PLATFORM_FEATURES.map(([t, d]) => <div key={t} className="rounded-2xl border border-white/10 p-5"><h3 className="font-black text-[#BFFE00]">{t}</h3><p className="mt-2 text-sm leading-6 text-white/60">{d}</p></div>)}</div>
        </div>

        <div className="grid gap-8 border-t border-white/8 pt-12 md:grid-cols-[190px_1fr]">
          <h2 className="font-heading text-3xl uppercase">Who Skôr Is For</h2>
          <div className="grid grid-cols-2 gap-3 text-sm text-white/65 sm:grid-cols-3">
            {["Competition organisers", "Schools and universities", "Sports federations and associations", "Clubs and academies", "Athletes and players", "Coaches", "Scouts", "Referees, umpires and officials", "Multi-sport Games", "Sponsors", "Sports media", "Fans"].map((item) => <div key={item} className="rounded-xl border border-white/8 bg-white/[0.015] px-4 py-3">{item}</div>)}
          </div>
        </div>

        <div className="grid gap-8 border-t border-white/8 pt-12 md:grid-cols-[190px_1fr]">
          <h2 className="font-heading text-3xl uppercase">The Newsroom</h2>
          <div className="space-y-4 leading-8 text-white/62">
            <p>The SKOR Africa Newsroom publishes match reports, results, player stories, transfers and features from the competitions on SKOR and the grassroots game around them. Reports are built from the official match record; stories by our reporters carry their name and profile.</p>
            <p>Read how stories are made and checked, and how to ask for a correction, in our <Link to="/editorial-policy" className="font-bold text-[#BFFE00]">editorial standards</Link>. Story tips and corrections: skorafrica.app@gmail.com.</p>
          </div>
        </div>

        <div className="max-w-3xl border-t border-white/8 pt-12">
          <p className="mb-4 text-[11px] font-black uppercase tracking-[0.2em] text-[#BFFE00]">More Than Scores</p>
          <h2 className="mb-5 font-heading text-4xl uppercase sm:text-5xl">We are building the digital memory of African sport.</h2>
          <p className="leading-8 text-white/62">A player profile today can become a scouting record tomorrow. A school tournament today can become an established championship with years of documented history. Every result, box score and record on Skôr is kept, verified and shared, for every sport.</p>
        </div>
      </div>
    </SportStaticPage>
  );
}
