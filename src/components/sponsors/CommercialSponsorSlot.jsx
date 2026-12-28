import React, { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ExternalLink } from "lucide-react";
import { skor } from "@/api/skorClient";
import { commercialIsDeliverable } from "@/lib/commercialEligibility";
import FamilyAd from "@/components/ads/FamilyAd";
import { familyFormatForPlacement } from "@/lib/familyAds";
import { useMyPlans } from "@/hooks/useMyPlans";

const SESSION_KEY = "skor_commercial_session_v1";
const getSession = () => {
  try {
    let id = sessionStorage.getItem(SESSION_KEY);
    if (!id) { id = crypto.randomUUID(); sessionStorage.setItem(SESSION_KEY, id); }
    return id;
  } catch { return `anon-${Math.random().toString(36).slice(2)}`; }
};
const bucket = () => Math.floor(Date.now() / (30 * 60 * 1000));
const eventKey = (placementId, type, session) => `${placementId}:${type}:${session}:${type === "click" ? Date.now() : bucket()}`;
const hashNumber = (value = "") => { let h = 2166136261; for (let i = 0; i < value.length; i += 1) { h ^= value.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
const exposureKey = (campaignId, session) => `skor_ad_exposure:${campaignId}:${session}`;
const withinFrequencyCap = (campaign, session) => {
  try {
    const key = exposureKey(campaign.id, session);
    const now = Date.now();
    const windowMs = Number(campaign.frequency_cap_minutes || 30) * 60_000;
    const cap = Number(campaign.frequency_cap_per_session || 3);
    const history = JSON.parse(sessionStorage.getItem(key) || "[]").filter(ts => now - Number(ts) < windowMs);
    return history.length < cap;
  } catch { return true; }
};
const markExposure = (campaign, session) => {
  try {
    const key = exposureKey(campaign.id, session);
    const now = Date.now();
    const windowMs = Number(campaign.frequency_cap_minutes || 30) * 60_000;
    const history = JSON.parse(sessionStorage.getItem(key) || "[]").filter(ts => now - Number(ts) < windowMs);
    history.push(now); sessionStorage.setItem(key, JSON.stringify(history));
  } catch { /* storage can be unavailable */ }
};

export default function CommercialSponsorSlot({ placementKey, houseFallback = true, houseFormat = null, competitionId = null, seasonId = null, tournamentId = null, stageId = null, matchId = null, clubId = null, profileId = null, institutionId = null, institutionSlug = null, unitId = null, gameId = null, sportSlug = null, awardEditionId = null, className = "", onResolved = null }) {
  const rootRef = useRef(null);
  const gateRef = useRef(null);
  const adFree = useMyPlans().has("ad_free");
  const [nearViewport, setNearViewport] = useState(false);
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") { setNearViewport(true); return; }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { setNearViewport(true); observer.disconnect(); }
    }, { rootMargin: "600px 0px" });
    if (gateRef.current) observer.observe(gateRef.current);
    return () => observer.disconnect();
  }, []);

  const session = useMemo(getSession, []);

  const { data: delivery, isFetched, isError } = useQuery({
    queryKey: ["commercial-slot-v2", placementKey, competitionId, seasonId, tournamentId, stageId, matchId, clubId, profileId, institutionId, institutionSlug, unitId, gameId, sportSlug, awardEditionId],
    enabled: !!placementKey && nearViewport,
    staleTime: 60_000,
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
    retry: 1,
    queryFn: async () => {
      const { data: placement, error: pError } = await skor.supabase.from("commercial_placements").select("*").eq("placement_key", placementKey).maybeSingle();
      if (pError) throw pError;
      if (!placement) return null;
      const { data: rows, error } = await skor.supabase.from("commercial_campaign_placements")
        .select("*, commercial_campaigns(*, commercial_sponsors(*)), commercial_creatives(*)")
        .eq("placement_id", placement.id)
        .order("created_at", { ascending: false });
      if (error) throw error;
      let contexts = [{ competition_id: competitionId, season_id: seasonId, tournament_id: tournamentId }];
      if (clubId || profileId) {
        const field = clubId ? "club_id" : "profile_id";
        const { data: registrations, error: registrationError } = await skor.supabase.from(clubId ? "teams" : "tournament_players")
          .select("competition_id,season_id,tournament_id").eq(field, clubId || profileId).limit(1000);
        if (registrationError) throw registrationError;
        contexts = registrations?.length ? registrations : [{ competition_id: null, season_id: null, tournament_id: null }];
      }
      const pageContext = { stage_id: stageId, match_id: matchId, institution_id: institutionId, institution_slug: institutionSlug, unit_id: unitId, game_id: gameId, sport_slug: sportSlug, award_edition_id: awardEditionId };
      const eligible = (rows || []).filter(row => contexts.some(context => commercialIsDeliverable(row, { ...context, ...pageContext })));
      const capped = eligible.filter(row => withinFrequencyCap(row.commercial_campaigns, session));
      if (!capped.length) return null;
      const tierWeight = { title_sponsor: 400, official_sponsor: 300, official_partner: 200, associate: 100 };
      const score = row => {
        const campaign = row.commercial_campaigns || {};
        const platformBoost = campaign.inventory_source === "platform" ? Number(placement.platform_priority_boost || 100) : 0;
        return (tierWeight[campaign.sponsorship_tier] || 100) + Number(campaign.priority || 0) + Number(row.delivery_priority || 0) + platformBoost;
      };
      let selected;
      if (placement.rotation_mode === "exclusive") {
        selected = [...capped].sort((a,b) => score(b) - score(a))[0];
      } else if (placement.rotation_mode === "round_robin") {
        const ordered = [...capped].sort((a,b) => String(a.id).localeCompare(String(b.id)));
        selected = ordered[hashNumber(`${session}:${placement.id}:${bucket()}`) % ordered.length];
      } else {
        const weighted = capped.map(row => ({ row, weight: Math.max(1, score(row) + Number(row.delivery_weight || row.commercial_campaigns?.delivery_weight || 100)) }));
        const total = weighted.reduce((sum, item) => sum + item.weight, 0);
        let pick = hashNumber(`${session}:${placement.id}:${bucket()}`) % total;
        selected = weighted[0].row;
        for (const item of weighted) { if (pick < item.weight) { selected = item.row; break; } pick -= item.weight; }
      }
      return selected ? { placement, assignment: selected, campaign: selected.commercial_campaigns, creative: selected.commercial_creatives, sponsor: selected.commercial_campaigns?.commercial_sponsors } : null;
    },
  });

  // Lets a parent fall back to another ad source once this placement has nothing to show.
  useEffect(() => {
    if (!onResolved || !nearViewport) return;
    if (isError) onResolved(false);
    else if (isFetched) onResolved(Boolean(delivery));
  }, [onResolved, nearViewport, isFetched, isError, delivery]);

  const record = async (type, extra = {}) => {
    if (!delivery?.assignment?.id) return;
    try {
      await skor.supabase.rpc("record_commercial_ad_event", {
        p_campaign_placement_id: delivery.assignment.id,
        p_event_type: type,
        p_event_key: eventKey(delivery.assignment.id, type, session),
        p_session_hash: session,
        p_visitor_hash: null,
        p_visibility_ms: extra.visibilityMs ?? null,
        p_visibility_ratio: extra.visibilityRatio ?? null,
        p_metadata: { placement_key: placementKey, competition_id: competitionId, season_id: seasonId, tournament_id: tournamentId, stage_id: stageId, match_id: matchId, institution_id: institutionId, institution_slug: institutionSlug, unit_id: unitId, game_id: gameId, sport_slug: sportSlug, award_edition_id: awardEditionId },
      });
    } catch { /* measurement must never break public rendering */ }
  };

  useEffect(() => {
    if (!delivery?.assignment?.id || !rootRef.current) return;
    let timer = null;
    let qualified = false;
    record("render");
    const node = rootRef.current;
    const observer = new IntersectionObserver(entries => {
      const entry = entries[0];
      if (entry?.isIntersecting && entry.intersectionRatio >= 0.5) {
        if (!timer && !qualified) timer = setTimeout(() => { qualified = true; timer = null; markExposure(delivery.campaign, session); record("qualified_impression", { visibilityMs: 1000, visibilityRatio: entry.intersectionRatio }); }, 1000);
      } else if (timer) { clearTimeout(timer); timer = null; }
    }, { threshold: [0, 0.5, 0.75, 1] });
    observer.observe(node);
    return () => { observer.disconnect(); if (timer) clearTimeout(timer); };
  }, [delivery?.assignment?.id, delivery?.creative?.id]);

  // No paid campaign here: show a SKOR-family advert instead of an empty gap (not when a parent handles the
  // fallback itself, and never for ad-free plans).
  if (!delivery) {
    const showHouse = houseFallback && !onResolved && !adFree && nearViewport && (isFetched || isError);
    return <div ref={gateRef} data-ad-slot={placementKey}>{showHouse && <FamilyAd format={houseFormat || familyFormatForPlacement(placementKey)} slot={placementKey} className={className} />}</div>;
  }
  const { campaign, creative, sponsor } = delivery;
  const mediaUrl = creative?.metadata?.creative_url || creative?.media_url || null;
  const href = creative?.destination_url || sponsor?.website_url || null;
  const content = <div ref={rootRef} className={`overflow-hidden rounded-2xl border border-border/60 bg-card/80 ${className}`} data-commercial-placement={placementKey}>
    <div className="flex items-center justify-between px-3 pt-2"><span className="text-[9px] font-black uppercase tracking-[.18em] text-muted-foreground">Sponsored</span><span className="text-[9px] uppercase text-muted-foreground">{campaign?.sponsorship_tier?.replaceAll("_", " ")}</span></div>
    {mediaUrl ? <img src={mediaUrl} alt={creative?.alt_text || sponsor?.brand_name || "Sponsor"} className="mt-2 max-h-80 w-full object-contain"/> : <div className="px-4 py-6 text-center font-heading text-xl">{sponsor?.brand_name || campaign?.name}</div>}
    <div className="flex items-center gap-3 px-4 py-3"><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{sponsor?.brand_name || campaign?.name}</p><p className="truncate text-xs text-muted-foreground">{campaign?.name}</p></div>{href && <span className="inline-flex items-center gap-1 text-xs font-bold text-primary">{creative?.cta_label || "Learn more"}<ExternalLink className="h-3 w-3"/></span>}</div>
  </div>;
  return <div ref={gateRef} data-ad-slot={placementKey}>{href ? <a href={href} target="_blank" rel="noopener noreferrer sponsored" onClick={() => record("click")} className="block no-underline">{content}</a> : content}</div>;
}
