import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ExternalLink, ImagePlus, Search, Trash2, Upload } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { toast } from 'sonner';

const GAME = 'gatig-2026';
const POTM_TYPES = new Set(['motm', 'player_of_the_match']);

export default function GatigAwardsAdmin() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const [q, setQ] = useState('');
  const [athlete, setAthlete] = useState('');
  const [sport, setSport] = useState('');
  const [event, setEvent] = useState('');
  const [type, setType] = useState('player_of_the_match');
  const [label, setLabel] = useState('Player of the Match');
  const [scope, setScope] = useState('match');
  const [note, setNote] = useState('');
  const [uploadingAwardId, setUploadingAwardId] = useState('');

  const { data: game } = useQuery({
    queryKey: ['gaa-game'],
    queryFn: async () => {
      const { data, error } = await supabase.from('multi_sport_games').select('id').eq('slug', GAME).single();
      if (error) throw error;
      return data;
    },
  });
  const gid = game?.id;

  const { data: athletes = [] } = useQuery({
    queryKey: ['gaa-athletes', gid], enabled: Boolean(gid),
    queryFn: async () => {
      const { data, error } = await supabase.from('game_athletes').select('id,full_name,institution_id,game_institutions(name,short_name)').eq('game_id', gid).order('full_name');
      if (error) throw error;
      return data || [];
    },
  });

  const { data: sports = [] } = useQuery({
    queryKey: ['gaa-sports', gid], enabled: Boolean(gid),
    queryFn: async () => {
      const { data, error } = await supabase.from('game_sports').select('id,name,slug').eq('game_id', gid).order('display_order');
      if (error) throw error;
      return data || [];
    },
  });

  const { data: events = [] } = useQuery({
    queryKey: ['gaa-events', gid, sport], enabled: Boolean(gid),
    queryFn: async () => {
      let request = supabase.from('game_events').select('id,sport_id,title,event_date,home_name,away_name,stage').eq('game_id', gid).order('event_date', { ascending: false }).limit(150);
      if (sport) request = request.eq('sport_id', sport);
      const { data, error } = await request;
      if (error) throw error;
      return data || [];
    },
  });

  const { data: awards = [] } = useQuery({
    queryKey: ['gaa-awards', gid], enabled: Boolean(gid),
    queryFn: async () => {
      const { data, error } = await supabase.from('gatig_individual_awards_public').select('*').eq('game_id', gid).order('awarded_at', { ascending: false }).limit(150);
      if (error) throw error;
      return data || [];
    },
  });

  const filtered = useMemo(() => athletes.filter((a) => !q || `${a.full_name} ${a.game_institutions?.name || ''}`.toLowerCase().includes(q.toLowerCase())).slice(0, 30), [athletes, q]);

  const invalidateAwards = () => {
    qc.invalidateQueries({ queryKey: ['gaa-awards'] });
    qc.invalidateQueries({ queryKey: ['ga-awards'] });
    qc.invalidateQueries({ queryKey: ['gatig-potm-gallery'] });
  };

  const give = useMutation({
    mutationFn: async () => {
      if (!athlete) throw new Error('Select a registered athlete');
      const { data, error } = await supabase.rpc('award_gatig_individual_honour_v1', {
        p_game_id: gid, p_athlete_id: athlete, p_award_type: type, p_event_id: event || null,
        p_sport_id: sport || null, p_award_label: label || null, p_award_scope: scope,
        p_value_numeric: null, p_value_text: null, p_notes: note || null,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () => { toast.success('Individual award recorded'); invalidateAwards(); setNote(''); },
    onError: (e) => toast.error(e.message),
  });

  const revoke = useMutation({
    mutationFn: async (id) => {
      const { error } = await supabase.rpc('revoke_gatig_individual_honour_v1', { p_award_id: id, p_note: 'Revoked from GATIG Awards Control' });
      if (error) throw error;
    },
    onSuccess: () => { toast.success('Award revoked'); invalidateAwards(); },
    onError: (e) => toast.error(e.message),
  });

  async function uploadPotmPhoto(award, file) {
    if (!file) return;
    if (!file.type?.startsWith('image/')) return toast.error('Choose an image file');
    if (file.size > 12 * 1024 * 1024) return toast.error('Image must be 12 MB or smaller');
    setUploadingAwardId(award.id);
    try {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError || !authData?.user?.id) throw authError || new Error('Authentication required');
      const uid = authData.user.id;
      const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || 'jpg';
      const path = `${uid}/gatig/potm/${award.id}/${Date.now()}.${ext}`;
      const { error: uploadError } = await supabase.storage.from('uploads').upload(path, file, { contentType: file.type, upsert: false, cacheControl: '3600' });
      if (uploadError) throw uploadError;
      const { data: publicData } = supabase.storage.from('uploads').getPublicUrl(path);
      const publicUrl = publicData?.publicUrl;
      if (!publicUrl) throw new Error('Could not create public photo URL');
      const caption = `Official GATIG 2026 Player of the Match photo • ${award.athlete_name || 'Athlete'}${award.institution_short_name || award.institution_name ? ` • ${award.institution_short_name || award.institution_name}` : ''}`;
      const { error: saveError } = await supabase.rpc('update_gatig_individual_award_photo_v1', {
        p_award_id: award.id, p_photo_url: publicUrl, p_storage_path: path, p_caption: caption,
      });
      if (saveError) throw saveError;
      toast.success('POTM photo uploaded');
      invalidateAwards();
    } catch (error) {
      toast.error(error?.message || 'Photo upload failed');
    } finally {
      setUploadingAwardId('');
    }
  }

  return (
    <div className="min-h-screen bg-[#07110D] text-white">
      <header className="border-b border-white/10 bg-[#0B2018]">
        <div className="mx-auto max-w-6xl px-4 py-7 sm:px-6">
          <button onClick={() => nav('/gatig-command')} className="inline-flex items-center gap-2 text-sm text-white/45"><ArrowLeft size={15}/> GATIG Command</button>
          <div className="mt-5 flex flex-wrap items-end justify-between gap-4">
            <div><h1 className="text-3xl font-black sm:text-5xl">Individual Awards Control</h1><p className="mt-2 text-white/45">Every new honour must use a registered Games athlete. Institution attribution is derived automatically.</p></div>
            <Link to="/gatig/player-of-the-match" className="inline-flex items-center gap-2 rounded-xl border border-[#F6B73C]/30 bg-[#F6B73C]/10 px-4 py-3 text-sm font-black text-[#F6B73C]">Open POTM Gallery <ExternalLink size={15}/></Link>
          </div>
        </div>
      </header>

      <main className="mx-auto grid max-w-6xl gap-6 px-4 py-8 sm:px-6 lg:grid-cols-[.9fr_1.1fr]">
        <section className="space-y-4 rounded-3xl border border-white/10 bg-white/[.025] p-5">
          <h2 className="text-xl font-black">Award athlete</h2>
          <label className="relative block"><Search size={15} className="absolute left-3 top-3.5 text-white/25"/><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find registered athlete" className="w-full rounded-xl border border-white/10 bg-black/20 py-3 pl-9 pr-3"/></label>
          <select value={athlete} onChange={(e) => setAthlete(e.target.value)} className="w-full rounded-xl border border-white/10 bg-[#0c1712] p-3"><option value="">Select athlete</option>{filtered.map((a) => <option key={a.id} value={a.id}>{a.full_name} • {a.game_institutions?.short_name || a.game_institutions?.name}</option>)}</select>
          <select value={sport} onChange={(e) => { setSport(e.target.value); setEvent(''); }} className="w-full rounded-xl border border-white/10 bg-[#0c1712] p-3"><option value="">Sport from athlete registration/event</option>{sports.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
          <select value={event} onChange={(e) => setEvent(e.target.value)} className="w-full rounded-xl border border-white/10 bg-[#0c1712] p-3"><option value="">No specific event</option>{events.map((ev) => <option key={ev.id} value={ev.id}>{ev.event_date} • {ev.home_name && ev.away_name ? `${ev.home_name} vs ${ev.away_name}` : ev.title}</option>)}</select>
          <div className="grid gap-3 sm:grid-cols-2"><input value={type} onChange={(e) => setType(e.target.value)} placeholder="award_code" className="rounded-xl border border-white/10 bg-black/20 p-3"/><input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Award label" className="rounded-xl border border-white/10 bg-black/20 p-3"/></div>
          <select value={scope} onChange={(e) => setScope(e.target.value)} className="w-full rounded-xl border border-white/10 bg-[#0c1712] p-3">{['match', 'event', 'round', 'sport', 'tournament', 'games'].map((x) => <option key={x}>{x}</option>)}</select>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Official note (optional)" className="min-h-24 w-full rounded-xl border border-white/10 bg-black/20 p-3"/>
          <button disabled={give.isPending || !athlete} onClick={() => give.mutate()} className="w-full rounded-xl bg-[#BFFE00] py-3 font-black text-[#07110D] disabled:opacity-40">{give.isPending ? 'Saving…' : 'Record Verified Award'}</button>
        </section>

        <section className="overflow-hidden rounded-3xl border border-white/10 bg-white/[.025]">
          <div className="border-b border-white/8 p-5"><h2 className="text-xl font-black">Recent verified honours</h2><p className="mt-1 text-xs text-white/35">For Player of the Match, upload the actual post-match photograph here.</p></div>
          <div className="divide-y divide-white/8">
            {awards.map((a) => {
              const isPotm = POTM_TYPES.has(a.award_type);
              return <div key={a.id} className="p-4">
                <div className="flex items-start gap-3">
                  <div className="h-20 w-16 shrink-0 overflow-hidden rounded-xl bg-white/5">
                    {a.display_photo_url ? <img src={a.display_photo_url} alt="" className="h-full w-full object-cover"/> : <div className="flex h-full items-center justify-center text-white/20"><ImagePlus size={22}/></div>}
                  </div>
                  <div className="min-w-0 flex-1"><p className="text-[9px] font-black uppercase tracking-widest text-[#F6B73C]">{a.sport_name || 'GATIG'} • {a.award_scope}</p><p className="mt-1 font-black">{a.award_label} • {a.athlete_name}</p><p className="text-xs text-white/35">{a.institution_name || 'Institution unresolved'}{a.event_title ? ` • ${a.event_title}` : ''}</p></div>
                  <button onClick={() => revoke.mutate(a.id)} className="rounded-lg border border-red-500/20 p-2 text-red-300 hover:bg-red-500/10" title="Revoke award"><Trash2 size={15}/></button>
                </div>
                {isPotm && <div className="mt-3 flex flex-wrap items-center gap-2 pl-0 sm:pl-20">
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-xs font-black hover:bg-white/5">
                    <Upload size={14}/>{uploadingAwardId === a.id ? 'Uploading…' : a.award_photo_url ? 'Replace POTM Photo' : 'Upload POTM Photo'}
                    <input type="file" accept="image/*" className="hidden" disabled={Boolean(uploadingAwardId)} onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; uploadPotmPhoto(a, file); }}/>
                  </label>
                  {a.award_photo_url && <a href={a.award_photo_url} target="_blank" rel="noreferrer" className="text-xs font-black text-[#BFFE00]">View uploaded photo</a>}
                </div>}
              </div>;
            })}
          </div>
        </section>
      </main>
    </div>
  );
}
