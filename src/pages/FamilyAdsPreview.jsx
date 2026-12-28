import React from "react";
import FamilyAd from "@/components/ads/FamilyAd";
import { FAMILY_ORDER, FAMILY_BRANDS, FAMILY_FORMATS } from "@/lib/familyAds";

// /ads/family: every SKOR-family advert in every ad shape, for checking before they go out.
const SHAPES = [
  ["billboard", "Billboard 970×250", "Top of competition, tournament, season, match and institution pages. Becomes 320×100 on phones."],
  ["leaderboard", "Leaderboard 728×90", "Fixtures, standings, lineups, stats, Discover, home feed, news header. 320×100 on phones."],
  ["inline", "Inline 600×300", "Inside match, competition, club, player, games and institution pages. 300×250 on phones."],
  ["rectangle", "Rectangle 300×250", "News articles and the news side column."],
  ["halfpage", "Half page 300×600", "Sticky news side column on computers."],
  ["native", "Native 16:9", "Between stories in the news feed."],
  ["anchor", "Anchor 320×50", "Bottom of the screen on phones (news)."],
];

export default function FamilyAdsPreview() {
  return <div className="min-h-screen bg-background pb-24">
    <div className="mx-auto max-w-6xl px-4 py-8">
      <p className="text-[11px] font-black uppercase tracking-[.2em] text-primary">SKOR family ads</p>
      <h1 className="mt-1 font-heading text-4xl">Every ad slot, every brand</h1>
      <p className="mt-2 max-w-2xl text-sm text-muted-foreground">These fill any ad slot that has no paid campaign. A paid campaign and Google ads still come first. Ad-free plans see none.</p>
      {SHAPES.map(([format, title, where]) => <section key={format} className="mt-10">
        <h2 className="font-heading text-2xl">{title}</h2>
        <p className="mb-4 text-xs text-muted-foreground">{where} {FAMILY_FORMATS[format] && `(${FAMILY_FORMATS[format].desktop.join("×")})`}</p>
        <div className={format === "rectangle" || format === "halfpage" ? "grid gap-5 sm:grid-cols-2 lg:grid-cols-4" : format === "anchor" ? "grid gap-3 sm:grid-cols-2" : "grid gap-5"}>
          {FAMILY_ORDER.map((b) => <div key={b}><p className="mb-1.5 text-[10px] font-bold uppercase tracking-widest text-muted-foreground">{FAMILY_BRANDS[b].name}</p><FamilyAd format={format} brand={b} slot={`preview_${format}`} /></div>)}
        </div>
      </section>)}
    </div>
  </div>;
}
