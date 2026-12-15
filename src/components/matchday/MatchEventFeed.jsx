import React from "react";
import { collapseRollingSubs } from "@/lib/rollingSubs";
import { useFormatRules } from "@/lib/footballFormats";
import { eventTypeLabel } from "@/lib/goalTypes";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { deleteEvent as deleteMatchEventById } from "@/services/data/eventService";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useMatchEvents } from "@/hooks/useMatchEvents";
import { invalidateMatchEventQueries } from '@/lib/matchEventCache';
import { matchEventHalf, compareMatchEvents } from "@/lib/matchEventPeriods";

const EVENT_ICONS = {
  goal: "⚽", assist: "🅰️", yellow_card: "🟨", red_card: "🟥",
  substitution: "🔄", sub_on: "🔄↑", sub_off: "🔄↓", own_goal: "⚽🔴", penalty_goal: "⚽P",
  foul: "⚠️", corner: "🚩", injury: "🏥", var_review: "📺",
  goalkeeper_save: "🧤", offside: "🚫",
};

const EVENT_COLORS = {
  goal: "#BFFE00", penalty_goal: "#BFFE00", own_goal: "#E53935",
  yellow_card: "#FDD835", red_card: "#E53935", sub_on: "#29B6F6",
  sub_off: "#FF7043", assist: "#AB47BC", goalkeeper_save: "#26C6DA",
  foul: "#FFA726", injury: "#EF5350",
};


