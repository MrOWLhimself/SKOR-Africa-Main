import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import {
  BarChart3,
  FileText,
  Globe2,
  Newspaper,
  Plus,
  ShieldCheck,
  UsersRound,
  Mail,
  Send,
  Radio,
  Crown,
  CreditCard,
  Users2,
  UploadCloud,
  Trash2,
  Clock3,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { clubPlatformService } from "@/lib/clubPlatformService";
import ClubProfileStudio from "@/components/club/ClubProfileStudio";
import ClubEnterprisePanel from "@/components/club/ClubEnterprisePanel";
import ClubBillingPanel from "@/components/club/ClubBillingPanel";
import ClubFanCRMPanel from "@/components/club/ClubFanCRMPanel";
import { clubGrowth, uploadClubFile } from "@/lib/clubGrowthV37";

const tabs = [
  ["teams", "Teams", UsersRound],
  ["external", "External competitions", Globe2],
  ["analysis", "Analysis", FileText],
  ["news", "Club newsroom", Newspaper],
  ["growth", "Growth", BarChart3],
  ["communications", "Fan communications", Mail],
  ["profile", "Public profile", ShieldCheck],
  ["billing", "Billing", CreditCard],
  ["fan-crm", "Fan CRM", Users2],
  ["enterprise", "Enterprise HQ", Crown],
];
const input =
  "w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm outline-none focus:border-primary/60";
const EMPTY_LIST = [];
const blankTeam = {
  name: "",
  squad_type: "academy",
  age_group: "Under 17",
  gender: "male",
  sport_slug: "football",
};
const blankCompetition = {
  name: "",
  season: "",
  sport_slug: "football",
  organizer: "",
  country: "Nigeria",
  source_url: "",
  squad_id: "",
};
const blankMatch = {
  external_competition_id: "",
  squad_id: "",
  opponent_name: "",
  played_at: "",
  venue: "",
  home_away: "home",
  club_score: "",
  opponent_score: "",
  status: "scheduled",
  source_url: "",
};
const blankAnalysis = {
  title: "",
  squad_id: "",
  match_id: "",
  external_match_id: "",
  opponent_name: "",
  match_date: "",
  formation: "",
  result_summary: "",
  possession: "",
  shots: "",
  shots_on_target: "",
  passes: "",
  pass_accuracy: "",
  tackles: "",
  tactical_review: "",
  strengths: "",
  improvements: "",
  visibility: "private",
  source_type: "club_supplied",
};
const blankReview = {
  analysis_id: "",
  squad_id: "",
  player_id: "",
  player_profile_id: "",
  player_name: "",
  position_played: "",
  minutes: "",
  rating: "",
  strengths: "",
  improvements: "",
  coach_comment: "",
  shared_with_player: false,
};
const blankStory = {
  title: "",
  excerpt: "",
  content: "",
  cover_image_url: "",
  category: "Club News",
  competition_id: "",
  player_id: "",
  seo_title: "",
  seo_description: "",
  seo_keywords: "",
  tags: [],
};
const blankExternalEvent = {
  external_match_id: "",
  event_minute: "",
  stoppage_time: "",
  event_type: "goal",
  team_side: "club",
  player_id: "",
  assist_player_id: "",
  secondary_player_id: "",
  note: "",
};
const blankNewsletter = { subject: "", preview_text: "", message: "" };
const blankTelegram = { notification_type: "update", text: "" };

function Field({ label, children }) {
  return (
    <label className="block text-xs font-bold text-muted-foreground">
      <span className="mb-1.5 block">{label}</span>
      {children}
    </label>
  );
}
function Empty({ children }) {
  return (
    <div className="rounded-2xl border border-dashed border-border p-7 text-center text-sm text-muted-foreground">
      {children}
    </div>
  );
}

export default function ClubPlatformPanel({
  club,
  access,
  matches = EMPTY_LIST,
  players = EMPTY_LIST,
  section = "",
  showNavigation = true,
  showHero = true,
}) {
  const qc = useQueryClient();
  const [tab, setTab] = useState(section || "teams");
  const [team, setTeam] = useState(blankTeam);
  const [competition, setCompetition] = useState(blankCompetition);
  const [match, setMatch] = useState(blankMatch);
  const [analysis, setAnalysis] = useState(blankAnalysis);
  const [review, setReview] = useState(blankReview);
  const [story, setStory] = useState(blankStory);
  const [externalEvent, setExternalEvent] = useState(blankExternalEvent);
  const [newsletter, setNewsletter] = useState(blankNewsletter);
  const [telegram, setTelegram] = useState(blankTelegram);
  const { data = {}, isLoading } = useQuery({
    queryKey: ["club-platform-v729", club?.id],
    queryFn: () => clubPlatformService.overview(club.id),
    enabled: !!club?.id,
  });
  useEffect(() => {
    if (section) setTab(section);
  }, [section]);

  const plan = data.capabilities?.plan_key || data.entitlement?.plan_key || "club_basic";
  const pro = Boolean(data.capabilities?.is_paid);
  const plus = plan === "club_pro_plus" || plan === "club_enterprise";
  const enterprise = plan === "club_enterprise";
  const can = (feature) => Boolean(data.capabilities?.features?.includes?.(feature) || data.capabilities?.[`can_${feature}`]);
  const mutate = useMutation({
    mutationFn: ({ action, payload }) =>
      clubPlatformService.action(club.id, action, payload),
    onSuccess: (_, variables) => {
      qc.invalidateQueries({ queryKey: ["club-platform-v729", club.id] });
      toast.success(variables.message || "Saved");
    },
    onError: (e) =>
      toast.error(e?.message || "The action could not be completed"),
  });
  const submitAnalysis = useMutation({
    mutationFn: (id) => clubPlatformService.submitAnalysis(club.id, id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["club-platform-v729", club.id] });
      toast.success("Analysis submitted for verification");
    },
    onError: (e) =>
      toast.error(e?.message || "Analysis could not be submitted"),
  });
  const communicationsMutation = useMutation({
    mutationFn: ({ channel, payload }) =>
      channel === "email"
        ? clubPlatformService.sendNewsletter(club.id, payload)
        : clubPlatformService.sendTelegram(club.id, payload),
    onSuccess: (result, variables) => {
      qc.invalidateQueries({ queryKey: ["club-platform-v729", club.id] });
      if (variables.channel === "email") {
        toast.success(`Newsletter queued for ${result?.queued || 0} followers`);
        setNewsletter(blankNewsletter);
      } else {
        toast.success(`Telegram update sent to ${result?.notified || 0} followers`);
        setTelegram(blankTelegram);
      }
    },
    onError: (e) => toast.error(e?.message || "Communication could not be sent"),
  });
  const coverUpload = useMutation({
    mutationFn: async (file) => {
      const providers = await clubGrowth.providers(club.id);
      const provider = (providers || []).find((item) => item.is_default) || (providers || [])[0];
      if (!provider) throw new Error("No active club media storage provider is configured");
      return uploadClubFile(club.id, file, provider.id, "media", {
        media_type: "image",
        caption: story.title || "Club newsroom cover",
        visibility: "public",
      });
    },
    onSuccess: (media) => {
      const url = media?.url || media?.public_url;
      if (url) setStory((current) => ({ ...current, cover_image_url: url }));
      toast.success("Cover image uploaded");
    },
    onError: (e) => toast.error(e?.message || "Cover image upload failed"),
  });
  const rosterPlayers = data.roster_players?.length ? data.roster_players : players;
  const selectedRoster = (value) =>
    rosterPlayers.find((player) =>
      [player.player_id, player.player_profile_id, player.id].filter(Boolean).includes(value),
    );
  const eventPayload = () => {
    const scorer = selectedRoster(externalEvent.player_id);
    const assist = selectedRoster(externalEvent.assist_player_id);
    const secondary = selectedRoster(externalEvent.secondary_player_id);
    return {
      ...externalEvent,
      player_id: scorer?.player_id || scorer?.player_profile_id || scorer?.id || "",
      player_profile_id: scorer?.player_profile_id || "",
      player_name: scorer?.display_name || scorer?.full_name || "",
      assist_player_id: assist?.player_id || assist?.player_profile_id || assist?.id || "",
      assist_player_profile_id: assist?.player_profile_id || "",
      assist_player_name: assist?.display_name || assist?.full_name || "",
      secondary_player_id: secondary?.player_id || secondary?.player_profile_id || secondary?.id || "",
      secondary_player_profile_id: secondary?.player_profile_id || "",
      secondary_player_name: secondary?.display_name || secondary?.full_name || "",
    };
  };
  const run = (action, payload, message, reset) =>
    mutate.mutate({ action, payload, message }, { onSuccess: reset });
  const growth = data.growth || {};
  const communications = data.communications || {};
  const commCaps = communications.capabilities || data.capabilities || {};
  const metrics = useMemo(
    () => ({
      possession: analysis.possession,
      shots: analysis.shots,
      shots_on_target: analysis.shots_on_target,
      passes: analysis.passes,
      pass_accuracy: analysis.pass_accuracy,
      tackles: analysis.tackles,
    }),
    [analysis],
  );

  if (isLoading) return <Empty>Loading Club Platform...</Empty>;
  return (
    <section className="space-y-5">
      {showHero && <div className={`overflow-hidden rounded-[2rem] border p-6 sm:p-8 ${enterprise ? "border-amber-300/25 bg-[radial-gradient(circle_at_85%_10%,rgba(251,191,36,.18),transparent_28%),linear-gradient(120deg,#0b0b08,#15130b)]" : plus ? "border-violet-400/25 bg-[radial-gradient(circle_at_85%_10%,rgba(139,92,246,.22),transparent_30%),linear-gradient(120deg,#08070d,#12101d)]" : pro ? "border-primary/25 bg-[radial-gradient(circle_at_85%_10%,rgba(191,254,0,.16),transparent_30%),linear-gradient(120deg,#071008,#0c130d)]" : "border-border bg-card"}`}>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-black uppercase tracking-[.18em] text-primary">
              {enterprise ? "SKOR CLUB ENTERPRISE" : plus ? "SKOR CLUB PRO PLUS" : pro ? "SKOR CLUB PRO" : "SKOR CLUB PLATFORM"}
            </p>
            <h2 className="mt-1 font-heading text-3xl">
              {pro ? `${club.name} Command Centre` : `${club.name} operations`}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {enterprise ? "Organisation-wide operations, data, commercial intelligence and integrations." : plus ? "Performance, player development, advanced analytics and fan growth in one workspace." : pro ? "Professional records, match intelligence, publishing and club growth." : "Core teams, transfers and competition participation."}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Badge className="capitalize">
              {enterprise ? "Enterprise" : plus ? "Pro Plus" : pro ? "Club Pro" : "Club Basic"} {data.entitlement?.status === "trial" ? "trial" : ""}
            </Badge>
            {!pro && (
              <Button asChild variant="outline">
                <Link to={`/club-pricing?club_id=${encodeURIComponent(club.id)}&plan=club_pro`}>Upgrade to Club Pro</Link>
              </Button>
            )}
          </div>
        </div>
      </div>}
      {!pro && showHero && (
        <div className="rounded-2xl border border-amber-500/25 bg-amber-500/5 p-5">
          <p className="font-bold text-amber-300">Club Basic account</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Competition registration, squads, lineups and official competition
            records remain available. Transfers, squads and competition participation remain included. External records, analysis, newsroom and growth require Club Pro.
          </p>
        </div>
      )}
      {showNavigation && <div className="flex gap-2 overflow-x-auto pb-1">
        {tabs
          .filter(([id]) => id === "teams" || id === "billing" || (id === "fan-crm" ? plus : id === "enterprise" ? enterprise : pro))
          .map(([id, label, Icon]) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={`inline-flex shrink-0 items-center gap-2 rounded-xl border px-4 py-2 text-sm font-bold ${tab === id ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-muted-foreground"}`}
            >
              <Icon className="h-4 w-4" />
              {label}
            </button>
          ))}
      </div>}

      {tab === "teams" && (
        <div className="grid gap-5 lg:grid-cols-[.8fr_1.2fr]">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              run("create_squad", team, "Team created", () =>
                setTeam(blankTeam),
              );
            }}
            className="space-y-3 rounded-2xl border border-border bg-card p-5"
          >
            <h3 className="font-heading text-xl">Create club team</h3>
            <Field label="Team name">
              <input
                className={input}
                value={team.name}
                onChange={(e) => setTeam({ ...team, name: e.target.value })}
                placeholder="Under 17"
                required
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Type">
                <select
                  className={input}
                  value={team.squad_type}
                  onChange={(e) =>
                    setTeam({ ...team, squad_type: e.target.value })
                  }
                >
                  <option value="senior">First team</option>
                  <option value="reserve">Reserve</option>
                  <option value="academy">Academy</option>
                  <option value="women">Women</option>
                </select>
              </Field>
              <Field label="Age group">
                <input
                  className={input}
                  value={team.age_group}
                  onChange={(e) =>
                    setTeam({ ...team, age_group: e.target.value })
                  }
                  placeholder="Under 13"
                />
              </Field>
            </div>
            <Field label="Gender">
              <select
                className={input}
                value={team.gender}
                onChange={(e) => setTeam({ ...team, gender: e.target.value })}
              >
                <option value="male">Male</option>
                <option value="female">Female</option>
                <option value="mixed">Mixed</option>
              </select>
            </Field>
            <Button
              className="w-full"
              disabled={mutate.isPending || !access.can("manage_squad")}
            >
              <Plus className="mr-2 h-4 w-4" />
              Create team
            </Button>
          </form>
          <div>
            <h3 className="mb-3 font-heading text-xl">Club teams</h3>
            {data.squads?.length ? (
              <div className="grid gap-3 sm:grid-cols-2">
                {data.squads.map((s) => (
                  <article
                    key={s.id}
                    className="rounded-2xl border border-border bg-card p-4"
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="font-bold">{s.name}</p>
                        <p className="text-xs capitalize text-muted-foreground">
                          {s.age_group || s.squad_type} · {s.gender}
                        </p>
                      </div>
                      <Badge variant="outline">
                        {s.is_active ? "Active" : "Inactive"}
                      </Badge>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <Empty>No teams created yet.</Empty>
            )}
          </div>
        </div>
      )}

      {tab === "external" && pro && (
        <div className="space-y-6">
          <div className="grid gap-5 lg:grid-cols-2">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                run(
                  "create_external_competition",
                  competition,
                  "External competition created",
                  () => setCompetition(blankCompetition),
                );
              }}
              className="space-y-3 rounded-2xl border border-border bg-card p-5"
            >
              <h3 className="font-heading text-xl">Add external competition</h3>
              <Field label="Competition name">
                <input
                  className={input}
                  required
                  value={competition.name}
                  onChange={(e) =>
                    setCompetition({ ...competition, name: e.target.value })
                  }
                />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Season">
                  <input
                    className={input}
                    value={competition.season}
                    onChange={(e) =>
                      setCompetition({ ...competition, season: e.target.value })
                    }
                    placeholder="2026/27"
                  />
                </Field>
                <Field label="Team">
                  <select
                    className={input}
                    value={competition.squad_id}
                    onChange={(e) =>
                      setCompetition({
                        ...competition,
                        squad_id: e.target.value,
                      })
                    }
                  >
                    <option value="">Whole club</option>
                    {data.squads?.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              <Field label="Organizer">
                <input
                  className={input}
                  value={competition.organizer}
                  onChange={(e) =>
                    setCompetition({
                      ...competition,
                      organizer: e.target.value,
                    })
                  }
                />
              </Field>
              <Field label="Official source URL">
                <input
                  className={input}
                  type="url"
                  value={competition.source_url}
                  onChange={(e) =>
                    setCompetition({
                      ...competition,
                      source_url: e.target.value,
                    })
                  }
                />
              </Field>
              <Button className="w-full" disabled={mutate.isPending}>
                Save competition
              </Button>
            </form>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                run(
                  "create_external_match",
                  match,
                  "External match saved",
                  () => setMatch(blankMatch),
                );
              }}
              className="space-y-3 rounded-2xl border border-border bg-card p-5"
            >
              <h3 className="font-heading text-xl">
                Add external fixture or result
              </h3>
              <Field label="Competition">
                <select
                  required
                  className={input}
                  value={match.external_competition_id}
                  onChange={(e) =>
                    setMatch({
                      ...match,
                      external_competition_id: e.target.value,
                    })
                  }
                >
                  <option value="">Select competition</option>
                  {data.external_competitions?.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} {c.season}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Opponent">
                <input
                  required
                  className={input}
                  value={match.opponent_name}
                  onChange={(e) =>
                    setMatch({ ...match, opponent_name: e.target.value })
                  }
                />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Date and time">
                  <input
                    className={input}
                    type="datetime-local"
                    value={match.played_at}
                    onChange={(e) =>
                      setMatch({ ...match, played_at: e.target.value })
                    }
                  />
                </Field>
                <Field label="Venue">
                  <input
                    className={input}
                    value={match.venue}
                    onChange={(e) =>
                      setMatch({ ...match, venue: e.target.value })
                    }
                  />
                </Field>
                <Field label="Club score">
                  <input
                    className={input}
                    type="number"
                    min="0"
                    value={match.club_score}
                    onChange={(e) =>
                      setMatch({
                        ...match,
                        club_score: e.target.value,
                        status: "completed",
                      })
                    }
                  />
                </Field>
                <Field label="Opponent score">
                  <input
                    className={input}
                    type="number"
                    min="0"
                    value={match.opponent_score}
                    onChange={(e) =>
                      setMatch({
                        ...match,
                        opponent_score: e.target.value,
                        status: "completed",
                      })
                    }
                  />
                </Field>
              </div>
              <Button className="w-full" disabled={mutate.isPending}>
                Save fixture or result
              </Button>
            </form>
          </div>
          <div className="grid gap-5 lg:grid-cols-[.8fr_1.2fr]">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const payload = eventPayload();
                run(
                  "create_external_match_event",
                  payload,
                  "Match event added",
                  () => setExternalEvent(blankExternalEvent),
                );
              }}
              className="space-y-3 rounded-2xl border border-border bg-card p-5"
            >
              <div>
                <p className="text-xs font-black uppercase tracking-[.16em] text-primary">Match timeline</p>
                <h3 className="mt-1 font-heading text-xl">Add match event</h3>
                <p className="mt-1 text-xs text-muted-foreground">Record goals, assists, cards, substitutions and short match notes for external fixtures.</p>
              </div>
              <Field label="External match">
                <select
                  required
                  className={input}
                  value={externalEvent.external_match_id}
                  onChange={(e) => setExternalEvent({ ...externalEvent, external_match_id: e.target.value })}
                >
                  <option value="">Select match</option>
                  {data.external_matches?.map((m) => (
                    <option key={m.id} value={m.id}>
                      {club.name} vs {m.opponent_name}{m.played_at ? ` · ${new Date(m.played_at).toLocaleDateString()}` : ""}
                    </option>
                  ))}
                </select>
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Event">
                  <select className={input} value={externalEvent.event_type} onChange={(e) => setExternalEvent({ ...externalEvent, event_type: e.target.value })}>
                    <option value="goal">Goal</option>
                    <option value="own_goal">Own goal</option>
                    <option value="yellow_card">Yellow card</option>
                    <option value="red_card">Red card</option>
                    <option value="substitution">Substitution</option>
                    <option value="penalty_missed">Penalty missed</option>
                    <option value="note">Match note</option>
                  </select>
                </Field>
                <Field label="Side">
                  <select className={input} value={externalEvent.team_side} onChange={(e) => setExternalEvent({ ...externalEvent, team_side: e.target.value })}>
                    <option value="club">{club.name}</option>
                    <option value="opponent">Opponent</option>
                  </select>
                </Field>
                <Field label="Minute">
                  <input className={input} type="number" min="0" max="150" value={externalEvent.event_minute} onChange={(e) => setExternalEvent({ ...externalEvent, event_minute: e.target.value })} placeholder="67" />
                </Field>
                <Field label="Stoppage">
                  <input className={input} type="number" min="0" max="30" value={externalEvent.stoppage_time} onChange={(e) => setExternalEvent({ ...externalEvent, stoppage_time: e.target.value })} placeholder="0" />
                </Field>
              </div>
              {externalEvent.team_side === "club" && externalEvent.event_type !== "note" && (
                <>
                  <Field label={externalEvent.event_type === "substitution" ? "Player off" : externalEvent.event_type === "goal" ? "Scorer" : "Player"}>
                    <select className={input} value={externalEvent.player_id} onChange={(e) => setExternalEvent({ ...externalEvent, player_id: e.target.value })}>
                      <option value="">Select squad player</option>
                      {rosterPlayers.map((p) => {
                        const value = p.player_id || p.player_profile_id || p.id;
                        return <option key={p.membership_id || value} value={value}>{p.display_name || p.full_name}{p.jersey_number ? ` · #${p.jersey_number}` : ""}</option>;
                      })}
                    </select>
                  </Field>
                  {externalEvent.event_type === "goal" && (
                    <Field label="Assist">
                      <select className={input} value={externalEvent.assist_player_id} onChange={(e) => setExternalEvent({ ...externalEvent, assist_player_id: e.target.value })}>
                        <option value="">No assist / unknown</option>
                        {rosterPlayers.map((p) => {
                          const value = p.player_id || p.player_profile_id || p.id;
                          return <option key={p.membership_id || value} value={value}>{p.display_name || p.full_name}</option>;
                        })}
                      </select>
                    </Field>
                  )}
                  {externalEvent.event_type === "substitution" && (
                    <Field label="Player on">
                      <select className={input} value={externalEvent.secondary_player_id} onChange={(e) => setExternalEvent({ ...externalEvent, secondary_player_id: e.target.value })}>
                        <option value="">Select replacement</option>
                        {rosterPlayers.map((p) => {
                          const value = p.player_id || p.player_profile_id || p.id;
                          return <option key={p.membership_id || value} value={value}>{p.display_name || p.full_name}</option>;
                        })}
                      </select>
                    </Field>
                  )}
                </>
              )}
              <Field label="Note">
                <input className={input} value={externalEvent.note} onChange={(e) => setExternalEvent({ ...externalEvent, note: e.target.value })} placeholder="Optional short detail" />
              </Field>
              <Button className="w-full" disabled={mutate.isPending || !externalEvent.external_match_id}>
                <Clock3 className="mr-2 h-4 w-4" /> Add event
              </Button>
            </form>
            <div className="rounded-2xl border border-border bg-card p-5">
              <h3 className="font-heading text-xl">Recent external match events</h3>
              <p className="mt-1 text-xs text-muted-foreground">Club-supplied timeline records. Verified external results remain subject to SKOR evidence review.</p>
              <div className="mt-4 space-y-2">
                {data.external_match_events?.length ? data.external_match_events.slice(0, 20).map((ev) => {
                  const linked = data.external_matches?.find((m) => m.id === ev.external_match_id);
                  return (
                    <article key={ev.id} className="flex items-start gap-3 rounded-xl border border-border/70 p-3">
                      <div className="grid h-9 w-12 shrink-0 place-items-center rounded-lg bg-primary/10 text-xs font-black text-primary">
                        {ev.event_minute != null ? `${ev.event_minute}${ev.stoppage_time ? `+${ev.stoppage_time}` : ""}'` : "EVENT"}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold capitalize">{String(ev.event_type || "event").replaceAll("_", " ")}</p>
                        <p className="text-xs text-muted-foreground">{ev.player_name || (ev.team_side === "opponent" ? linked?.opponent_name : club.name)}{ev.assist_player_name ? ` · Assist: ${ev.assist_player_name}` : ""}{ev.secondary_player_name ? ` · On: ${ev.secondary_player_name}` : ""}</p>
                        {ev.note && <p className="mt-1 text-xs text-muted-foreground">{ev.note}</p>}
                      </div>
                      <button type="button" onClick={() => run("delete_external_match_event", { event_id: ev.id }, "Event removed")} className="rounded-lg p-2 text-muted-foreground hover:bg-destructive/10 hover:text-destructive" aria-label="Remove event"><Trash2 className="h-4 w-4" /></button>
                    </article>
                  );
                }) : <Empty>No external match events recorded yet.</Empty>}
              </div>
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            {data.external_matches?.map((m) => (
              <article
                key={m.id}
                className="rounded-2xl border border-border bg-card p-4"
              >
                <p className="text-xs text-primary">
                  {m.verification_status?.replaceAll("_", " ")}
                </p>
                <p className="mt-1 font-bold">
                  {club.name} {m.club_score ?? "–"} {m.opponent_score ?? "–"}{" "}
                  {m.opponent_name}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {m.played_at
                    ? new Date(m.played_at).toLocaleString()
                    : "Date pending"}{" "}
                  · {m.venue || "Venue pending"}
                </p>
              </article>
            ))}
          </div>
        </div>
      )}

      {tab === "analysis" && pro && (
        <div className="space-y-6">
          <div className="grid gap-5 lg:grid-cols-[.9fr_1.1fr]">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                run(
                  "create_analysis",
                  { ...analysis, team_metrics: metrics },
                  "Match analysis saved",
                  () => setAnalysis(blankAnalysis),
                );
              }}
              className="space-y-3 rounded-2xl border border-border bg-card p-5"
            >
              <h3 className="font-heading text-xl">Build match analysis</h3>
              <Field label="Report title">
                <input
                  required
                  className={input}
                  value={analysis.title}
                  onChange={(e) =>
                    setAnalysis({ ...analysis, title: e.target.value })
                  }
                />
              </Field>
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="SKOR match">
                  <select
                    className={input}
                    value={analysis.match_id}
                    onChange={(e) => {
                      const m = matches.find((x) => x.id === e.target.value);
                      const clubIsHome =
                        m?.home_team_id === club.id ||
                        m?.home_club_id === club.id ||
                        String(m?.home_team_name || "").toLowerCase() ===
                          String(club.name || "").toLowerCase();
                      setAnalysis({
                        ...analysis,
                        match_id: e.target.value,
                        external_match_id: "",
                        opponent_name: m
                          ? clubIsHome
                            ? m.away_team_name
                            : m.home_team_name
                          : analysis.opponent_name,
                        match_date:
                          m?.match_date?.slice(0, 10) || analysis.match_date,
                        source_type: "skor_match",
                      });
                    }}
                  >
                    <option value="">Select SKOR match</option>
                    {matches.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.home_team_name} vs {m.away_team_name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="External match">
                  <select
                    className={input}
                    value={analysis.external_match_id}
                    onChange={(e) => {
                      const m = data.external_matches?.find(
                        (x) => x.id === e.target.value,
                      );
                      setAnalysis({
                        ...analysis,
                        match_id: "",
                        external_match_id: e.target.value,
                        opponent_name:
                          m?.opponent_name || analysis.opponent_name,
                        match_date:
                          m?.played_at?.slice(0, 10) || analysis.match_date,
                        source_type: "external_match",
                      });
                    }}
                  >
                    <option value="">Select external match</option>
                    {data.external_matches?.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.opponent_name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Formation">
                  <input
                    className={input}
                    value={analysis.formation}
                    onChange={(e) =>
                      setAnalysis({ ...analysis, formation: e.target.value })
                    }
                    placeholder="4-3-3"
                  />
                </Field>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {[
                  ["possession", "Possession %"],
                  ["shots", "Shots"],
                  ["shots_on_target", "On target"],
                  ["passes", "Passes"],
                  ["pass_accuracy", "Pass %"],
                  ["tackles", "Tackles"],
                ].map(([key, label]) => (
                  <Field key={key} label={label}>
                    <input
                      className={input}
                      type="number"
                      min="0"
                      value={analysis[key]}
                      onChange={(e) =>
                        setAnalysis({ ...analysis, [key]: e.target.value })
                      }
                    />
                  </Field>
                ))}
              </div>
              <Field label="Result summary">
                <input
                  className={input}
                  value={analysis.result_summary}
                  onChange={(e) =>
                    setAnalysis({ ...analysis, result_summary: e.target.value })
                  }
                  placeholder="Won 2-1"
                />
              </Field>
              <Field label="Tactical review">
                <textarea
                  className={`${input} min-h-24`}
                  value={analysis.tactical_review}
                  onChange={(e) =>
                    setAnalysis({
                      ...analysis,
                      tactical_review: e.target.value,
                    })
                  }
                />
              </Field>
              <Field label="Strengths">
                <textarea
                  className={input}
                  value={analysis.strengths}
                  onChange={(e) =>
                    setAnalysis({ ...analysis, strengths: e.target.value })
                  }
                />
              </Field>
              <Field label="Areas to improve">
                <textarea
                  className={input}
                  value={analysis.improvements}
                  onChange={(e) =>
                    setAnalysis({ ...analysis, improvements: e.target.value })
                  }
                />
              </Field>
              <Button className="w-full" disabled={mutate.isPending}>
                Save analysis
              </Button>
            </form>
            <div>
              <h3 className="mb-3 font-heading text-xl">Analysis reports</h3>
              {data.analyses?.length ? (
                <div className="space-y-3">
                  {data.analyses.map((a) => (
                    <article
                      key={a.id}
                      className="rounded-2xl border border-border bg-card p-4"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="font-bold">{a.title}</p>
                          <p className="text-xs text-muted-foreground">
                            {a.match_date || "Undated"} ·{" "}
                            {a.result_summary ||
                              a.opponent_name ||
                              "Match report"}
                          </p>
                        </div>
                        <Badge variant="outline">
                          {a.source_type?.replaceAll("_", " ")}
                        </Badge>
                      </div>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <Button asChild variant="outline" size="sm">
                          <Link to={`/club-analysis/${a.id}`}>
                            <FileText className="mr-2 h-4 w-4" />
                            Open and print
                          </Link>
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          disabled={
                            submitAnalysis.isPending ||
                            a.submission_status === "submitted"
                          }
                          onClick={() => submitAnalysis.mutate(a.id)}
                        >
                          {a.submission_status === "submitted"
                            ? "Submitted"
                            : "Submit for verification"}
                        </Button>
                      </div>
                    </article>
                  ))}
                </div>
              ) : (
                <Empty>No analysis reports yet.</Empty>
              )}
            </div>
          </div>
          {can("player_development") ? (
          <div className="grid gap-5 lg:grid-cols-[.9fr_1.1fr]">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                run("create_player_review", review, "Player review saved", () =>
                  setReview(blankReview),
                );
              }}
              className="space-y-3 rounded-2xl border border-border bg-card p-5"
            >
              <h3 className="font-heading text-xl">
                Player development review
              </h3>
              <Field label="Analysis report">
                <select
                  required
                  className={input}
                  value={review.analysis_id}
                  onChange={(e) =>
                    setReview({ ...review, analysis_id: e.target.value })
                  }
                >
                  <option value="">Select report</option>
                  {data.analyses?.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.title}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Linked club player">
                <select
                  className={input}
                  value={review.player_id}
                  onChange={(e) => {
                    const player = players.find(
                      (item) => item.id === e.target.value,
                    );
                    setReview({
                      ...review,
                      player_id: e.target.value,
                      player_profile_id: player?.profile_id || "",
                      player_name:
                        player?.display_name ||
                        player?.full_name ||
                        review.player_name,
                    });
                  }}
                >
                  <option value="">Manual player name</option>
                  {players.map((player) => (
                    <option key={player.id} value={player.id}>
                      {player.display_name || player.full_name || "Player"}
                    </option>
                  ))}
                </select>
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Player name">
                  <input
                    required
                    className={input}
                    value={review.player_name}
                    onChange={(e) =>
                      setReview({ ...review, player_name: e.target.value })
                    }
                  />
                </Field>
                <Field label="Position">
                  <input
                    className={input}
                    value={review.position_played}
                    onChange={(e) =>
                      setReview({ ...review, position_played: e.target.value })
                    }
                  />
                </Field>
                <Field label="Minutes">
                  <input
                    className={input}
                    type="number"
                    min="0"
                    max="180"
                    value={review.minutes}
                    onChange={(e) =>
                      setReview({ ...review, minutes: e.target.value })
                    }
                  />
                </Field>
                <Field label="Rating / 10">
                  <input
                    className={input}
                    type="number"
                    min="0"
                    max="10"
                    step="0.1"
                    value={review.rating}
                    onChange={(e) =>
                      setReview({ ...review, rating: e.target.value })
                    }
                  />
                </Field>
              </div>
              <Field label="Strengths">
                <textarea
                  className={input}
                  value={review.strengths}
                  onChange={(e) =>
                    setReview({ ...review, strengths: e.target.value })
                  }
                />
              </Field>
              <Field label="Areas to improve">
                <textarea
                  className={input}
                  value={review.improvements}
                  onChange={(e) =>
                    setReview({ ...review, improvements: e.target.value })
                  }
                />
              </Field>
              <Field label="Coach comment">
                <textarea
                  className={input}
                  value={review.coach_comment}
                  onChange={(e) =>
                    setReview({ ...review, coach_comment: e.target.value })
                  }
                />
              </Field>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={review.shared_with_player}
                  onChange={(e) =>
                    setReview({
                      ...review,
                      shared_with_player: e.target.checked,
                    })
                  }
                />{" "}
                Share with linked player
              </label>
              <Button className="w-full" disabled={mutate.isPending}>
                Save player review
              </Button>
            </form>
            <div>
              <h3 className="mb-3 font-heading text-xl">Development history</h3>
              {data.player_reviews?.length ? (
                <div className="space-y-3">
                  {data.player_reviews.map((r) => (
                    <article
                      key={r.id}
                      className="rounded-2xl border border-border bg-card p-4"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="font-bold">
                            {r.player_name || "Player review"}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {r.position_played || "Position not recorded"} ·{" "}
                            {r.minutes || 0} minutes
                          </p>
                        </div>
                        <Badge variant="outline">
                          {r.rating ? `${r.rating}/10` : "Unrated"}
                        </Badge>
                      </div>
                      {r.coach_comment && (
                        <p className="mt-3 text-sm text-muted-foreground">
                          {r.coach_comment}
                        </p>
                      )}
                    </article>
                  ))}
                </div>
              ) : (
                <Empty>No player development reviews yet.</Empty>
              )}
            </div>
          </div>
          ) : (
            <div className="rounded-3xl border border-violet-400/20 bg-violet-400/[.06] p-6">
              <div className="flex items-start gap-4">
                <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-violet-300 text-black"><Crown className="h-5 w-5" /></div>
                <div><p className="text-xs font-black uppercase tracking-[.16em] text-violet-300">Club Pro Plus</p><h3 className="mt-1 text-xl font-black">Player Development Centre</h3><p className="mt-2 max-w-2xl text-sm text-muted-foreground">Player reviews, development targets and advanced performance history are reserved for Pro Plus and Enterprise. Your Club Pro match analysis remains fully available above.</p></div>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === "news" && pro && (
        <div className="grid gap-5 lg:grid-cols-[.9fr_1.1fr]">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              run(
                "submit_news",
                story,
                "Story submitted to the SKOR Newsroom",
                () => setStory(blankStory),
              );
            }}
            className="space-y-3 rounded-2xl border border-border bg-card p-5"
          >
            <h3 className="font-heading text-xl">Submit club news</h3>
            <Field label="Headline">
              <input
                required
                className={input}
                value={story.title}
                onChange={(e) => setStory({ ...story, title: e.target.value })}
              />
            </Field>
            <Field label="Summary">
              <textarea
                className={input}
                value={story.excerpt}
                onChange={(e) =>
                  setStory({ ...story, excerpt: e.target.value })
                }
              />
            </Field>
            <Field label="Full story">
              <textarea
                required
                className={`${input} min-h-40`}
                value={story.content}
                onChange={(e) =>
                  setStory({ ...story, content: e.target.value })
                }
              />
            </Field>
            <div className="rounded-xl border border-border p-3">
              <div className="flex flex-wrap items-end gap-3">
                <div className="min-w-0 flex-1">
                  <Field label="Cover image URL">
                    <input
                      className={input}
                      type="url"
                      value={story.cover_image_url}
                      onChange={(e) => setStory({ ...story, cover_image_url: e.target.value })}
                      placeholder="https://..."
                    />
                  </Field>
                </div>
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-border bg-background px-4 py-2.5 text-sm font-bold hover:border-primary/50">
                  <UploadCloud className="h-4 w-4" />
                  {coverUpload.isPending ? "Uploading..." : "Upload cover"}
                  <input
                    className="hidden"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={coverUpload.isPending}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) coverUpload.mutate(file);
                      e.target.value = "";
                    }}
                  />
                </label>
              </div>
              {story.cover_image_url && (
                <img src={story.cover_image_url} alt="News cover preview" className="mt-3 aspect-[16/9] w-full rounded-xl object-cover" />
              )}
            </div>
            <div className="rounded-xl border border-border bg-background/40 p-4">
              <p className="text-xs font-black uppercase tracking-[.16em] text-primary">Search visibility</p>
              <div className="mt-3 space-y-3">
                <Field label="SEO title">
                  <input className={input} value={story.seo_title} onChange={(e) => setStory({ ...story, seo_title: e.target.value })} placeholder={story.title || "Search result title"} maxLength={70} />
                </Field>
                <Field label="SEO description">
                  <textarea className={input} value={story.seo_description} onChange={(e) => setStory({ ...story, seo_description: e.target.value })} placeholder={story.excerpt || "Short description for search engines and social previews"} maxLength={180} />
                </Field>
                <Field label="SEO keywords">
                  <input className={input} value={story.seo_keywords} onChange={(e) => setStory({ ...story, seo_keywords: e.target.value })} placeholder={`${club.name}, football, club news`} />
                </Field>
                <Field label="Tags (comma separated)">
                  <input className={input} value={Array.isArray(story.tags) ? story.tags.join(", ") : story.tags || ""} onChange={(e) => setStory({ ...story, tags: e.target.value.split(",").map((x) => x.trim()).filter(Boolean) })} placeholder="matchday, transfer, academy" />
                </Field>
              </div>
            </div>
            <Button className="w-full" disabled={mutate.isPending || coverUpload.isPending}>
              <Newspaper className="mr-2 h-4 w-4" />
              Submit to Newsroom
            </Button>
          </form>
          <div>
            <h3 className="mb-3 font-heading text-xl">Publishing history</h3>
            {data.news?.length ? (
              <div className="space-y-3">
                {data.news.map((n) => (
                  <article
                    key={n.id}
                    className="rounded-2xl border border-border bg-card p-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <p className="font-bold">{n.title}</p>
                      <Badge variant="outline">
                        {n.submission_status || n.status}
                      </Badge>
                    </div>
                    {String(n.status).toLowerCase() === "published" && (
                      <Link
                        className="mt-2 inline-block text-xs font-bold text-primary"
                        to={`/blog/${n.slug}`}
                      >
                        Open story
                      </Link>
                    )}
                  </article>
                ))}
              </div>
            ) : (
              <Empty>No club stories submitted.</Empty>
            )}
          </div>
        </div>
      )}

      {tab === "growth" && pro && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            {[
              ["Followers", growth.followers],
              ["Players", growth.players],
              ["External matches", growth.matches],
              ["Stories", growth.stories],
              ["Reports", growth.analyses],
            ].map(([label, value]) => (
              <div
                key={label}
                className="rounded-2xl border border-border bg-card p-5"
              >
                <p className="font-heading text-3xl text-primary">
                  {Number(value || 0).toLocaleString()}
                </p>
                <p className="text-xs text-muted-foreground">{label}</p>
              </div>
            ))}
          </div>
          <div className="rounded-2xl border border-primary/20 bg-primary/5 p-5">
            <div className="flex gap-3">
              <ShieldCheck className="h-5 w-5 text-primary" />
              <div>
                <p className="font-bold">
                  Club growth is built from recorded activity
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Add teams, connect players, record external matches, publish
                  stories and complete analysis reports. SKOR keeps the history
                  and measures growth without inventing missing statistics.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === "communications" && pro && (
        <div className="space-y-5">
          <div className={`rounded-3xl border p-6 ${plus ? "border-violet-400/20 bg-violet-400/[.05]" : "border-primary/20 bg-primary/[.04]"}`}>
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div><p className="text-xs font-black uppercase tracking-[.16em] text-primary">Club Communications</p><h3 className="mt-1 text-2xl font-black">Own the relationship with your followers</h3><p className="mt-2 text-sm text-muted-foreground">Email and Telegram are sent through SKOR. Clubs choose the audience, but follower contact data remains protected.</p></div>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl border border-border bg-background/60 p-3"><p className="text-xl font-black">{communications.followers || 0}</p><p className="text-[9px] uppercase text-muted-foreground">Followers</p></div>
                <div className="rounded-xl border border-border bg-background/60 p-3"><p className="text-xl font-black">{communications.telegram_followers || 0}</p><p className="text-[9px] uppercase text-muted-foreground">Telegram</p></div>
                <div className="rounded-xl border border-border bg-background/60 p-3"><p className="text-xl font-black">{commCaps.remaining_email_credits || 0}</p><p className="text-[9px] uppercase text-muted-foreground">Email credits</p></div>
              </div>
            </div>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <div className="rounded-2xl border border-border bg-card p-5">
              <div className="flex items-start justify-between gap-3"><div><div className="flex items-center gap-2"><Mail className="h-5 w-5 text-primary"/><h3 className="font-heading text-xl">Club newsletter</h3></div><p className="mt-1 text-xs text-muted-foreground">{plus ? `Included allowance: ${commCaps.included_email_quota || 0} emails per billing period. Buy more credits when needed.` : can("newsletter") ? "Communications add-on active for this Club Pro account." : "Available to Club Pro as a separate Communications add-on. Included in Pro Plus with a monthly limit."}</p></div>{can("newsletter") && <Badge variant="outline">Active</Badge>}</div>
              {can("newsletter") ? (
                <form className="mt-5 space-y-3" onSubmit={(e)=>{e.preventDefault();communicationsMutation.mutate({channel:"email",payload:newsletter})}}>
                  <Field label="Subject"><input required className={input} value={newsletter.subject} onChange={(e)=>setNewsletter({...newsletter,subject:e.target.value})} placeholder="Matchday, transfer or club update"/></Field>
                  <Field label="Preview text"><input className={input} value={newsletter.preview_text} onChange={(e)=>setNewsletter({...newsletter,preview_text:e.target.value})} placeholder="Short inbox preview"/></Field>
                  <Field label="Message"><textarea required className={`${input} min-h-36`} value={newsletter.message} onChange={(e)=>setNewsletter({...newsletter,message:e.target.value})}/></Field>
                  <Button className="w-full" disabled={communicationsMutation.isPending || Number(commCaps.remaining_email_credits || 0) < 1}><Send className="mr-2 h-4 w-4"/>Send to club followers</Button>
                </form>
              ) : (
                <div className="mt-5 rounded-2xl border border-dashed border-border p-5"><p className="text-sm font-bold">Communications add-on required</p><p className="mt-1 text-xs text-muted-foreground">The newsletter composer stays locked until the add-on is activated. Your Club Pro tools are unaffected.</p></div>
              )}
            </div>

            <div className="rounded-2xl border border-border bg-card p-5">
              <div className="flex items-start justify-between gap-3"><div><div className="flex items-center gap-2"><Radio className="h-5 w-5 text-primary"/><h3 className="font-heading text-xl">Telegram club channel</h3></div><p className="mt-1 text-xs text-muted-foreground">{plus ? "Advanced matchday messaging for lineups, kickoff, goals, full time, news and transfers." : "Standard club updates for news, fixtures, results and transfers."}</p></div><Badge variant="outline" className="capitalize">{commCaps.telegram_level || "standard"}</Badge></div>
              <form className="mt-5 space-y-3" onSubmit={(e)=>{e.preventDefault();communicationsMutation.mutate({channel:"telegram",payload:telegram})}}>
                <Field label="Update type"><select className={input} value={telegram.notification_type} onChange={(e)=>setTelegram({...telegram,notification_type:e.target.value})}><option value="update">Club update</option><option value="news">News</option><option value="fixture">Fixture</option><option value="result">Result</option><option value="transfer">Transfer</option>{plus && <><option value="lineup">Starting XI</option><option value="kickoff">Kickoff</option><option value="goal">Goal</option><option value="half_time">Half time</option><option value="full_time">Full time</option></>}</select></Field>
                <Field label="Message"><textarea required className={`${input} min-h-36`} value={telegram.text} onChange={(e)=>setTelegram({...telegram,text:e.target.value})}/></Field>
                <Button className="w-full" disabled={communicationsMutation.isPending}><Send className="mr-2 h-4 w-4"/>Send Telegram update</Button>
              </form>
            </div>
          </div>

          {communications.recent_campaigns?.length > 0 && <div><h3 className="mb-3 font-heading text-xl">Recent newsletters</h3><div className="grid gap-3 md:grid-cols-2">{communications.recent_campaigns.map((c)=><article key={c.id} className="rounded-2xl border border-border bg-card p-4"><div className="flex items-start justify-between gap-3"><div><p className="font-bold">{c.subject}</p><p className="mt-1 text-xs text-muted-foreground">{c.recipient_count || 0} recipients · {c.sent_count || 0} sent</p></div><Badge variant="outline" className="capitalize">{c.status}</Badge></div></article>)}</div></div>}
        </div>
      )}



      {tab === "profile" && pro && <ClubProfileStudio club={club} />}

      {tab === "billing" && <ClubBillingPanel club={club} />}

      {tab === "fan-crm" && plus && <ClubFanCRMPanel club={club} />}

      {tab === "enterprise" && enterprise && <ClubEnterprisePanel club={club} />}
    </section>
  );
}
