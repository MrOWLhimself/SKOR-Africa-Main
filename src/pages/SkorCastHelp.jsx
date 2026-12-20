import React from "react";
import { Link } from "react-router-dom";
import { usePageMeta } from "@/hooks/usePageMeta";

const STEPS = [
  ["Open the match desk", "Open the match on the SKOR match desk and tap Cast. Only the match analyst or the organiser sees this button."],
  ["Copy the overlay link", "Tap Copy, or tap QR and scan it on the streaming computer. The link is private to this match. If it leaks, tap New link and the old one stops working."],
  ["Add it to OBS", "In OBS Studio, add a Browser source. Paste the link, set width 1920 and height 1080, and leave the background transparent. Put it above your camera in the source list."],
  ["Run the clock", "The overlay follows the match desk clock. If you want a separate broadcast clock, pick 1st half and tap Start. Use Pause, Fix time, −10s / +10s and Added time when you need them."],
  ["Show cards", "Tap Home lineup, Away lineup, Stats, Goals, Standings, Player of match, Half-time, Full-time, Up next or Sponsor to put a full-screen card on air. Tap Clear to remove it."],
  ["Log the match as normal", "Goals pop up on the overlay with the scorer, minute and assist. Yellow cards, red cards and substitutions get a short banner too. Need a goal fast? Tap the team under Quick goal in the Cast panel, then the scorer."],
  ["Share the stream", "Paste your YouTube or Facebook live link under Watch link and tap Go LIVE. The match page then shows a LIVE badge and the stream, and the SKOR Telegram channel adds a Watch live button to kick-off and goal posts."],
  ["Basketball", "On the basketball console, tap Cast. The overlay shows the score, quarter, game clock and team fouls, with BONUS when a team reaches the foul limit."],
];

export default function SkorCastHelp() {
  usePageMeta({ title: "Skor Cast: live score overlay for OBS | SKOR Africa", description: "Put a live SKOR scorebug, goal alerts, lineups and stats on your match stream with one OBS Browser source.", url: "https://skor.africa/help/skor-cast" });
  return (
    <main className="mx-auto max-w-2xl px-4 py-8 text-white">
      <p className="text-xs font-black uppercase tracking-widest text-[#BFFE00]">Skor Cast</p>
      <h1 className="mt-2 text-3xl font-black">Put live SKOR graphics on your stream</h1>
      <p className="mt-3 text-white/75">Skor Cast is a see-through overlay for OBS Studio. It shows the score, the clock, goal alerts, lineups, match stats and your sponsors, all from what you log on the match desk. No extra software and no design work.</p>
      <div className="mt-5 overflow-hidden rounded-2xl border border-white/10 bg-[repeating-conic-gradient(#1b1b1b_0%_25%,#262626_0%_50%)] bg-[length:16px_16px]" style={{ aspectRatio: "16 / 9", position: "relative" }}>
        <iframe title="Skor Cast demo" src="/cast/demo?demo=goal" loading="lazy" className="pointer-events-none absolute left-0 top-0 origin-top-left border-0" style={{ width: 1920, height: 1080 }}
          ref={(el) => { if (el) el.style.transform = `scale(${el.parentElement.clientWidth / 1920})`; }} />
      </div>
      <p className="mt-2 text-xs text-white/50">Demo with sample teams. The chequered background stands in for your camera.</p>
      <ol className="mt-6 grid gap-3">
        {STEPS.map(([title, body], i) => (
          <li key={title} className="flex gap-3 rounded-2xl border border-white/10 bg-white/[.03] p-4">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#BFFE00] text-sm font-black text-black">{i + 1}</span>
            <div><h2 className="font-black">{title}</h2><p className="mt-1 text-sm text-white/75">{body}</p></div>
          </li>
        ))}
      </ol>
      <h2 className="mt-8 text-xl font-black">Change the look</h2>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-white/75">
        <li>Organisers set the scorebug position, colour and sponsor rotation once for the whole competition: Competition dashboard, Publicity, Skor Cast (live overlay).</li>
        <li>For one stream only, add options to the end of the OBS link: <code>&amp;layout=top-center</code> (or top-left, top-right, bottom, bottom-left, bottom-right), <code>&amp;theme=light</code>, <code>&amp;accent=FF8A3B</code>.</li>
        <li>Free plan: the overlay shows “Powered by SKOR” and up to 2 sponsor logos. The custom branding plan adds your logo and lets you hide the SKOR mark. Sponsor placement shows every sponsor.</li>
      </ul>
      <h2 className="mt-8 text-xl font-black">Tips for a weak connection</h2>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-white/75">
        <li>The overlay uses very little data. It updates live. If the live connection drops, a small Reconnecting dot shows in the corner, the last score stays on screen, and it checks every 30 seconds until it is back.</li>
        <li>The clock runs on the streaming computer, so it keeps ticking even if the connection drops for a moment.</li>
        <li>If something looks wrong, right-click the source in OBS and choose Refresh.</li>
      </ul>
      <p className="mt-8 text-sm text-white/60">Need help? <Link to="/contact" className="text-[#BFFE00] underline">Contact us</Link>.</p>
    </main>
  );
}
