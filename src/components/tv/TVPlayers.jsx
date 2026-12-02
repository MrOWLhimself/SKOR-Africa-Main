import React, { useState } from "react";
import { Link } from "react-router-dom";
import { publicPlayerPath } from "@/lib/publicEntityRoutes";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { supabase } from "@/lib/supabase";
import { toast } from "sonner";

const CATEGORIES = ["TOP SCORERS", "ASSISTS", "CARDS", "PENALTIES", "BEST PLAYER", "POLLS"];

const canonicalPlayerName = (value = "") => String(value).replace(/^\s*#?\d+\s+/, "").trim().replace(/\s+/g, " ").toLowerCase();

export default function TVPlayers({ players, teams, tournamentId, user, officialSponsor, readOnly = false }) {
  const [activeCategory, setActiveCategory] = useState("TOP SCORERS");
  const sponsorLabel = officialSponsor?.section_label || officialSponsor?.company_name;
  const teamMap = teams.reduce((acc, t) => { acc[t.id] = t.name; return acc; }, {});

  const { data: matches = [] } = useQuery({
    queryKey: ["tv-matches-players", tournamentId],
    queryFn: () => skor.entities.Match.filter({ tournament_id: tournamentId }),
    enabled: !!tournamentId,
  });

  // Aggregate goals/assists from MatchEvents as a supplement when TournamentPlayer stats are 0
  const { data: matchEvents = [] } = useQuery({
    queryKey: ["tv-match-events", tournamentId],
    queryFn: () => skor.entities.MatchEvent.filter({ tournament_id: tournamentId }),
    enabled: !!tournamentId,
    refetchInterval: 15000,
  });

  const { data: polls = [] } = useQuery({
    queryKey: ["tv-polls", tournamentId],
    queryFn: () => skor.entities.TournamentPoll.filter({ tournament_id: tournamentId, is_visible: true }, "-created_date", 20),
    enabled: !!tournamentId && activeCategory === "POLLS",
  });

  const { data: myVotes = [] } = useQuery({
    queryKey: ["tv-my-votes", tournamentId, user?.id],
    queryFn: () => skor.entities.PollVote.filter({ tournament_id: tournamentId, user_id: user.id }),
    enabled: !!tournamentId && !!user?.id && activeCategory === "POLLS",
  });

  // Build event-based stats map (name -> {goals, assists})
  const eventStatsMap = React.useMemo(() => {
    const map = {};
    matchEvents.forEach(e => {
      const displayName = String(e.player_name || "").replace(/^\s*#?\d+\s+/, "").trim();
      const key = canonicalPlayerName(displayName);
      if (!key) return;
      if (!map[key]) map[key] = { display_name: displayName, goals: 0, assists: 0 };
      if (e.event_type === "goal" || e.event_type === "penalty_goal") map[key].goals += 1;
      if (e.event_type === "assist") map[key].assists += 1;
    });
    return map;
  }, [matchEvents]);

  // Merge event stats into players (use whichever is higher)
  const enrichedPlayers = React.useMemo(() => {
    return players.map(p => {
      const eventStats = eventStatsMap[canonicalPlayerName(p.display_name)] || {};
      return {
        ...p,
        goals: Math.max(p.goals || 0, eventStats.goals || 0),
        assists: Math.max(p.assists || 0, eventStats.assists || 0),
      };
    });
  }, [players, eventStatsMap]);

  const getList = () => {
    const combined = [...enrichedPlayers, ...eventOnlyScorers];
    if (activeCategory === "TOP SCORERS")
      return combined.sort((a, b) => (b.goals || 0) - (a.goals || 0)).filter(p => (p.goals || 0) > 0);
    if (activeCategory === "ASSISTS")
      return combined.sort((a, b) => (b.assists || 0) - (a.assists || 0)).filter(p => (p.assists || 0) > 0);
    if (activeCategory === "CARDS")
      return [...enrichedPlayers].sort((a, b) => (b.yellow_cards || 0) + (b.red_cards || 0) * 2 - ((a.yellow_cards || 0) + (a.red_cards || 0) * 2)).filter(p => (p.yellow_cards || 0) + (p.red_cards || 0) > 0);
    return enrichedPlayers;
  };

  const getStat = (player) => {
    if (activeCategory === "TOP SCORERS") return { value: player.goals || 0, icon: "⚽" };
    if (activeCategory === "ASSISTS") return { value: player.assists || 0, icon: "🅰️" };
    if (activeCategory === "CARDS") return { value: `${player.yellow_cards || 0}🟡 ${player.red_cards || 0}🔴`, icon: "" };
    return { value: 0, icon: "" };
  };

  // Also build event-only top scorers for players not in TournamentPlayer list
  const eventOnlyScorers = React.useMemo(() => {
    const registeredNames = new Set(players.map(p => canonicalPlayerName(p.display_name)));
    return Object.entries(eventStatsMap)
      .filter(([key]) => !registeredNames.has(key))
      .map(([key, stats]) => ({ id: `event-${key}`, display_name: stats.display_name, goals: stats.goals, assists: stats.assists, yellow_cards: 0, red_cards: 0 }))
      .filter(p => p.goals > 0 || p.assists > 0);
  }, [eventStatsMap, players]);

  // Best player from matches with MOTM
  const bestPlayers = matches
    .filter(m => m.man_of_match_name)
    .reduce((acc, m) => {
      const name = m.man_of_match_name;
      acc[name] = (acc[name] || 0) + 1;
      return acc;
    }, {});
  const bestPlayerList = Object.entries(bestPlayers).sort((a, b) => b[1] - a[1]).map(([name, count]) => ({ name, count }));

  const list = getList();

  return (
    <div>
      {/* Category tabs */}
      <div className="flex gap-2 overflow-x-auto no-scrollbar pb-4">
        {CATEGORIES.map(cat => (
          <button key={cat} onClick={() => setActiveCategory(cat)}
            className="shrink-0 text-xs font-extrabold uppercase tracking-wider px-4 py-2 rounded-full transition-all"
            style={{
              background: activeCategory === cat ? "#BFFE00" : "rgba(255,255,255,0.06)",
              color: activeCategory === cat ? "#0D1117" : "rgba(255,255,255,0.5)",
            }}>
            {cat}
          </button>
        ))}
      </div>

      {/* Penalties tab */}
      {activeCategory === "PENALTIES" && (
        <PenaltiesSection players={players} tournamentId={tournamentId} />
      )}

      {/* Best Player (MOTM) */}
      {activeCategory === "BEST PLAYER" && (
        <div>
          {bestPlayerList.length === 0 ? (
            <div className="text-center py-16" style={{ color: "rgba(255,255,255,0.3)" }}>
              <p className="font-heading text-2xl mb-2">NO DATA YET</p>
              <p className="text-sm">Man of the Match awards will appear here.</p>
            </div>
          ) : (
            <div>
              <div className="flex items-center px-3 pb-2 mb-1" style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
                <span className="w-7 text-[10px] font-bold" style={{ color: "rgba(255,255,255,0.3)" }}>RANK</span>
                <span className="flex-1 text-[10px] font-bold" style={{ color: "rgba(255,255,255,0.3)" }}>PLAYER</span>
                <span className="text-[10px] font-bold" style={{ color: "rgba(255,255,255,0.3)" }}>MOTM AWARDS</span>
              </div>
              {bestPlayerList.map((p, i) => (
                <div key={p.name} className="flex items-center gap-3 px-3 py-3"
                  style={{ borderBottom: "1px solid rgba(255,255,255,0.04)" }}>
                  <div className="w-7 shrink-0 text-center">
                    <span className="font-heading text-sm" style={{ color: i === 0 ? "#FFD700" : "rgba(255,255,255,0.3)" }}>{i + 1}</span>
                  </div>
                  <div className="w-9 h-9 rounded-full flex items-center justify-center font-heading text-sm shrink-0"
                    style={{ background: i === 0 ? "rgba(191,254,0,0.12)" : "rgba(255,255,255,0.06)", color: i === 0 ? "#BFFE00" : "rgba(255,255,255,0.6)" }}>
                    {p.name[0]}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold truncate text-white">{p.name}</p>
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="font-heading text-xl" style={{ color: i === 0 ? "#BFFE00" : "rgba(255,255,255,0.9)" }}>{p.count}</span>
                    <span className="text-sm">⭐</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Polls tab */}
      {activeCategory === "POLLS" && (
        <PollsSection polls={polls} myVotes={myVotes} user={user} tournamentId={tournamentId} readOnly={readOnly} />
      )}

      {/* Stats tabs */}
      {["TOP SCORERS", "ASSISTS", "CARDS"].includes(activeCategory) && (
        <>
          <div className="flex items-center px-3 pb-2 mb-1" style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
            <span className="w-7 text-[10px] font-bold" style={{ color: "rgba(255,255,255,0.3)" }}>RANK</span>
            <span className="flex-1 text-[10px] font-bold" style={{ color: "rgba(255,255,255,0.3)" }}>
              {activeCategory === "TOP SCORERS" && sponsorLabel
                ? `${sponsorLabel} GOLDEN BOOT`
                : activeCategory === "ASSISTS" && sponsorLabel
                  ? `${sponsorLabel} ASSISTS`
                  : activeCategory}
            </span>
            <span className="text-[10px] font-bold" style={{ color: "rgba(255,255,255,0.3)" }}>STAT</span>
          </div>
          {list.length === 0 ? (
            <div className="text-center py-16" style={{ color: "rgba(255,255,255,0.3)" }}>
              <p className="font-heading text-2xl mb-2">NO DATA YET</p>
              <p className="text-sm">Stats will appear once matches are played.</p>
            </div>
          ) : (
            <div>
              {list.map((player, i) => {
                const stat = getStat(player);
                const isTopThree = i < 3;
                return (
                  <div key={player.id} className="flex items-center gap-3 px-3 py-3"
                    style={{ borderBottom: "1px solid rgba(255,255,255,0.04)" }}>
                    <div className="w-7 shrink-0 text-center">
                      {i < 3 ? (
                        <span className="font-heading text-sm" style={{ color: ["#FFD700", "#C0C0C0", "#CD7F32"][i] }}>{i + 1}</span>
                      ) : (
                        <span className="font-heading text-sm" style={{ color: "rgba(255,255,255,0.3)" }}>{i + 1}</span>
                      )}
                    </div>
                    <div className="w-9 h-9 rounded-full flex items-center justify-center font-heading text-sm shrink-0"
                      style={{
                        background: isTopThree ? "rgba(191,254,0,0.12)" : "rgba(255,255,255,0.06)",
                        color: isTopThree ? "#BFFE00" : "rgba(255,255,255,0.6)",
                        border: i === 0 ? "1px solid rgba(191,254,0,0.4)" : "none"
                      }}>
                      {player.display_name?.[0] || "P"}
                    </div>
                    <div className="flex-1 min-w-0">
                      {publicPlayerPath(player)?<Link to={publicPlayerPath(player)} className="block text-sm font-semibold truncate hover:underline" style={{ color: i === 0 ? "#fff" : "rgba(255,255,255,0.85)" }}>{player.display_name}</Link>:<p className="text-sm font-semibold truncate" style={{ color: i === 0 ? "#fff" : "rgba(255,255,255,0.85)" }}>{player.display_name}</p>}
                      <p className="text-xs truncate" style={{ color: "rgba(255,255,255,0.4)" }}>
                        {teamMap[player.team_id] || player.position || "Player"}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="font-heading text-xl" style={{ color: i === 0 ? "#BFFE00" : "rgba(255,255,255,0.9)" }}>
                        {stat.value}
                      </span>
                      <span className="text-sm">{stat.icon}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function PenaltiesSection({ players, tournamentId }) {
  const { data: events = [] } = useQuery({
    queryKey: ["penalty-events", tournamentId],
    queryFn: () => skor.entities.MatchEvent.filter({ tournament_id: tournamentId, event_type: "penalty_goal" }),
    enabled: !!tournamentId,
  });

  const penaltyMap = {};
  events.forEach(e => {
    if (!e.player_name) return;
    penaltyMap[e.player_name] = (penaltyMap[e.player_name] || 0) + 1;
  });
  const penaltyList = Object.entries(penaltyMap).sort((a, b) => b[1] - a[1]).map(([name, count]) => ({ name, count }));

  if (penaltyList.length === 0) return (
    <div className="text-center py-16" style={{ color: "rgba(255,255,255,0.3)" }}>
      <p className="font-heading text-2xl mb-2">NO PENALTIES YET</p>
      <p className="text-sm">Penalty goals will appear here.</p>
    </div>
  );

  return (
    <div>
      <div className="flex items-center px-3 pb-2 mb-1" style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
        <span className="w-7 text-[10px] font-bold" style={{ color: "rgba(255,255,255,0.3)" }}>RANK</span>
        <span className="flex-1 text-[10px] font-bold" style={{ color: "rgba(255,255,255,0.3)" }}>PLAYER</span>
        <span className="text-[10px] font-bold" style={{ color: "rgba(255,255,255,0.3)" }}>PENS</span>
      </div>
      {penaltyList.map((p, i) => (
        <div key={p.name} className="flex items-center gap-3 px-3 py-3"
          style={{ borderBottom: "1px solid rgba(255,255,255,0.04)" }}>
          <div className="w-7 shrink-0 text-center">
            <span className="font-heading text-sm" style={{ color: i === 0 ? "#FFD700" : "rgba(255,255,255,0.3)" }}>{i + 1}</span>
          </div>
          <div className="w-9 h-9 rounded-full flex items-center justify-center font-heading text-sm shrink-0"
            style={{ background: i === 0 ? "rgba(191,254,0,0.12)" : "rgba(255,255,255,0.06)", color: i === 0 ? "#BFFE00" : "rgba(255,255,255,0.6)" }}>
            {p.name[0]}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold truncate text-white">{p.name}</p>
          </div>
          <div className="flex items-center gap-1">
            <span className="font-heading text-xl" style={{ color: i === 0 ? "#BFFE00" : "rgba(255,255,255,0.9)" }}>{p.count}</span>
            <span className="text-sm">🎯</span>
          </div>
        </div>
      ))}
    </div>
  );
}

function PollsSection({ polls, myVotes, user, tournamentId, readOnly = false }) {
  const qc = useQueryClient();

  const voteMutation = useMutation({
    mutationFn: ({ poll, selectedIds }) => {
      const existing = myVotes.find(v => v.poll_id === poll.id);
      if (existing) {
        return skor.entities.PollVote.update(existing.id, { selected_ids: JSON.stringify(selectedIds) });
      }
      return skor.entities.PollVote.create({
        poll_id: poll.id,
        tournament_id: tournamentId,
        user_id: user.id,
        user_email: user.email,
        selected_ids: JSON.stringify(selectedIds),
      });
    },
    onSuccess: () => {
      qc.invalidateQueries(["tv-my-votes", tournamentId, user?.id]);
      toast.success("Vote recorded!");
    },
  });

  const { data: allVotes = [] } = useQuery({
    queryKey: ["tv-all-votes", tournamentId],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_public_poll_vote_activity", {
        p_tournament_id: tournamentId,
        p_limit: 10000,
      });
      if (error) throw error;
      return data || [];
    },
    enabled: !!tournamentId,
  });

  if (polls.length === 0) return (
    <div className="text-center py-16" style={{ color: "rgba(255,255,255,0.3)" }}>
      <p className="font-heading text-2xl mb-2">NO POLLS YET</p>
      <p className="text-sm">The organizer hasn't created any polls yet.</p>
    </div>
  );

  return (
    <div className="space-y-5">
      {polls.map(poll => {
        const alternatives = Array.isArray(poll.alternatives)
          ? poll.alternatives
          : (() => { try { return JSON.parse(poll.alternatives || "[]"); } catch { return []; } })();
        const myVote = myVotes.find(v => v.poll_id === poll.id);
        const mySelected = myVote
          ? (Array.isArray(myVote.selected_ids)
              ? myVote.selected_ids
              : (() => { try { return JSON.parse(myVote.selected_ids || "[]"); } catch { return []; } })())
          : [];
        const hasVoted = !!myVote;

        const pollVotes = allVotes.filter(v => v.poll_id === poll.id);
        const voteCountsMap = {};
        pollVotes.forEach(v => {
          const sel = Array.isArray(v.selected_ids)
            ? v.selected_ids
            : (() => { try { return JSON.parse(v.selected_ids || "[]"); } catch { return []; } })();
          sel.forEach(id => { voteCountsMap[id] = (voteCountsMap[id] || 0) + 1; });
        });
        const totalVotes = pollVotes.length || 1;

        return (
          <div key={poll.id} className="rounded-2xl overflow-hidden" style={{ background: "#161B22", border: "1px solid rgba(255,255,255,0.07)" }}>
            <div className="px-4 py-3 border-b" style={{ borderColor: "rgba(255,255,255,0.06)" }}>
              <p className="text-[10px] font-extrabold uppercase tracking-widest mb-1" style={{ color: "#BFFE00" }}>
                {poll.poll_type === "voting" ? "🗳️ PLAYER VOTE" : "📊 POLL"}
              </p>
              <p className="text-sm font-semibold text-white">{poll.question}</p>
              <p className="text-xs mt-0.5" style={{ color: "rgba(255,255,255,0.3)" }}>{pollVotes.length} vote{pollVotes.length !== 1 ? "s" : ""}</p>
            </div>
            <div className="p-3 space-y-2">
              {!poll.voting_open && (
                <p className="text-xs text-center py-1" style={{ color: "rgba(255,255,255,0.35)" }}>Voting closed</p>
              )}
              {alternatives.map(alt => {
                const altId = alt.id || alt.player_id;
                const altLabel = alt.text || alt.player_name;
                const isSelected = mySelected.includes(altId);
                const voteCount = voteCountsMap[altId] || 0;
                const pct = Math.round((voteCount / totalVotes) * 100);
                const showResults = readOnly || hasVoted || !poll.voting_open || poll.show_results;

                return (
                  <button key={altId} disabled={readOnly || !poll.voting_open || !user || (hasVoted && !poll.allow_multiple)}
                    onClick={() => {
                      if (readOnly) return;
                      if (!user) { skor.auth.redirectToLogin(window.location.href); return; }
                      if (!poll.voting_open) return;
                      let newSel = poll.allow_multiple
                        ? (isSelected ? mySelected.filter(x => x !== altId) : [...mySelected, altId])
                        : [altId];
                      voteMutation.mutate({ poll, selectedIds: newSel });
                    }}
                    className="w-full text-left rounded-xl overflow-hidden relative transition-all"
                    style={{
                      background: isSelected ? "rgba(191,254,0,0.12)" : "rgba(255,255,255,0.04)",
                      border: `1px solid ${isSelected ? "rgba(191,254,0,0.3)" : "rgba(255,255,255,0.07)"}`,
                      padding: "10px 12px",
                    }}>
                    {showResults && (
                      <div className="absolute inset-0 rounded-xl overflow-hidden"
                        style={{ background: `linear-gradient(to right, ${isSelected ? "rgba(191,254,0,0.12)" : "rgba(255,255,255,0.05)"} ${pct}%, transparent ${pct}%)` }} />
                    )}
                    <div className="relative flex items-center justify-between">
                      <span className="text-sm font-medium" style={{ color: isSelected ? "#BFFE00" : "rgba(255,255,255,0.8)" }}>{altLabel}</span>
                      {showResults && (
                        <span className="text-xs font-bold ml-2 shrink-0" style={{ color: isSelected ? "#BFFE00" : "rgba(255,255,255,0.4)" }}>{pct}%</span>
                      )}
                    </div>
                  </button>
                );
              })}
              {!readOnly && !user && poll.voting_open && (
                <button onClick={() => skor.auth.redirectToLogin(window.location.href)}
                  className="w-full text-xs py-2 rounded-lg font-semibold mt-1"
                  style={{ background: "rgba(191,254,0,0.08)", color: "#BFFE00" }}>
                  Sign in to vote
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