export default function MatchEventFeed({ match, tournamentId, isOrganizer }) {
  const qc = useQueryClient();
  const { data: rawEvents = [] } = useMatchEvents(match?.id, { isLive: match?.status === "Live" });
  const { data: formatRules } = useFormatRules(tournamentId || match?.tournament_id);
  // Rolling formats fold swaps into one "Substitutions (n)" row; organisers still see every swap to correct it.
  const rolling = formatRules?.sub_mode === "rolling" && !formatRules?.legacy && !isOrganizer;
  const events = rolling ? collapseRollingSubs(rawEvents) : rawEvents;

  const deleteEvent = useMutation({
    mutationFn: async (ev) => {
      await deleteMatchEventById(ev.id);
    },
    onSuccess: async () => {
      await invalidateMatchEventQueries(qc, match.id);
      qc.invalidateQueries({ queryKey: ["match", match.id] });
      toast.success("Event removed");
    },
    onError: async (e) => {
      await invalidateMatchEventQueries(qc, match.id);
      toast.error(e?.message || "Could not remove the event");
    },
  });

  // Organisers can correct events after full time too (the match locks at full time).
  const canDelete = !!isOrganizer;
  // Imported feeds use "confirmed" while native SKOR moderation uses "approved".
  const publishedStatuses = new Set(["approved", "confirmed", "verified", "published"]);
  const approvedEvents = events.filter(e => !e.status || publishedStatuses.has(String(e.status).toLowerCase()));
  const timedEvents = approvedEvents.filter(e => Number.isFinite(Number(e.minute)) && e.minute !== null && e.minute !== "");
  const untimedEvents = approvedEvents.filter(e => !Number.isFinite(Number(e.minute)) || e.minute === null || e.minute === "");
  const sorted = [...timedEvents].sort(compareMatchEvents(match || {}, -1));

  if (approvedEvents.length === 0) {
    return (
      <div className="text-center py-16">
        <p className="text-3xl mb-2">📋</p>
        <p className="font-heading text-xl text-white">No events yet</p>
        <p className="text-sm mt-1" style={{ color: "rgba(255,255,255,0.35)" }}>
          {match.status === "Live" ? "Events will appear here as they happen." : "Match hasn't started yet."}
        </p>
      </div>
    );
  }

  // Explicit periods preserve stoppage-time events and shortened match formats.
  const firstHalf = sorted.filter(e => matchEventHalf(e, match) === 'first');
  const secondHalf = sorted.filter(e => matchEventHalf(e, match) === 'second');


  const renderEvent = (ev) => {
    const isHome = ev.team_id === match.home_team_id;
    const color = EVENT_COLORS[ev.event_type] || "rgba(255,255,255,0.5)";

    return (
      <div key={ev.id} className={`flex items-center gap-3 py-2.5 ${isHome ? "flex-row" : "flex-row-reverse"}`}>
        {/* Minute */}
        <div className="w-10 shrink-0 text-center">
          <span className="font-heading text-sm" style={{ color: "#BFFE00" }}>{ev.minute != null && ev.minute !== "" ? `${ev.minute}'` : "—"}</span>
        </div>

        {/* Icon bubble */}
        <div className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 text-base"
          style={{ background: `${color}18`, border: `1px solid ${color}30` }}>
          {EVENT_ICONS[ev.event_type] || "•"}
        </div>

        {/* Details */}
        <div className={`flex-1 ${isHome ? "text-left" : "text-right"}`}>
          <p className="text-sm font-semibold text-white">{ev.event_type === 'substitutions_summary' ? `Substitutions (${ev.summary_count})` : <>{ev.event_type === 'substitution' ? 'In: ' : ''}{ev.player_name}</>}</p>
          {ev.related_player_name && (
            <p className="text-xs" style={{ color: "rgba(255,255,255,0.4)" }}>
              {ev.event_type === "assist" ? "for " : ev.event_type === 'substitution' ? 'Out: ' : "↔ "}{ev.related_player_name}
            </p>
          )}
          <p className="text-[10px] uppercase tracking-wider mt-0.5" style={{ color }}>
            {eventTypeLabel(ev)}
          </p>
        </div>

        {canDelete && (
          <button type="button" aria-label={`Delete ${eventTypeLabel(ev)}`} disabled={deleteEvent.isPending}
            onClick={() => { if (window.confirm(`Delete ${eventTypeLabel(ev)}${ev.player_name ? ` by ${ev.player_name}` : ""}${ev.minute != null ? ` (${ev.minute}')` : ""}?`)) deleteEvent.mutate(ev); }}
            className="w-9 h-9 shrink-0 rounded-full flex items-center justify-center opacity-80 hover:opacity-100 transition-opacity disabled:opacity-40"
            style={{ background: "rgba(229,57,53,0.1)" }}>
            <Trash2 className="w-3.5 h-3.5 text-destructive" />
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Centre line divider */}
      <div className="relative flex items-center justify-center">
        <div className="absolute inset-x-0 h-px" style={{ background: "rgba(255,255,255,0.07)" }} />
        <div className="flex items-center gap-4 relative px-4">
          <span className="font-heading text-2xl text-white">{match.home_team_name?.split(" ")[0]}</span>
          <span className="font-heading text-3xl" style={{ color: "#BFFE00" }}>{match.home_score ?? 0}–{match.away_score ?? 0}</span>
          <span className="font-heading text-2xl text-white">{match.away_team_name?.split(" ")[0]}</span>
        </div>
      </div>

      {/* Events */}
      <div className="rounded-2xl overflow-hidden" style={{ background: "#161B22", border: "1px solid rgba(255,255,255,0.06)" }}>
        {secondHalf.length > 0 && (
          <>
            <div className="px-4 py-2 text-xs font-bold uppercase tracking-widest"
              style={{ background: "rgba(255,255,255,0.03)", color: "rgba(255,255,255,0.3)", borderBottom: "1px solid rgba(255,255,255,0.05)" }}>
              2nd Half / Extra Time
            </div>
            <div className="px-3 divide-y" style={{ borderColor: "rgba(255,255,255,0.04)" }}>
              {secondHalf.map(renderEvent)}
            </div>
          </>
        )}
        {untimedEvents.length > 0 && (
          <>
            <div className="px-4 py-2 text-xs font-bold uppercase tracking-widest"
              style={{ background: "rgba(191,254,0,0.04)", color: "rgba(191,254,0,0.7)", borderBottom: "1px solid rgba(255,255,255,0.05)", borderTop: secondHalf.length > 0 ? "1px solid rgba(255,255,255,0.05)" : undefined }}>
              Historical events · time not recorded
            </div>
            <div className="px-3 divide-y" style={{ borderColor: "rgba(255,255,255,0.04)" }}>
              {untimedEvents.map(renderEvent)}
            </div>
          </>
        )}
        {firstHalf.length > 0 && (
          <>
            <div className="px-4 py-2 text-xs font-bold uppercase tracking-widest"
              style={{ background: "rgba(255,255,255,0.03)", color: "rgba(255,255,255,0.3)", borderBottom: "1px solid rgba(255,255,255,0.05)", borderTop: secondHalf.length > 0 ? "1px solid rgba(255,255,255,0.05)" : undefined }}>
              1st Half
            </div>
            <div className="px-3 divide-y" style={{ borderColor: "rgba(255,255,255,0.04)" }}>
              {firstHalf.map(renderEvent)}
            </div>
          </>
        )}
      </div>

      {match.man_of_match_name && (
        <div className="rounded-2xl p-4 flex items-center gap-3"
          style={{ background: "rgba(191,254,0,0.06)", border: "1px solid rgba(191,254,0,0.2)" }}>
          <span className="text-2xl">⭐</span>
          <div>
            <p className="text-xs font-bold uppercase tracking-wider" style={{ color: "#BFFE00" }}>Man of the Match</p>
            <p className="font-heading text-xl text-white">{match.man_of_match_name}</p>
          </div>
        </div>
      )}
    </div>
  );
}
