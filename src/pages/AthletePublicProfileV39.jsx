import PlayerCompetitionAwards from '@/components/player/PlayerCompetitionAwards';
import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Award, BriefcaseBusiness, CalendarDays, CheckCircle2, Clock3, ExternalLink, IdCard, Target, Trophy, Video } from 'lucide-react';
import { playerIdentity } from '@/lib/playerIdentityV39';
import { usePageMeta } from '@/hooks/usePageMeta';
import PublicFollowButton from '@/components/fans/PublicFollowButton';
import { playerIntelligence } from '@/lib/playerIntelligence';
import MediaGallery from '@/components/media/MediaGallery';
import CommercialSponsorSlot from '@/components/sponsors/CommercialSponsorSlot';
import AthleteGamesHistory from '@/components/player/AthleteGamesHistory';

export default function AthletePublicProfileV39() {
  const { slug } = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [followerCount, setFollowerCount] = useState(0);
  const [intelligence, setIntelligence] = useState(null);

  useEffect(() => {
    setError('');
    setData(null);
    playerIdentity.public({ slug }).then(setData).catch(async () => {
      try { setData(await playerIdentity.public({ id: slug })); }
      catch (err) { setError(err.message); }
    });
  }, [slug]);

  const player = data?.profile;
  const statistics = data?.statistics;
  const totals = statistics?.totals || {};
  const minutesUnavailable = Number(totals.appearances || 0) > 0 && Number(totals.minutes || 0) === 0 && Number(statistics?.verified_appearances || 0) === 0;
  useEffect(() => {
    if (!player?.id) return;
    playerIntelligence.publicProfile(player.id).then(setIntelligence).catch(() => setIntelligence(null));
  }, [player?.id]);
  usePageMeta(player ? {
    title: player.seo_title || `${player.full_name} | Athlete Profile | SKOR Africa`,
    description: player.seo_description || `${player.full_name} on SKOR Africa. Verified career history, sport profile, statistics, media and scouting information.`,
    url: `https://skor.africa/players/${player.public_slug || player.id}`,
    image: player.photo_url,
    type: 'profile',
    structuredData: { '@context': 'https://schema.org', '@type': 'Person', name: player.full_name, image: player.photo_url || undefined, url: `https://skor.africa/players/${player.public_slug || player.id}`, nationality: player.nationality || undefined },
  } : {});

  if (error) return <div className="min-h-screen bg-[#080d0a] p-10 text-white">{error}</div>;
  if (!data) return <div className="min-h-screen bg-[#080d0a] p-10 text-white">Loading athlete...</div>;

  const skorId = data.sport_person?.skor_id || data.sport_person?.public_code;
  const timeline = [
    ...(data.movements || []).map(item => ({ ...item, _kind: 'Movement' })),
    ...(data.careers || []).map(item => ({ ...item, _kind: 'Competition' })),
    ...(data.club_history || []).map(item => ({ ...item, _kind: 'Club' })),
  ];

  return <div className="min-h-screen bg-[#070b08] text-white"><main>
    <div className="mx-auto max-w-7xl px-5 pt-4"><CommercialSponsorSlot placementKey="player_profile_inline" profileId={player.id} /></div>
    <section className="relative overflow-hidden border-b border-white/10">
      <div className="absolute inset-0 bg-gradient-to-br from-[#BFFE00]/10 via-transparent to-transparent" />
      {player.cover_url && <img src={player.cover_url} alt="" className="absolute inset-0 h-full w-full object-cover opacity-15" />}
      <div className="relative mx-auto max-w-7xl px-5 py-14 sm:py-20"><div className="flex flex-col gap-6 md:flex-row md:items-end">
        {player.photo_url ? <img src={player.photo_url} alt={player.full_name} className="h-36 w-36 rounded-3xl border border-white/10 object-cover" /> : <div className="grid h-36 w-36 place-items-center rounded-3xl bg-white/5"><IdCard size={40} /></div>}
        <div className="flex-1"><div className="flex flex-wrap gap-2">{player.verification_status !== 'unverified' && <span className="rounded-full bg-[#BFFE00]/10 px-3 py-1 text-xs font-black text-[#BFFE00]">Verified identity</span>}{skorId && <span className="rounded-full border border-white/10 px-3 py-1 text-xs text-white/45">{skorId}</span>}</div><h1 className="mt-4 text-5xl font-black tracking-[-.04em] sm:text-7xl">{player.full_name}</h1><p className="mt-3 text-lg text-white/50">{[player.primary_position, player.nationality, player.current_team].filter(Boolean).join(' · ')}</p>{player.bio && <p className="mt-5 max-w-3xl leading-7 text-white/55">{player.bio}</p>}<div className="mt-7"><PublicFollowButton targetType="player" targetId={player.id} targetName={player.full_name} initialCount={followerCount} onCountChange={setFollowerCount} /></div></div>
        <div className="grid min-w-56 grid-cols-2 gap-2"><div className="rounded-2xl border border-white/10 bg-white/[.03] p-4"><p className="text-[10px] uppercase text-white/35">Age group</p><div className="mt-1 text-lg font-black">{player.age?`${player.age} years`:'Not listed'}</div></div><div className="rounded-2xl border border-white/10 bg-white/[.03] p-4"><p className="text-[10px] uppercase text-white/35">Preferred foot</p><div className="mt-1 text-lg font-black capitalize">{player.preferred_foot||'Not listed'}</div></div><div className="col-span-2 rounded-2xl border border-[#BFFE00]/20 bg-[#BFFE00]/5 p-4"><p className="text-[10px] uppercase text-white/35">Football status</p><div className="mt-1 text-lg font-black capitalize">{player.availability || 'Building my record'}</div>{player.open_to_trials && <p className="mt-2 text-xs text-[#BFFE00]">Open to trials</p>}</div></div>
      </div></div>
    </section>

    <div className="mx-auto max-w-7xl px-5 py-10">
      <section className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">{[
        ['Appearances', totals.appearances ?? player.career_appearances ?? 0],
        ['Starts', totals.starts || 0],
        ['Minutes', minutesUnavailable ? '—' : (totals.minutes || 0)],
        ['Goals', totals.goals ?? player.career_goals ?? 0],
        ['Assists', totals.assists ?? player.career_assists ?? 0],
        ['Followers', followerCount],
      ].map(([label, value]) => <div key={label} className="rounded-2xl border border-white/10 bg-white/[.03] p-5"><div className="text-3xl font-black">{value}</div><p className="mt-1 text-xs uppercase tracking-[.16em] text-white/35">{label}</p></div>)}</section>

      <MediaGallery className="mt-8" playerId={player.id} title={`${player.full_name} media`} />
      <div className="mt-8"><PlayerCompetitionAwards profileId={player.id} /></div>
      <AthleteGamesHistory sportPersonId={player.sport_person_id || data.sport_person?.id} />

      <section className="mt-8 grid gap-4 lg:grid-cols-[1fr_auto]">
        <div className="rounded-2xl border border-white/10 bg-white/[.03] p-5">
          <div className="flex items-center gap-2 text-sm font-bold"><CheckCircle2 size={17} className="text-[#BFFE00]" /> Match-backed statistics</div>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-white/45">Appearances are counted from official lineups, recorded substitutions, match sheets, approved match events or an organizer confirmation. Tournament registration does not count as an appearance.</p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="min-w-32 rounded-2xl border border-[#BFFE00]/20 bg-[#BFFE00]/5 p-4"><div className="text-2xl font-black text-[#BFFE00]">{statistics?.verified_appearances || 0}</div><p className="text-[10px] uppercase tracking-wider text-white/40">Confirmed</p></div>
          <div className="min-w-32 rounded-2xl border border-amber-400/20 bg-amber-400/5 p-4"><div className="text-2xl font-black text-amber-300">{statistics?.reconstructed_appearances || 0}</div><p className="text-[10px] uppercase tracking-wider text-white/40">Reconstructed</p></div>
        </div>
      </section>

      <section className="mt-8 grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-white/10 bg-white/[.03] p-5"><div className="flex items-center gap-2"><Award size={18} className="text-[#BFFE00]"/><h2 className="font-black">Verified performance rating</h2></div><div className="mt-4 text-5xl font-black">{intelligence?.summary?.performance_rating ?? 'Not rated'}</div><p className="mt-2 text-xs text-white/40">Calculated only from ratings attached to confirmed match appearances.</p></div>
        <div className="rounded-2xl border border-white/10 bg-white/[.03] p-5"><div className="flex items-center gap-2"><CheckCircle2 size={18} className="text-[#BFFE00]"/><h2 className="font-black">Public eligibility checks</h2></div><div className="mt-4 flex flex-wrap gap-2">{intelligence?.eligibility?.length?intelligence.eligibility.map(item=><span key={item.id} className="rounded-full border border-[#BFFE00]/20 bg-[#BFFE00]/5 px-3 py-2 text-xs capitalize text-[#BFFE00]">{item.eligibility_type} · {item.status}</span>):<p className="text-sm text-white/35">No public eligibility check has been verified yet.</p>}</div></div>
      </section>
      {intelligence?.verified_reports?.length>0&&<section className="mt-10"><div className="flex items-center gap-2"><Target className="text-[#BFFE00]"/><h2 className="text-2xl font-black">Verified scouting assessments</h2></div><div className="mt-4 grid gap-4 md:grid-cols-2">{intelligence.verified_reports.map(report=><article key={report.id} className="rounded-2xl border border-white/10 bg-white/[.03] p-5"><div className="flex items-start justify-between gap-4"><div><p className="text-xs uppercase text-[#BFFE00]">Verified report</p><h3 className="mt-1 font-black">{report.title}</h3></div><div className="text-2xl font-black">{report.overall_rating}/10</div></div>{report.strengths&&<p className="mt-4 text-sm text-white/55">{report.strengths}</p>}<p className="mt-3 text-xs capitalize text-white/35">Recommendation: {report.recommendation?.replace('_',' ')||'Not published'}</p></article>)}</div></section>}

      <section className="mt-10">
        <div className="flex items-center gap-2"><Trophy className="text-[#BFFE00]" /><h2 className="text-2xl font-black">Competitions I played in</h2></div><p className="mt-2 text-sm text-white/40">Only competitions with a confirmed match appearance are shown here.</p>
        <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {statistics?.tournament_breakdown?.length ? statistics.tournament_breakdown.map((row) => <article key={row.id} className="rounded-2xl border border-white/10 bg-white/[.03] p-5">
            <div className="flex items-start justify-between gap-4"><div><p className="text-[10px] uppercase tracking-[.18em] text-[#BFFE00]">{row.tournament?.competition?.name || 'Competition'}</p><h3 className="mt-1 text-lg font-black">{row.tournament?.name || 'Season record'}</h3><p className="mt-1 text-xs text-white/40">{row.team?.name || 'Team not linked'}</p></div>{(row.team?.logo_url||row.tournament?.competition?.logo_url) && <img src={row.team?.logo_url||row.tournament?.competition?.logo_url} alt="" className="h-12 w-12 rounded-xl object-contain" />}</div>
            <div className="mt-5 grid grid-cols-4 gap-2 text-center">{[['Apps', row.appearances || 0], ['Goals', row.goals || 0], ['Assists', row.assists || 0], ['MOTM', row.motm_awards || 0]].map(([label, value]) => <div key={label} className="rounded-xl bg-black/30 p-3"><div className="text-xl font-black">{value}</div><p className="text-[9px] uppercase text-white/30">{label}</p></div>)}</div>
          </article>) : <p className="rounded-2xl border border-dashed border-white/10 p-6 text-sm text-white/35">No competition statistics have been connected yet.</p>}
        </div>
      </section>

      <section className="mt-10 grid gap-8 lg:grid-cols-[1.2fr_.8fr]">
        <div><div className="flex items-center gap-2"><CalendarDays className="text-[#BFFE00]" /><h2 className="text-2xl font-black">Recent appearances</h2></div><div className="mt-4 space-y-3">
          {statistics?.recent_matches?.length ? statistics.recent_matches.map((record) => { const match = record.match; const opponent = record.team_id === match?.home_team_id ? match?.away_team_name : match?.home_team_name; const roleLabel = record.is_starter ? 'Started' : record.evidence_source === 'substitution' || record.verification_status === 'organizer_confirmed' ? 'Substitute' : 'Appearance recorded'; return <article key={record.id} className="flex flex-col gap-4 rounded-2xl border border-white/10 bg-white/[.03] p-5 sm:flex-row sm:items-center sm:justify-between"><div><p className="font-black">vs {opponent || 'Opponent'}</p><p className="mt-1 text-xs text-white/35">{[match?.round_name, match?.match_date, match?.venue].filter(Boolean).join(' · ')}</p></div><div className="flex flex-wrap gap-2 text-xs"><span className="rounded-full bg-white/5 px-3 py-1.5">{roleLabel}</span>{record.minutes_played > 0 && <span className="rounded-full bg-white/5 px-3 py-1.5"><Clock3 size={12} className="mr-1 inline" />{record.minutes_played} min</span>}{record.goals > 0 && <span className="rounded-full bg-[#BFFE00]/10 px-3 py-1.5 text-[#BFFE00]">{record.goals} goal{record.goals === 1 ? '' : 's'}</span>}<span className="rounded-full bg-white/5 px-3 py-1.5 capitalize">{record.verification_status.replace('_', ' ')}</span></div></article>; }) : <p className="rounded-2xl border border-dashed border-white/10 p-6 text-sm text-white/35">No match appearance has been verified yet.</p>}
        </div></div>
        <aside><div className="flex items-center gap-2"><Award className="text-[#BFFE00]" /><h2 className="text-2xl font-black">Performance details</h2></div><div className="mt-4 grid grid-cols-2 gap-3">{[
          ['Sub appearances', totals.substitute_appearances || 0], ['MOTM', totals.motm_awards || 0],
          ['Yellow cards', totals.yellow_cards || 0], ['Red cards', totals.red_cards || 0],
          ['Clean sheets', totals.clean_sheets || 0], ['Saves', totals.goalkeeper_saves || 0],
          ['Penalties scored', totals.penalties_scored || 0], ['Penalties missed', totals.penalties_missed || 0],
        ].map(([label, value]) => <div key={label} className="rounded-xl border border-white/10 bg-white/[.03] p-4"><div className="text-2xl font-black">{value}</div><p className="text-[10px] uppercase tracking-wider text-white/35">{label}</p></div>)}</div></aside>
      </section>
      <section className="mt-12 grid gap-8 lg:grid-cols-[1.1fr_.9fr]">
        <div><div className="flex items-center gap-2"><BriefcaseBusiness className="text-[#BFFE00]" /><h2 className="text-2xl font-black">Career timeline</h2></div><div className="mt-4 space-y-3">{timeline.length ? timeline.map((item, index) => <article key={`${item._kind}-${item.id || index}`} className="rounded-2xl border border-white/10 bg-white/[.03] p-5"><p className="text-[10px] uppercase text-[#BFFE00]">{item._kind}</p><h3 className="mt-1 font-black">{item._kind === 'Movement' ? `${item.from_club_name || 'Club'} to ${item.to_club_name || 'Unattached'}` : item.club_name || item.team_name || item.clubs?.name || item.competition_name || 'Career record'}</h3><p className="mt-1 text-xs text-white/35">{item.effective_date || item.season_name || item.season || item.joined_at || ''}</p></article>) : <p className="rounded-2xl border border-dashed border-white/10 p-6 text-sm text-white/35">No career records published yet.</p>}</div></div>
        <aside><div className="flex items-center gap-2"><Target className="text-[#BFFE00]" /><h2 className="text-2xl font-black">Sport profile</h2></div><div className="mt-4 space-y-3">{data.sports?.map((sport, index) => <article key={index} className="rounded-2xl border border-white/10 bg-white/[.03] p-5"><p className="text-xs text-[#BFFE00]">{sport.platform_sports?.name}</p><h3 className="font-black">{sport.primary_role || 'Athlete'}</h3><p className="text-xs text-white/35">{[sport.secondary_role, sport.dominant_side].filter(Boolean).join(' · ')}</p></article>)}</div>{data.representatives?.length > 0 && <div className="mt-8"><h2 className="text-xl font-black">Representation</h2><div className="mt-3 space-y-3">{data.representatives.map((person, index) => <article key={person.id || index} className="rounded-xl border border-white/10 p-4"><b>{person.full_name}</b><p className="text-xs text-white/35">{[person.agency_name, person.country, person.verification_status].filter(Boolean).join(' · ')}</p></article>)}</div></div>}</aside>
      </section>
      {data.portfolio?.length > 0 && <section className="mt-12"><div className="flex items-center gap-2"><Video className="text-[#BFFE00]" /><h2 className="text-2xl font-black">Scouting and media portfolio</h2></div><div className="mt-5 grid gap-4 md:grid-cols-3">{data.portfolio.map(item => <a key={item.id} href={item.url} target="_blank" rel="noreferrer" className="rounded-2xl border border-white/10 bg-white/[.03] p-5"><p className="text-xs uppercase text-[#BFFE00]">{item.item_type}</p><h3 className="mt-2 font-black">{item.title}</h3><span className="mt-3 inline-flex gap-2 text-xs text-white/35">Open <ExternalLink size={13} /></span></a>)}</div></section>}
    </div>
  </main></div>;
}
