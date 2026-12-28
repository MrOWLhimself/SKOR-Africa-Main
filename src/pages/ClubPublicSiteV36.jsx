import ClubSportsStrip from '@/components/club/ClubSportsStrip';
import React, { useEffect, useMemo, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import {
  BadgeCheck,
  BarChart3,
  CalendarDays,
  ExternalLink,
  Heart,
  History,
  Image,
  Mail,
  MapPin,
  Medal,
  MessageCircle,
  Newspaper,
  Play,
  Radio,
  Share2,
  Shield,
  Shirt,
  Star,
  Target,
  Trophy,
  Users,
  Zap,
  UserCheck,
  X,
} from "lucide-react";
import { getPublicClubSite } from "@/lib/clubPublic";
import { usePageMeta } from "@/hooks/usePageMeta";
import PublicFollowButton from "@/components/fans/PublicFollowButton";
import { skor } from "@/api/skorClient";
import { useAuth } from "@/lib/AuthContext";
import { toast } from "sonner";
import ClubTransferHistory from "@/components/transfers/ClubTransferHistory";
import { submitPublicContactRequest } from "@/lib/publicSportsCatalog";
import EntityLink from "@/components/navigation/EntityLink";
import CommercialSponsorSlot from "@/components/sponsors/CommercialSponsorSlot";

const n = (value) => Number(value || 0);
const date = (value) =>
  value
    ? new Date(value).toLocaleDateString("en-NG", {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : "Date pending";
const completed = (match) =>
  ["completed", "finished", "full time", "ended"].includes(
    String(match.status || "").toLowerCase(),
  );

function Empty({ icon: Icon = Shield, title, text }) {
  return (
    <div className="rounded-3xl border border-dashed border-white/15 bg-white/[.025] px-6 py-14 text-center">
      <Icon className="mx-auto h-9 w-9 text-white/20" />
      <h3 className="mt-4 text-xl font-black">{title}</h3>
      <p className="mx-auto mt-2 max-w-lg text-sm leading-6 text-white/35">
        {text}
      </p>
    </div>
  );
}

function Stat({ label, value, icon: Icon, accent }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-black/25 p-5">
      <div className="flex items-center justify-between">
        <p className="text-[10px] font-black uppercase tracking-[.18em] text-white/35">
          {label}
        </p>
        {Icon && <Icon size={16} style={{ color: accent }} />}
      </div>
      <p className="mt-3 text-3xl font-black">{value}</p>
    </div>
  );
}

function MatchRow({ match, clubName, compact = false }) {
  const scoreReady = match.club_score != null && match.opponent_score != null;
  return (
    <article
      className={`grid items-center gap-3 border-b border-white/10 last:border-0 ${compact ? "grid-cols-[70px_1fr_auto] p-4" : "grid-cols-[90px_1fr_auto] p-5"}`}
    >
      <div>
        <p className="text-xs font-bold text-white/50">
          {date(match.played_at || match.match_date)}
        </p>
        <p className="mt-1 text-[10px] uppercase text-white/25">
          {match.status || "Fixture"}
        </p>
      </div>
      <div>
        <p className="font-bold">
          {clubName} <span className="mx-2 text-white/20">vs</span>{" "}
          {match.opponent_name}
        </p>
        <p className="mt-1 text-xs text-white/30">
          {match.venue || match.competition_name || "Competition match"}
        </p>
      </div>
      <div className="min-w-[64px] rounded-xl bg-white px-3 py-2 text-center text-xl font-black text-black">
        {scoreReady ? `${match.club_score}-${match.opponent_score}` : "vs"}
      </div>
    </article>
  );
}

function PlayerCard({ member, player, accent }) {
  return (
    <article className="group overflow-hidden rounded-2xl border border-white/10 bg-white/[.035]">
      <div className="aspect-[4/3] bg-black/25">
        {player?.photo_url ? (
          <img
            src={player.photo_url}
            alt={player.display_name || player.full_name || "Club player"}
            className="h-full w-full object-cover object-top transition duration-300 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="grid h-full place-items-center">
            <Users className="h-10 w-10 text-white/10" />
          </div>
        )}
      </div>
      <div className="p-4">
        <p
          className="text-[10px] font-black uppercase tracking-widest"
          style={{ color: accent }}
        >
          {member.jersey_number
            ? `#${member.jersey_number}`
            : player?.position || "First team"}
        </p>
        <h3 className="mt-1 font-black">
          <EntityLink
            type="player"
            id={player?.id || member.player_profile_id || member.player_id}
            profileId={player?.public_slug || player?.profile_id}
            name={player?.display_name || player?.full_name || "Player"}
          />
        </h3>
        <p className="mt-1 text-xs text-white/35">
          {player?.position || player?.primary_position || "Squad member"}
        </p>
      </div>
    </article>
  );
}

const PAST_LABEL = { graduated: "Graduated", transferred: "Transferred", left: "Left", retired: "Retired" };

function PastPlayers({ list, accent }) {
  if (!list?.length) return null;
  return (
    <section aria-labelledby="past-players-heading">
      <div className="mb-2 flex items-center gap-3">
        <History style={{ color: accent }} />
        <h3 id="past-players-heading" className="text-2xl font-black">Past players</h3>
        <span className="text-sm text-white/30">{list.length}</span>
      </div>
      <p className="mb-4 text-sm text-white/40">Players who graduated, transferred or left, kept here for the record.</p>
      <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {list.map((p) => {
          const year = String(p.released_date || "").slice(0, 4);
          const record = [p.appearances ? `${p.appearances} apps` : "", p.goals ? `${p.goals} goals` : "", p.assists ? `${p.assists} assists` : ""].filter(Boolean).join(" · ");
          return (
            <li key={p.id} className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[.02] p-3">
              <div className="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-full bg-black/30">
                {p.photo_url ? <img src={p.photo_url} alt="" loading="lazy" className="h-full w-full object-cover object-top grayscale" /> : <Users className="h-5 w-5 text-white/15" />}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate font-bold">
                  <EntityLink type="player" id={p.profile_id || p.player_id || p.id} profileId={p.profile_id} name={p.display_name || "Player"} />
                </p>
                <p className="truncate text-xs text-white/40">
                  {[p.position, `${PAST_LABEL[p.departure_reason] || "Left"}${year ? ` ${year}` : ""}`].filter(Boolean).join(" · ")}
                </p>
                {record && <p className="truncate text-[11px] text-white/30">{record}</p>}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export default function ClubPublicSiteV36({ overrideSlug } = {}) {
  const params = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const slug = overrideSlug || params.slug;
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState("overview");
  const [followerCount, setFollowerCount] = useState(0);
  const [claims, setClaims] = useState([]);
  const [claimOpen, setClaimOpen] = useState(false);
  const [claimSaving, setClaimSaving] = useState(false);
  const [claimForm, setClaimForm] = useState({
    role: "manager",
    proof_text: "",
  });
  const [contactOpen, setContactOpen] = useState(false);
  const [contactSaving, setContactSaving] = useState(false);
  const [contactForm, setContactForm] = useState({
    name: "",
    email: "",
    phone: "",
    subject: "Club enquiry",
    message: "",
    consent: false,
  });

  useEffect(() => {
    setError("");
    setData(null);
    getPublicClubSite(slug)
      .then(setData)
      .catch((err) =>
        setError(err?.message || "Club data could not be loaded"),
      );
  }, [slug]);
  useEffect(() => {
    setFollowerCount(Number(data?.stats?.followers || 0));
  }, [data?.stats?.followers]);
  useEffect(() => {
    if (!data?.club?.id || !user?.id) {
      setClaims([]);
      return;
    }
    skor.entities.ClubClaim.filter(
      { club_id: data.club.id, claimant_user_id: user.id },
      "-created_date",
      5,
    )
      .then(setClaims)
      .catch(() => setClaims([]));
  }, [data?.club?.id, user?.id]);
  const club = data?.club;
  const site = data?.site;
  const premium = data?.premium || { profile_level: 'basic', premium: false, is_verified: false };
  const isPremium = Boolean(premium.premium);
  const isProPlus = premium.profile_level === 'pro_plus' || premium.profile_level === 'enterprise';
  const isEnterprise = premium.profile_level === 'enterprise';
  const players = useMemo(
    () =>
      Object.fromEntries(
        (data?.players || []).map((player) => [player.id, player]),
      ),
    [data],
  );
  const matches = data?.external_matches || [];
  const recent = matches.filter(completed).slice(0, 5);
  const upcoming = matches.filter((match) => !completed(match)).slice(0, 5);
  const stats = data?.stats || {};
  const winRate = stats.matches
    ? Math.round((n(stats.wins) / n(stats.matches)) * 100)
    : 0;
  const goalDifference = n(stats.goals) - n(stats.goals_against);
  const form = recent.map((match) =>
    n(match.club_score) > n(match.opponent_score)
      ? "W"
      : n(match.club_score) < n(match.opponent_score)
        ? "L"
        : "D",
  );
  const leaders = useMemo(() => {
    const list = data?.players || [];
    return {
      scorers: [...list].sort((a, b) => n(b.goals) - n(a.goals)).slice(0, 5),
      assists: [...list]
        .sort((a, b) => n(b.assists) - n(a.assists))
        .slice(0, 5),
    };
  }, [data]);
  const selectedTeamId = searchParams.get("team") || "";
  const visibleSquads = selectedTeamId
    ? (data?.squads || []).filter(
        (squad) =>
          squad.id === selectedTeamId ||
          squad.source_team_id === selectedTeamId,
      )
    : data?.squads || [];
  useEffect(() => {
    if (selectedTeamId && data?.squads?.length) setTab("squad");
  }, [selectedTeamId, data?.squads?.length]);

  usePageMeta(
    club
      ? {
          title: site?.seo_title || club.seo_title || (isPremium ? `${club.name} | Official ${isProPlus ? "Performance" : "Professional"} Club Profile | SKOR Africa` : `${club.name} | SKOR Africa`),
          description: site?.seo_description || club.seo_description || club.description || `Official ${club.name} club profile, fixtures, results and squad records on SKOR Africa.`,
          url: `https://skor.africa/club/${club.slug || slug}`,
          image: site?.hero_image_url || club.logo_url,
          structuredData: {
            "@context": "https://schema.org",
            "@type": "SportsOrganization",
            name: club.name,
            url: `https://skor.africa/club/${club.slug || slug}`,
            logo: club.logo_url || undefined,
            description: club.description || undefined,
            address:
              club.city || club.state
                ? {
                    "@type": "PostalAddress",
                    addressLocality: club.city || undefined,
                    addressRegion: club.state || undefined,
                    addressCountry: "NG",
                  }
                : undefined,
          },
        }
      : {},
  );
  if (error)
    return (
      <div className="grid min-h-screen place-items-center bg-[#07100b] p-8 text-white">
        <Empty title="Club page unavailable" text={error} />
      </div>
    );
  if (!data)
    return (
      <div className="grid min-h-screen place-items-center bg-[#07100b] text-white/50">
        Loading club home...
      </div>
    );

  const primary = site?.primary_color || club.primary_color || "#BFFE00";
  const secondary = site?.secondary_color || club.secondary_color || "#07100b";
  const logo = site?.logo_url || club.logo_url;
  const latestTrophy = data.trophies?.[0];
  const isClaimed = club.claim_status === "claimed";
  const myClaim = claims.find(
    (c) => c.claimant_user_id && c.claimant_user_id === user?.id,
  );
  const submitClubClaim = async () => {
    if (!user) return skor.auth.redirectToLogin(window.location.href);
    if (isClaimed || claimSaving) return;
    if (myClaim && String(myClaim.status || "").toLowerCase() !== "rejected")
      return toast.info(
        `Your club claim is already ${myClaim.status || "pending"}.`,
      );
    setClaimSaving(true);
    try {
      const sourceRegistration =
        [...(data.registrations || [])]
          .filter(
            (r) =>
              r.club_id === club.id && (r.tournament_id || r.competition_id),
          )
          .sort(
            (a, b) =>
              new Date(b.created_at || b.created_date || 0) -
              new Date(a.created_at || a.created_date || 0),
          )[0] || null;
      const row = await skor.entities.ClubClaim.create({
        club_id: club.id,
        club_name: club.name,
        claimant_user_id: user.id || user.email || "",
        claimant_email: user.email,
        claimant_name: user.full_name || user.name || user.email,
        role: claimForm.role || "manager",
        proof_text:
          claimForm.proof_text ||
          `I am the ${claimForm.role || "manager"} of ${club.name}.`,
        source_tournament_id: sourceRegistration?.tournament_id || null,
        source_competition_id: sourceRegistration?.competition_id || null,
        approval_route:
          sourceRegistration?.tournament_id ||
          sourceRegistration?.competition_id
            ? "tournament_organizer"
            : "skor_admin",
        status: "pending",
      });
      setClaims((prev) => [row, ...prev]);
      setClaimOpen(false);
      toast.success(
        sourceRegistration
          ? "Claim sent to the tournament organizer for verification"
          : "Claim sent to SKOR Africa for verification",
      );
    } catch (error) {
      toast.error(error?.message || "Could not submit club claim");
    } finally {
      setClaimSaving(false);
    }
  };
  const tabs = [
    ["overview", "Overview"],
    ["matches", "Matches"],
    ["squad", "Squad"],
    ["statistics", "Statistics"],
    ["history", "History"],
    ["transfers", "Transfers"],
    ["trophies", `Trophies (${data.trophies?.length || 0})`],
    ["news", `News (${data.news?.length || 0})`],
    ["media", "Media"],
    ["fans", "Fans"],
    ["sponsors", "Sponsors"],
    ["contact", "Contact"],
  ];
  const sendClubContact = async () => {
    if (contactSaving) return;
    setContactSaving(true);
    try {
      await submitPublicContactRequest({
        targetType: "club",
        targetId: club.id,
        senderName: contactForm.name,
        senderEmail: contactForm.email,
        senderPhone: contactForm.phone,
        subject: contactForm.subject,
        message: contactForm.message,
        consentToContact: contactForm.consent,
      });
      setContactOpen(false);
      setContactForm({
        name: "",
        email: "",
        phone: "",
        subject: "Club enquiry",
        message: "",
        consent: false,
      });
      toast.success(`Message sent securely to ${club.name}`);
    } catch (contactError) {
      toast.error(contactError?.message || "Could not send your message");
    } finally {
      setContactSaving(false);
    }
  };

  return (
    <div className="min-h-screen text-white" style={{ background: secondary }}>
      <header className="sticky top-0 z-40 border-b border-white/10 bg-black/75 backdrop-blur-xl">
        <div className="mx-auto flex h-20 max-w-7xl items-center gap-4 px-5">
          {logo ? (
            <img
              src={logo}
              alt={`${club.name} logo`}
              className="h-14 w-14 rounded-xl bg-white object-contain p-1.5"
            />
          ) : (
            <Shield style={{ color: primary }} />
          )}
          <div>
            <p className="font-black">{site?.site_title || club.name}</p>
            <p
              className="flex items-center gap-1.5 text-[9px] font-black uppercase tracking-[.2em]"
              style={{ color: primary }}
            >
              {premium.is_verified && <BadgeCheck size={11} />}
              {isEnterprise ? "Official digital club headquarters" : isPremium ? "Official professional club profile" : "Official club home"}
            </p>
          </div>
          <Link
            to="/match-centre"
            className="ml-auto hidden items-center gap-2 rounded-xl border border-white/15 px-4 py-2 text-xs font-black uppercase text-white/70 sm:flex"
          >
            <Radio size={15} /> Match centre
          </Link>
        </div>
      </header>
      <main>
        <section className={`relative isolate overflow-hidden border-b ${isPremium ? "border-white/20" : "border-white/10"}`}>
          <div
            className="absolute inset-0 -z-30"
            style={{
              background: isEnterprise
                ? `radial-gradient(circle at 82% 16%,${primary}55,transparent 28%),linear-gradient(115deg,#050505,${secondary})`
                : isProPlus
                  ? `radial-gradient(circle at 82% 16%,${primary}45,transparent 30%),linear-gradient(115deg,${secondary},#0b0715)`
                  : `linear-gradient(115deg,${secondary},${primary}${isPremium ? "55" : "35"})`,
            }}
          />
          {site?.hero_image_url && (
            <img
              src={site.hero_image_url}
              alt=""
              className={`absolute inset-0 -z-20 h-full w-full object-cover ${isPremium ? "opacity-55" : "opacity-35"}`}
            />
          )}
          <div className="absolute inset-0 -z-10 bg-gradient-to-t from-black via-black/35 to-transparent" />
          <div className={`mx-auto grid ${isPremium ? "min-h-[600px]" : "min-h-[510px]"} max-w-7xl items-end gap-10 px-5 py-12 lg:grid-cols-[1.35fr_.65fr]`}>
            <div>
              <div className="mb-5 flex flex-wrap gap-2">
                <span className="rounded-full bg-white px-3 py-1 text-[10px] font-black uppercase tracking-wider text-black">
                  Official club site
                </span>
                {premium.is_verified && (
                  <span className="flex items-center gap-1 rounded-full border border-sky-300/30 bg-sky-400/15 px-3 py-1 text-[10px] font-black uppercase text-sky-200">
                    <BadgeCheck size={12} /> Verified club
                  </span>
                )}
                {isPremium && (
                  <span className="flex items-center gap-1 rounded-full border border-white/20 bg-black/30 px-3 py-1 text-[10px] font-black uppercase text-white/80 backdrop-blur">
                    <Star size={11} style={{ color: primary }} /> {isEnterprise ? "Digital Club HQ" : isProPlus ? "Performance Profile" : "Professional Profile"}
                  </span>
                )}
                {isClaimed && (
                  <span className="flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-3 py-1 text-[10px] font-black uppercase text-emerald-300">
                    <BadgeCheck size={12} /> Claimed club
                  </span>
                )}
              </div>
              <div className="flex items-end gap-6">
                {logo && (
                  <img
                    src={logo}
                    alt=""
                    className="hidden h-36 w-36 rounded-3xl bg-white object-contain p-3 shadow-2xl sm:block"
                  />
                )}
                <div>
                  <p
                    className="text-xs font-black uppercase tracking-[.24em]"
                    style={{ color: primary }}
                  >
                    {[club.city, club.state].filter(Boolean).join(" · ") ||
                      "African football"}
                  </p>
                  <h1 className="mt-2 text-5xl font-black leading-[.88] tracking-[-.055em] sm:text-7xl">
                    {club.name}
                  </h1>
                </div>
              </div>
              {isPremium && (
                <p className="mt-5 max-w-3xl text-sm font-black uppercase tracking-[.14em]" style={{ color: primary }}>
                  {site?.premium_tagline || (isEnterprise ? "Official Digital Club Headquarters" : isProPlus ? "Performance, player development and club intelligence" : "Official professional club profile")}
                </p>
              )}
              <p className="mt-6 max-w-3xl text-base leading-7 text-white/60">
                {club.description ||
                  "A permanent football identity carrying every competition registration, player record, match result and club achievement on SKOR Africa."}
              </p>
              <div className="mt-5 flex flex-wrap gap-5 text-sm text-white/45">
                {(club.city || club.state) && (
                  <span className="flex gap-2">
                    <MapPin size={15} />
                    {[club.city, club.state].filter(Boolean).join(", ")}
                  </span>
                )}
                {club.home_ground && <span>{club.home_ground}</span>}
                {club.website_url && (
                  <a
                    href={club.website_url}
                    target="_blank"
                    rel="noreferrer"
                    style={{ color: primary }}
                  >
                    <ExternalLink className="mr-2 inline" size={15} />
                    Official website
                  </a>
                )}
              </div>
              {latestTrophy && (
                <button
                  onClick={() => setTab("trophies")}
                  className="mt-7 flex items-center gap-3 rounded-full border border-yellow-400/25 bg-yellow-400/10 px-4 py-2 text-left"
                >
                  <Trophy size={20} className="text-yellow-400" />
                  <span>
                    <b className="block text-[10px] uppercase tracking-widest text-yellow-300">
                      Latest title
                    </b>
                    <span className="text-sm">
                      {latestTrophy.season_year} ·{" "}
                      {latestTrophy.competition_name ||
                        latestTrophy.season_name}
                    </span>
                  </span>
                </button>
              )}
              <div className="mt-7 flex flex-wrap gap-3">
                <button
                  onClick={() =>
                    navigator.share?.({
                      title: club.name,
                      url: window.location.href,
                    })
                  }
                  className="flex items-center gap-2 rounded-xl bg-white px-4 py-3 text-xs font-black uppercase text-black"
                >
                  <Share2 size={15} /> Share club
                </button>
                <Link
                  to="/match-centre"
                  className="flex items-center gap-2 rounded-xl border border-white/20 px-4 py-3 text-xs font-black uppercase"
                >
                  <Radio size={15} /> Live football
                </Link>
                {isPremium && site?.public_cta_url && (
                  <a
                    href={site.public_cta_url}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-2 rounded-xl border px-4 py-3 text-xs font-black uppercase"
                    style={{ borderColor: `${primary}75`, color: primary }}
                  >
                    <ExternalLink size={15} /> {site.public_cta_label || "Visit club link"}
                  </a>
                )}
                {!isClaimed && (
                  <button
                    onClick={() =>
                      user
                        ? setClaimOpen(true)
                        : skor.auth.redirectToLogin(window.location.href)
                    }
                    disabled={
                      String(myClaim?.status || "").toLowerCase() === "pending"
                    }
                    className="flex items-center gap-2 rounded-xl border px-4 py-3 text-xs font-black uppercase disabled:opacity-60"
                    style={{ borderColor: `${primary}80`, color: primary }}
                  >
                    <UserCheck size={15} />
                    {String(myClaim?.status || "").toLowerCase() === "pending"
                      ? "Claim pending"
                      : "Claim this club"}
                  </button>
                )}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2">
                <PublicFollowButton
                  targetType="club"
                  targetId={club.id}
                  targetName={club.name}
                  accent={primary}
                  initialCount={followerCount}
                  onCountChange={setFollowerCount}
                />
              </div>
              {[
                ["Matches", stats.matches],
                ["Wins", stats.wins],
                ["Goals", stats.goals],
                ["Followers", followerCount],
                ["Trophies", stats.trophies],
                ["Players", stats.players],
              ].map(([label, value]) => (
                <div
                  key={label}
                  className="rounded-2xl border border-white/10 bg-black/35 p-5 text-center backdrop-blur"
                >
                  <p className="text-4xl font-black">{value || 0}</p>
                  <p className="mt-1 text-[10px] font-black uppercase tracking-[.2em] text-white/35">
                    {label}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>
        <ClubSportsStrip clubId={club.id} accent={primary} />
        {isProPlus && (site?.featured_video_url || (Array.isArray(site?.public_highlights) && site.public_highlights.length > 0)) && (
          <section className="border-b border-white/10 bg-black/35">
            <div className="mx-auto grid max-w-7xl gap-5 px-5 py-8 lg:grid-cols-[1.2fr_.8fr]">
              {site?.featured_video_url ? (
                <a href={site.featured_video_url} target="_blank" rel="noreferrer" className="group relative overflow-hidden rounded-3xl border border-white/10 bg-white/[.04] p-7">
                  <div className="flex items-center gap-3"><span className="grid h-12 w-12 place-items-center rounded-full bg-white text-black"><Play size={18} /></span><div><p className="text-[10px] font-black uppercase tracking-[.2em]" style={{color:primary}}>Featured club media</p><p className="mt-1 font-black">Watch the club feature</p></div></div>
                </a>
              ) : <div />}
              {Array.isArray(site?.public_highlights) && site.public_highlights.length > 0 && (
                <div className="grid gap-2 sm:grid-cols-2">
                  {site.public_highlights.slice(0,4).map((item,index)=><div key={index} className="rounded-2xl border border-white/10 bg-white/[.035] p-4"><Zap size={15} style={{color:primary}}/><p className="mt-3 text-sm font-bold">{typeof item === 'string' ? item : item?.title || item?.label || 'Club highlight'}</p>{typeof item === 'object' && item?.value && <p className="mt-1 text-xs text-white/40">{item.value}</p>}</div>)}
                </div>
              )}
            </div>
          </section>
        )}
        <div className="sticky top-20 z-30 border-b border-white/10 bg-black/70 backdrop-blur-xl">
          <nav className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-5 py-2">
            {tabs.map(([id, label]) => (
              <button
                key={id}
                onClick={() => setTab(id)}
                className="shrink-0 rounded-xl px-4 py-3 text-xs font-black"
                style={{
                  background: tab === id ? primary : "transparent",
                  color: tab === id ? "#061009" : "rgba(255,255,255,.45)",
                }}
              >
                {label}
              </button>
            ))}
          </nav>
        </div>
        {!!data.squads?.length && (
          <div className="border-b border-white/10 bg-black/35">
            <div className="mx-auto flex max-w-7xl items-center gap-2 overflow-x-auto px-5 py-3">
              <span className="mr-2 shrink-0 text-[10px] font-black uppercase tracking-widest text-white/35">
                Teams
              </span>
              <button
                onClick={() => {
                  const next = new URLSearchParams(searchParams);
                  next.delete("team");
                  setSearchParams(next, { replace: true });
                }}
                className="shrink-0 rounded-full border border-white/15 px-3 py-1.5 text-xs font-bold"
                style={{
                  background: !selectedTeamId ? primary : "transparent",
                  color: !selectedTeamId ? "#061009" : "white",
                }}
              >
                All teams
              </button>
              {data.squads.map((squad) => (
                <button
                  key={squad.id}
                  onClick={() => {
                    const next = new URLSearchParams(searchParams);
                    next.set("team", squad.id);
                    setSearchParams(next, { replace: true });
                    setTab("squad");
                  }}
                  className="shrink-0 rounded-full border border-white/15 px-3 py-1.5 text-xs font-bold"
                  style={{
                    background:
                      selectedTeamId === squad.id ||
                      selectedTeamId === squad.source_team_id
                        ? primary
                        : "transparent",
                    color:
                      selectedTeamId === squad.id ||
                      selectedTeamId === squad.source_team_id
                        ? "#061009"
                        : "white",
                  }}
                >
                  {squad.name}
                </button>
              ))}
            </div>
          </div>
        )}
        <section className="mx-auto max-w-7xl px-5 py-10">
          {/* Premium clubs paid for their own space: no SKOR-family adverts there. */}
          <div className="mb-8"><CommercialSponsorSlot placementKey="club_profile_inline" clubId={club.id} houseFallback={!isPremium} /></div>
          {tab === "overview" && (
            <div className="space-y-10">
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-8">
                <Stat
                  label="Players"
                  value={stats.players || 0}
                  icon={Users}
                  accent={primary}
                />
                <Stat
                  label="Seasons"
                  value={stats.seasons || 0}
                  icon={History}
                  accent={primary}
                />
                <Stat
                  label="Matches"
                  value={stats.matches || 0}
                  icon={CalendarDays}
                  accent={primary}
                />
                <Stat
                  label="Wins"
                  value={stats.wins || 0}
                  icon={Shield}
                  accent={primary}
                />
                <Stat
                  label="Goals"
                  value={stats.goals || 0}
                  icon={Target}
                  accent={primary}
                />
                <Stat
                  label="Goal difference"
                  value={goalDifference}
                  icon={Zap}
                  accent={primary}
                />
                <Stat
                  label="Trophies"
                  value={stats.trophies || 0}
                  icon={Trophy}
                  accent={primary}
                />
                <Stat
                  label="Fans"
                  value={followerCount}
                  icon={Heart}
                  accent={primary}
                />
              </div>
              <div className="grid gap-6 lg:grid-cols-[1.15fr_.85fr]">
                <article className="rounded-3xl border border-white/10 bg-white/[.035] p-7">
                  <p
                    className="text-[10px] font-black uppercase tracking-[.2em]"
                    style={{ color: primary }}
                  >
                    Club identity
                  </p>
                  <h2 className="mt-2 text-3xl font-black">
                    Inside {club.name}
                  </h2>
                  <div className="mt-6 grid gap-3 sm:grid-cols-2">
                    {[
                      ["Manager", club.manager_name || "Not published"],
                      ["Captain", club.captain_name || "Not published"],
                      ["Home ground", club.home_ground || "Not published"],
                      ["Founded", club.founded_year || "Not published"],
                      [
                        "Institution",
                        club.institution_name || "Independent club",
                      ],
                      [
                        "Status",
                        isClaimed ? "Claimed and managed" : "Open for claim",
                      ],
                    ].map(([label, value]) => (
                      <div key={label} className="rounded-2xl bg-black/20 p-4">
                        <p className="text-[10px] uppercase text-white/30">
                          {label}
                        </p>
                        <p className="mt-1 font-bold">{value}</p>
                      </div>
                    ))}
                  </div>
                  {(club.captain_whatsapp || club.manager_email) && (
                    <div
                      className="mt-6 rounded-2xl border p-5"
                      style={{
                        borderColor: `${primary}35`,
                        background: `${primary}0D`,
                      }}
                    >
                      <p
                        className="text-[10px] font-black uppercase tracking-widest"
                        style={{ color: primary }}
                      >
                        Contact the club
                      </p>
                      <p className="mt-2 text-sm leading-6 text-white/50">
                        Players, scouts and competition organizers can reach an
                        official through the published club contact.
                      </p>
                      <div className="mt-4 flex flex-wrap gap-2">
                        {club.captain_whatsapp && (
                          <a
                            href={`https://wa.me/${String(club.captain_whatsapp).replace(/\D/g, "")}?text=${encodeURIComponent(`Hello ${club.name}, I found your official club page on SKOR Africa.`)}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-2 rounded-xl px-4 py-3 text-xs font-black text-black"
                            style={{ background: primary }}
                          >
                            <MessageCircle size={15} /> WhatsApp club
                          </a>
                        )}
                        {club.manager_email && (
                          <a
                            href={`mailto:${club.manager_email}?subject=${encodeURIComponent(`Enquiry for ${club.name} via SKOR Africa`)}`}
                            className="inline-flex items-center gap-2 rounded-xl border border-white/15 px-4 py-3 text-xs font-black"
                          >
                            <Mail size={15} /> Email official
                          </a>
                        )}
                      </div>
                    </div>
                  )}
                </article>
                <article className="rounded-3xl border border-white/10 bg-white/[.035] p-7">
                  <BarChart3 style={{ color: primary }} />
                  <h2 className="mt-4 text-3xl font-black">Current form</h2>
                  <div className="mt-5 flex gap-2">
                    {form.length ? (
                      form.map((result, index) => (
                        <span
                          key={`${result}-${index}`}
                          className={`grid h-11 w-11 place-items-center rounded-full font-black ${result === "W" ? "bg-emerald-500 text-black" : result === "D" ? "bg-white/20" : "bg-red-500"}`}
                        >
                          {result}
                        </span>
                      ))
                    ) : (
                      <p className="text-sm text-white/35">
                        No completed match form available.
                      </p>
                    )}
                  </div>
                  <div className="mt-7 h-2 overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${winRate}%`, background: primary }}
                    />
                  </div>
                  <p className="mt-3 text-sm text-white/40">
                    {winRate}% all-time win rate
                  </p>
                  {!!data.officials?.length && (
                    <div className="mt-7 border-t border-white/10 pt-5">
                      <p className="text-[10px] font-black uppercase tracking-widest text-white/30">
                        Club officials
                      </p>
                      <div className="mt-3 grid gap-2">
                        {data.officials.slice(0, 4).map((person) => (
                          <div
                            key={person.id}
                            className="flex items-center gap-3 rounded-xl bg-black/20 p-3"
                          >
                            <div
                              className="grid h-9 w-9 place-items-center rounded-full text-xs font-black text-black"
                              style={{ background: primary }}
                            >
                              {String(person.invited_name || "O").slice(0, 1)}
                            </div>
                            <div>
                              <p className="text-sm font-bold">
                                {person.invited_name || "Club official"}
                              </p>
                              <p className="text-[10px] capitalize text-white/35">
                                {String(person.role || "official").replaceAll(
                                  "_",
                                  " ",
                                )}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </article>
              </div>
              <div className="grid gap-6 lg:grid-cols-2">
                {[
                  [
                    "Recent matches",
                    recent,
                    "Completed matches will appear here.",
                  ],
                  [
                    "Coming up",
                    upcoming,
                    "New fixtures will appear after they are published.",
                  ],
                ].map(([title, list, empty]) => (
                  <div key={title}>
                    <div className="mb-4 flex items-end justify-between">
                      <h2 className="text-3xl font-black">{title}</h2>
                      <button
                        onClick={() => setTab("matches")}
                        className="text-xs font-bold"
                        style={{ color: primary }}
                      >
                        View all
                      </button>
                    </div>
                    <div className="overflow-hidden rounded-3xl border border-white/10 bg-black/20">
                      {list.length ? (
                        list.map((match) => (
                          <MatchRow
                            key={match.id}
                            match={match}
                            clubName={club.name}
                            compact
                          />
                        ))
                      ) : (
                        <Empty
                          title={`No ${title.toLowerCase()}`}
                          text={empty}
                        />
                      )}
                    </div>
                  </div>
                ))}
              </div>
              {!!data.news?.length && (
                <NewsGrid
                  items={data.news.slice(0, 3)}
                  accent={primary}
                  title="Latest stories"
                />
              )}
            </div>
          )}
          {tab === "matches" && (
            <SectionHeading
              eyebrow="Match archive"
              title="All matches"
              accent={primary}
            >
              <div className="overflow-hidden rounded-3xl border border-white/10 bg-black/20">
                {matches.length ? (
                  matches.map((match) => (
                    <MatchRow
                      key={match.id}
                      match={match}
                      clubName={club.name}
                    />
                  ))
                ) : (
                  <Empty
                    title="No linked matches"
                    text="Competition matches linked to this club will appear here."
                  />
                )}
              </div>
            </SectionHeading>
          )}
          {tab === "transfers" && (
            <SectionHeading
              eyebrow="Player movement"
              title="Tournament transfer record"
              accent={primary}
            >
              <ClubTransferHistory clubId={club.id} accent={primary} />
            </SectionHeading>
          )}
          {tab === "squad" && (
            <SectionHeading
              eyebrow="Team personnel"
              title={
                selectedTeamId && visibleSquads[0]
                  ? visibleSquads[0].name
                  : "Club squads"
              }
              accent={primary}
            >
              <div className="space-y-10">
                {visibleSquads.length ? (
                  visibleSquads.map((squad) => (
                    <section key={squad.id}>
                      <div className="mb-4 flex items-center gap-3">
                        <Shirt style={{ color: primary }} />
                        <h3 className="text-2xl font-black">{squad.name}</h3>
                        <span className="text-sm text-white/30">
                          {
                            data.members.filter(
                              (member) => member.squad_id === squad.id,
                            ).length
                          }{" "}
                          players
                        </span>
                      </div>
                      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                        {data.members
                          .filter((member) => member.squad_id === squad.id)
                          .map((member) => (
                            <PlayerCard
                              key={member.id}
                              member={member}
                              player={
                                players[
                                  member.player_id || member.player_profile_id
                                ]
                              }
                              accent={primary}
                            />
                          ))}
                      </div>
                    </section>
                  ))
                ) : (
                  <Empty
                    icon={Users}
                    title="No squad published"
                    text="Player records will appear after they are linked to this club."
                  />
                )}
                {!selectedTeamId && <PastPlayers list={data.past_players} accent={primary} />}
              </div>
            </SectionHeading>
          )}
          {tab === "statistics" && (
            <SectionHeading
              eyebrow="Performance"
              title="Club statistics"
              accent={primary}
            >
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Stat
                  label="Played"
                  value={stats.matches || 0}
                  icon={CalendarDays}
                  accent={primary}
                />
                <Stat
                  label="Won"
                  value={stats.wins || 0}
                  icon={Shield}
                  accent={primary}
                />
                <Stat
                  label="Drawn"
                  value={stats.draws || 0}
                  icon={Medal}
                  accent={primary}
                />
                <Stat
                  label="Lost"
                  value={stats.losses || 0}
                  icon={Zap}
                  accent={primary}
                />
                <Stat
                  label="Goals for"
                  value={stats.goals || 0}
                  icon={Target}
                  accent={primary}
                />
                <Stat
                  label="Goals against"
                  value={stats.goals_against || 0}
                  icon={Target}
                  accent={primary}
                />
                <Stat
                  label="Goal difference"
                  value={goalDifference}
                  icon={BarChart3}
                  accent={primary}
                />
                <Stat
                  label="Win rate"
                  value={`${winRate}%`}
                  icon={Star}
                  accent={primary}
                />
              </div>
              <div className="mt-8 grid gap-6 lg:grid-cols-2">
                {[
                  ["Top scorers", leaders.scorers, "goals"],
                  ["Top assists", leaders.assists, "assists"],
                ].map(([title, list, field]) => (
                  <LeaderList
                    key={title}
                    title={title}
                    list={list}
                    field={field}
                    accent={primary}
                  />
                ))}
              </div>
            </SectionHeading>
          )}
          {tab === "history" && (
            <SectionHeading
              eyebrow="Permanent record"
              title="Competition history"
              accent={primary}
            >
              <div className="grid gap-4 md:grid-cols-2">
                {data.history?.rows?.length ? (
                  data.history.rows.map((row) => (
                    <article
                      key={`${row.id}-${row.name}`}
                      className="rounded-3xl border border-white/10 bg-white/[.035] p-6"
                    >
                      <div className="flex items-start justify-between gap-4">
                        <div>
                          <p
                            className="text-[10px] font-black uppercase tracking-widest"
                            style={{ color: primary }}
                          >
                            {row.year || "Season"}
                          </p>
                          <h3 className="mt-1 text-2xl font-black">
                            {row.name}
                          </h3>
                          <p className="mt-1 text-sm text-white/35">
                            {row.status || "Registered"}
                          </p>
                        </div>
                        {row.result && (
                          <span className="rounded-full bg-yellow-400/15 px-3 py-1 text-xs font-black text-yellow-300">
                            {row.result}
                          </span>
                        )}
                      </div>
                      <div className="mt-6 grid grid-cols-4 gap-2">
                        {[
                          ["P", row.played],
                          ["W", row.won],
                          ["GF", row.goals_for],
                          ["PTS", row.points],
                        ].map(([label, value]) => (
                          <div
                            key={label}
                            className="rounded-xl bg-black/25 p-3 text-center"
                          >
                            <b>{value || 0}</b>
                            <p className="mt-1 text-[9px] text-white/30">
                              {label}
                            </p>
                          </div>
                        ))}
                      </div>
                    </article>
                  ))
                ) : (
                  <Empty
                    icon={History}
                    title="No history published"
                    text="Every linked competition season will build this permanent club record."
                  />
                )}
              </div>
            </SectionHeading>
          )}
          {tab === "trophies" && (
            <SectionHeading
              eyebrow="Honours"
              title="Trophy cabinet"
              accent="#FDE047"
            >
              <div className="space-y-4">
                {data.trophies?.length ? (
                  data.trophies.map((trophy, index) => (
                    <article
                      key={trophy.id}
                      className={`rounded-3xl border p-7 ${index === 0 ? "border-yellow-400/35 bg-yellow-400/[.08]" : "border-white/10 bg-white/[.035]"}`}
                    >
                      <div className="flex items-center gap-5">
                        <div className="grid h-16 w-16 place-items-center rounded-2xl bg-yellow-400/15">
                          <Trophy className="h-8 w-8 text-yellow-400" />
                        </div>
                        <div>
                          <p className="text-[10px] font-black uppercase tracking-widest text-yellow-300">
                            {trophy.title || "Champions"}
                          </p>
                          <h3 className="mt-1 text-3xl font-black">
                            {trophy.season_year || trophy.season_name}
                          </h3>
                          <p className="mt-1 text-white/45">
                            {trophy.competition_name || trophy.season_name}
                          </p>
                        </div>
                      </div>
                    </article>
                  ))
                ) : (
                  <Empty
                    icon={Trophy}
                    title="No trophies recorded"
                    text="Verified championship records will appear here."
                  />
                )}
              </div>
            </SectionHeading>
          )}
          {tab === "news" && (
            <SectionHeading
              eyebrow="Newsroom"
              title="Club news"
              accent={primary}
            >
              <NewsGrid items={data.news || []} accent={primary} />
            </SectionHeading>
          )}
          {tab === "media" && <MediaSection data={data} accent={primary} />}
          {tab === "fans" && (
            <SectionHeading eyebrow="Community" title="Fans" accent={primary}>
              <div className="grid gap-6 lg:grid-cols-3">
                <article className="rounded-3xl border border-white/10 bg-white/[.035] p-8">
                  <Heart className="h-9 w-9" style={{ color: primary }} />
                  <p className="mt-5 text-6xl font-black">{followerCount}</p>
                  <p className="mt-2 text-sm uppercase tracking-widest text-white/35">
                    Club followers
                  </p>
                </article>
                <article className="rounded-3xl border border-white/10 bg-white/[.035] p-8">
                  <Zap className="h-9 w-9" style={{ color: primary }} />
                  <p className="mt-5 text-6xl font-black">
                    {data.reactions?.length || 0}
                  </p>
                  <p className="mt-2 text-sm uppercase tracking-widest text-white/35">
                    Fan reactions
                  </p>
                </article>
                <article className="rounded-3xl border border-white/10 bg-white/[.035] p-8">
                  <h3 className="text-2xl font-black">
                    Stand with {club.name}
                  </h3>
                  <p className="mt-3 leading-7 text-white/45">
                    Follow the club for match, squad and history updates.
                  </p>
                  <div className="mt-6">
                    <PublicFollowButton
                      targetType="club"
                      targetId={club.id}
                      targetName={club.name}
                      accent={primary}
                      initialCount={followerCount}
                      onCountChange={setFollowerCount}
                    />
                  </div>
                </article>
              </div>
            </SectionHeading>
          )}
          {tab === "sponsors" && (
            <SectionHeading
              eyebrow="Partners"
              title="Club sponsors"
              accent={primary}
            >
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {data.sponsors?.length ? (
                  data.sponsors.map((sponsor) => (
                    <a
                      key={sponsor.id}
                      href={sponsor.website_url || "#"}
                      target={sponsor.website_url ? "_blank" : undefined}
                      rel="noreferrer"
                      className="rounded-3xl border border-white/10 bg-white/[.035] p-7"
                    >
                      <div className="flex items-center gap-4">
                        {sponsor.logo_url ? (
                          <img
                            src={sponsor.logo_url}
                            alt={sponsor.name}
                            className="h-16 w-16 rounded-2xl bg-white object-contain p-2"
                          />
                        ) : (
                          <Star
                            className="h-10 w-10"
                            style={{ color: primary }}
                          />
                        )}
                        <div>
                          <p className="text-[10px] font-black uppercase text-white/30">
                            {sponsor.tier ||
                              sponsor.placement ||
                              "Club partner"}
                          </p>
                          <h3 className="mt-1 text-xl font-black">
                            {sponsor.name}
                          </h3>
                        </div>
                      </div>
                    </a>
                  ))
                ) : (
                  <Empty
                    icon={Star}
                    title="No sponsors published"
                    text="Official club partners and sponsors will appear here."
                  />
                )}
              </div>
            </SectionHeading>
          )}
          {tab === "contact" && (
            <SectionHeading
              eyebrow="Private contact relay"
              title={`Contact ${club.name}`}
              accent={primary}
            >
              <div className="max-w-2xl rounded-3xl border border-white/10 bg-white/[.035] p-6">
                <p className="mb-5 text-sm leading-6 text-white/50">
                  Send a secure message to the club. SKOR does not expose the
                  official's private email or phone number.
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <input
                    value={contactForm.name}
                    onChange={(e) =>
                      setContactForm((f) => ({ ...f, name: e.target.value }))
                    }
                    placeholder="Your name"
                    className="rounded-xl border border-white/10 bg-black/30 p-3"
                  />
                  <input
                    type="email"
                    value={contactForm.email}
                    onChange={(e) =>
                      setContactForm((f) => ({ ...f, email: e.target.value }))
                    }
                    placeholder="Your email"
                    className="rounded-xl border border-white/10 bg-black/30 p-3"
                  />
                  <input
                    value={contactForm.phone}
                    onChange={(e) =>
                      setContactForm((f) => ({ ...f, phone: e.target.value }))
                    }
                    placeholder="Phone (optional)"
                    className="rounded-xl border border-white/10 bg-black/30 p-3"
                  />
                  <input
                    value={contactForm.subject}
                    onChange={(e) =>
                      setContactForm((f) => ({ ...f, subject: e.target.value }))
                    }
                    placeholder="Subject"
                    className="rounded-xl border border-white/10 bg-black/30 p-3"
                  />
                  <textarea
                    rows={5}
                    value={contactForm.message}
                    onChange={(e) =>
                      setContactForm((f) => ({ ...f, message: e.target.value }))
                    }
                    placeholder="Your message"
                    className="resize-none rounded-xl border border-white/10 bg-black/30 p-3 sm:col-span-2"
                  />
                  <label className="flex items-start gap-3 text-xs leading-5 text-white/50 sm:col-span-2">
                    <input
                      type="checkbox"
                      checked={contactForm.consent}
                      onChange={(e) =>
                        setContactForm((f) => ({
                          ...f,
                          consent: e.target.checked,
                        }))
                      }
                      className="mt-1"
                    />
                    I agree that SKOR Africa may share this message and my
                    contact details with the club.
                  </label>
                  <button
                    onClick={sendClubContact}
                    disabled={contactSaving || !contactForm.consent}
                    className="rounded-xl p-3 font-black text-black disabled:opacity-40 sm:col-span-2"
                    style={{ background: primary }}
                  >
                    {contactSaving ? "Sending…" : "Send private message"}
                  </button>
                </div>
              </div>
            </SectionHeading>
          )}
        </section>
      </main>
      <footer className="border-t border-white/10 p-8 text-center text-xs text-white/25">
        {club.name} · Official club home on SKOR Africa
      </footer>
      {claimOpen && !isClaimed && (
        <div
          className="fixed inset-0 z-[100] grid place-items-center bg-black/80 p-4 backdrop-blur-sm"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setClaimOpen(false);
          }}
        >
          <div className="w-full max-w-lg rounded-3xl border border-white/10 bg-[#0b1510] p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p
                  className="text-[10px] font-black uppercase tracking-[.2em]"
                  style={{ color: primary }}
                >
                  Club verification
                </p>
                <h2 className="mt-1 text-3xl font-black">Claim {club.name}</h2>
                <p className="mt-2 text-sm leading-6 text-white/45">
                  If this club entered SKOR through a tournament, its organizer
                  will review the claim first. Otherwise SKOR Africa will review
                  it.
                </p>
              </div>
              <button
                onClick={() => setClaimOpen(false)}
                className="rounded-xl border border-white/10 p-2 text-white/60"
              >
                <X size={18} />
              </button>
            </div>
            <div className="mt-5 space-y-4">
              <label className="block">
                <span className="mb-1 block text-xs font-bold uppercase text-white/45">
                  Your role
                </span>
                <select
                  value={claimForm.role}
                  onChange={(e) =>
                    setClaimForm((f) => ({ ...f, role: e.target.value }))
                  }
                  className="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-3 text-white"
                >
                  <option value="manager">Manager</option>
                  <option value="coach">Coach</option>
                  <option value="owner">Owner</option>
                  <option value="media_officer">Media Officer</option>
                  <option value="staff">Club Staff</option>
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-bold uppercase text-white/45">
                  Verification note
                </span>
                <textarea
                  rows={4}
                  value={claimForm.proof_text}
                  onChange={(e) =>
                    setClaimForm((f) => ({ ...f, proof_text: e.target.value }))
                  }
                  placeholder={`Briefly explain your role at ${club.name}`}
                  className="w-full resize-none rounded-xl border border-white/10 bg-black/30 px-3 py-3 text-white outline-none"
                />
              </label>
              <button
                onClick={submitClubClaim}
                disabled={claimSaving}
                className="w-full rounded-xl px-4 py-3 text-sm font-black uppercase text-black disabled:opacity-60"
                style={{ background: primary }}
              >
                {claimSaving ? "Submitting..." : "Submit club claim"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function SectionHeading({ eyebrow, title, accent, children }) {
  return (
    <div>
      <p
        className="text-[10px] font-black uppercase tracking-[.2em]"
        style={{ color: accent }}
      >
        {eyebrow}
      </p>
      <h2 className="mt-2 text-4xl font-black">{title}</h2>
      <div className="mt-7">{children}</div>
    </div>
  );
}

function LeaderList({ title, list, field, accent }) {
  const active = list.filter((player) => n(player[field]));
  return (
    <article className="rounded-3xl border border-white/10 bg-white/[.035] p-6">
      <h3 className="text-2xl font-black">{title}</h3>
      <div className="mt-5 divide-y divide-white/10">
        {active.length ? (
          active.map((player, index) => (
            <div key={player.id} className="flex items-center gap-3 py-3">
              <span className="grid h-8 w-8 place-items-center rounded-full bg-white/10 text-xs font-black">
                {index + 1}
              </span>
              <span className="flex-1 font-bold">
                {player.display_name || player.full_name}
              </span>
              <b style={{ color: accent }}>{player[field]}</b>
            </div>
          ))
        ) : (
          <p className="py-8 text-sm text-white/35">
            No individual {field} data published.
          </p>
        )}
      </div>
    </article>
  );
}

function NewsGrid({ items, accent, title }) {
  return (
    <div>
      {title && <h2 className="mb-4 text-3xl font-black">{title}</h2>}
      <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
        {items.length ? (
          items.map((item) => (
            <Link
              to={item.slug ? `/news/${item.slug}` : "#"}
              key={item.id}
              className="group overflow-hidden rounded-3xl border border-white/10 bg-white/[.035]"
            >
              {item.cover_image_url || item.cover_image ? (
                <img
                  src={item.cover_image_url || item.cover_image}
                  alt=""
                  className="aspect-video w-full object-cover transition group-hover:scale-[1.02]"
                />
              ) : (
                <div className="grid aspect-video place-items-center bg-black/25">
                  <Newspaper className="text-white/10" />
                </div>
              )}
              <div className="p-5">
                <p
                  className="text-[10px] font-black uppercase"
                  style={{ color: accent }}
                >
                  {item.category || "Club news"}
                </p>
                <h3 className="mt-2 text-lg font-black">{item.title}</h3>
                <p className="mt-2 line-clamp-2 text-sm leading-6 text-white/35">
                  {item.excerpt || item.content}
                </p>
                <p className="mt-4 text-xs text-white/25">
                  {date(item.published_at || item.created_at)}
                </p>
              </div>
            </Link>
          ))
        ) : (
          <Empty
            icon={Newspaper}
            title="No club news yet"
            text="Official news and match stories connected to this club will appear here."
          />
        )}
      </div>
    </div>
  );
}

function MediaSection({ data, accent }) {
  return (
    <SectionHeading eyebrow="Gallery" title="Media" accent={accent}>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {data.media?.length ? (
          data.media.map((item) => {
            const src = item.url || item.external_url || item.thumbnail_url;
            const video = String(item.media_type || item.mime_type).includes(
              "video",
            );
            return (
              <article
                key={item.id}
                className="overflow-hidden rounded-3xl border border-white/10 bg-white/[.035]"
              >
                {src ? (
                  <div className="relative aspect-video">
                    {video ? (
                      <video
                        src={src}
                        controls
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <img
                        src={src}
                        alt={item.caption || ""}
                        className="h-full w-full object-cover"
                      />
                    )}
                    {video && <Play className="absolute left-4 top-4" />}
                  </div>
                ) : (
                  <div className="grid aspect-video place-items-center">
                    <Image className="text-white/10" />
                  </div>
                )}
                <p className="p-4 text-sm text-white/50">
                  {item.caption || "Club media"}
                </p>
              </article>
            );
          })
        ) : (
          <Empty
            icon={Image}
            title="No media published"
            text="Photos, videos and match-day content will appear here."
          />
        )}
      </div>
      {!!data.stories?.length && (
        <div className="mt-10">
          <h3 className="text-2xl font-black">Match stories</h3>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {data.stories.map((story) => (
              <article
                key={story.id}
                className="rounded-2xl border border-white/10 p-5"
              >
                <p
                  className="text-[10px] font-black uppercase"
                  style={{ color: accent }}
                >
                  {story.story_type || "Match story"}
                </p>
                <h4 className="mt-2 text-lg font-black">{story.title}</h4>
                <p className="mt-2 text-sm leading-6 text-white/35">
                  {story.summary || story.body}
                </p>
              </article>
            ))}
          </div>
        </div>
      )}
    </SectionHeading>
  );
}
