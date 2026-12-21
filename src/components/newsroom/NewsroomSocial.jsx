import React, { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/button';
import { useNewsroomDesk } from './NewsroomDeskGate';
import { toast } from 'sonner';
export async function socialAction(action, body = {}) {
  const { data, error } = await supabase.functions.invoke('newsroom-social', { body: { action, ...body } });
  if (error || data?.error) throw new Error(data?.error || error?.message || 'Social publishing is unavailable');
  return data;
}
export default function NewsroomSocial() {
  const { role } = useNewsroomDesk();
  const [busy, setBusy] = useState(false);
  const [pages, setPages] = useState([]);
  const [session] = useState(() => new URLSearchParams(location.search).get('social_session'));
  const query = useQuery({ queryKey: ['newsroom-social'], queryFn: () => socialAction('status'), refetchInterval: 15000, retry: false });
  useEffect(() => {
    if (session) {
      window.history.replaceState({}, '', '/admin/newsroom?section=social');
      socialAction('pages', { session }).then(d => setPages(d.pages)).catch(e => toast.error(e.message));
    }
  }, [session]);
  async function run(action, args = {}) {
    setBusy(true);
    try { const d = await socialAction(action, args); if (d.url) { window.location.assign(d.url); return; } if (action === 'select') setPages([]); await query.refetch(); toast.success('Social publishing updated'); }
    catch (e) { toast.error(e.message); } finally { setBusy(false); }
  }
  return <section className="space-y-6">
    <div><h1 className="text-2xl font-bold">Social publishing</h1><p className="text-muted-foreground mt-2">Share new stories to Facebook and Instagram. Existing articles are not posted when you enable automatic sharing.</p></div>
    {query.isLoading && <p>Loading connections...</p>}
    {query.error && <p role="alert">{query.error.message}</p>}
    {query.data && !query.data.configured && <div className="rounded-xl border border-amber-500 p-4">Account setup is pending. Configure the Meta app, token encryption key and worker secret on the server, then connect your accounts.</div>}
    {role === 'publisher' && <Button disabled={busy || !query.data?.configured} onClick={() => run('connect')}>Connect Facebook and Instagram</Button>}
    {pages.length > 0 && <div className="rounded-xl border p-4 space-y-3"><h2 className="font-bold">Choose the SKOR Africa Page</h2>{pages.map(p => <div key={p.id} className="flex items-center justify-between gap-3"><span>{p.name}{p.instagram ? ` / @${p.instagram}` : ' / No linked professional Instagram account'}</span><Button disabled={busy} onClick={() => run('select', { session, page_id: p.id })}>Connect this Page</Button></div>)}</div>}
    <div className="grid gap-4 md:grid-cols-2">{['facebook','instagram'].map(platform => {
      const c = query.data?.connections?.find(c => c.platform === platform);
      return <div key={platform} className="rounded-xl border p-5 space-y-4"><h2 className="font-bold capitalize">{platform}</h2><p>{c ? c.account_name : 'Not connected'}</p>{c && <>
        <label className="flex gap-3"><input type="checkbox" checked={c.enabled} disabled={busy || role !== 'publisher'} onChange={e => run('settings', { ...c, enabled: e.target.checked })} />Allow publishing to this account</label>
        <label className="flex gap-3"><input type="checkbox" checked={c.auto_share} disabled={busy || role !== 'publisher'} onChange={e => run('settings', { ...c, auto_share: e.target.checked })} />Automatically share new published stories</label>
        {role === 'publisher' && <Button variant="outline" disabled={busy} onClick={() => run('disconnect', { platform })}>Disconnect</Button>}
      </>}</div>;
    })}</div>
    <div className="space-y-3"><h2 className="text-lg font-bold">Recent deliveries</h2>{query.data?.jobs?.length === 0 && <p className="text-muted-foreground">No social posts yet. Delivery records appear when a new story is published to an enabled account.</p>}{query.data?.jobs?.map(j => <article key={j.id} className="rounded-xl border p-4 space-y-2"><div className="flex justify-between gap-3"><span className="capitalize font-semibold">{j.platform} · {j.status}</span>{j.status === 'failed' && <Button disabled={busy} variant="outline" onClick={() => run('retry', { id: j.id })}>Retry</Button>}</div><p className="line-clamp-2">{j.caption}</p>{j.error && <p className="text-sm text-amber-500">{j.error}</p>}{j.remote_url && <a className="text-primary underline" href={j.remote_url} target="_blank" rel="noreferrer">View published post</a>}</article>)}</div>
  </section>;
}
const INSTAGRAM_CARDS = [
  { id: 'window', label: 'Window', sample: '/news-card-samples/window.webp' },
  { id: 'fade', label: 'Fade', sample: '/news-card-samples/fade.webp' },
  { id: 'story', label: 'Story', sample: '/news-card-samples/story.webp' },
  { id: 'lime', label: 'Lime', sample: '/news-card-samples/lime.webp' },
  { id: 'cover', label: 'Cover photo' },
];

function instagramCardImage(card, post) {
  if (card === 'cover') return null;
  const live = String(post.status || '').toLowerCase() === 'published' && post.slug;
  return live ? `/news-card.php?slug=${encodeURIComponent(post.slug)}&t=${card}` : `/news-card-samples/${card}.webp`;
}

export function StorySocialOptions({ value = {}, onChange, post }) {
  const { role } = useNewsroomDesk();
  const [share, setShare] = useState(null);
  const live = String(post.status || '').toLowerCase() === 'published' && post.id && post.slug;
  return <div className="space-y-5"><p className="text-sm text-muted-foreground">Automatic sharing only happens on first publication, and only where it is set to share. Use the buttons below to post a live story by hand whenever you choose. A publisher connects accounts in Social publishing.</p>
    {live && role === 'publisher' && <div className="rounded-xl border border-[#BFFE00]/40 bg-[#BFFE00]/5 p-4 flex flex-wrap items-center justify-between gap-3"><div><strong className="block">Share this story now</strong><span className="text-sm text-muted-foreground">Pick a card and caption, then confirm. Nothing posts until you confirm.</span></div><div className="flex gap-2"><Button onClick={() => setShare('instagram')}>Share to Instagram</Button><Button variant="outline" onClick={() => setShare('facebook')}>Share to Facebook</Button></div></div>}
    <ShareToSocialDialog post={post} platform={share || 'instagram'} open={!!share} onClose={() => setShare(null)} defaults={value[share] || {}} />{['facebook','instagram'].map(platform => {
    const o = value[platform] || {};
    const update = (key, v) => onChange({ ...value, [platform]: { ...o, [key]: v } });
    const fallback = `${post.title || 'Article headline'}${post.excerpt ? `\n\n${post.excerpt}` : ''}${platform === 'instagram' ? '\n\nRead the full story through the link in our bio.' : ''}`;
    const coverImage = post.cover_image || post.cover_image_url;
    const card = INSTAGRAM_CARDS.some(c => c.id === o.card) ? o.card : 'window';
    const image = o.image_url || (platform === 'instagram' ? instagramCardImage(card, post) || coverImage : coverImage);
    return <section key={platform} className="rounded-xl border p-4 space-y-3"><h3 className="font-bold capitalize">{platform}</h3><label className="block text-sm">Sharing preference<select className="block w-full mt-1 rounded border bg-background p-2" value={o.mode || 'default'} onChange={e => update('mode', e.target.value)}><option value="default">Use account default</option><option value="on">Share when published</option><option value="off">Do not share</option></select></label><label className="block text-sm">Caption<textarea className="block w-full mt-1 rounded border bg-background p-2 min-h-28" maxLength={2200} placeholder={fallback} value={o.caption || ''} onChange={e => update('caption',e.target.value)} /></label>{platform === 'instagram' && <label className="block text-sm">Instagram image URL (optional)<input type="url" className="block w-full mt-1 rounded border bg-background p-2" placeholder="Use the featured image" value={o.image_url || ''} onChange={e => update('image_url',e.target.value)} /><span className="text-xs text-muted-foreground">Public JPEG, up to 8 MB, aspect ratio between 4:5 and 1.91:1. Caption links do not provide an article link preview.</span></label>}{platform === 'instagram' && <fieldset className="space-y-2"><legend className="text-sm">Card design</legend><div className="grid grid-cols-5 gap-2">{INSTAGRAM_CARDS.map(c => <button key={c.id} type="button" aria-pressed={card === c.id} onClick={() => update('card', c.id)} className={`rounded-lg border-2 p-1 text-xs font-semibold ${card === c.id ? 'border-[#BFFE00] bg-[#BFFE00]/10' : 'border-transparent bg-muted/40'}`}>{c.sample ? <img src={c.sample} alt="" loading="lazy" width="240" height="300" className="w-full aspect-[4/5] object-cover rounded" /> : <span className="flex w-full aspect-[4/5] items-center justify-center rounded bg-muted text-[10px] text-muted-foreground">Photo only</span>}<span className="block mt-1">{c.label}</span></button>)}</div><span className="text-xs text-muted-foreground">{o.image_url ? 'The Instagram image URL above is used instead of the card.' : card === 'cover' ? 'Posts the featured image without a card.' : 'Sample shown until the story is published; then the preview shows this story\'s card.'}</span></fieldset>}<div className="rounded border p-3 space-y-3">{image && <img src={image} alt={post.cover_image_alt || 'Social post preview'} className="max-h-64 w-full object-contain" />}<p className="whitespace-pre-wrap">{o.caption || fallback}</p>{platform === 'facebook' && <p className="text-sm text-muted-foreground">skor.africa/blog/{post.slug || 'article-url'}</p>}</div></section>;
  })}</div>;
}

// Manual "Share to Instagram / Facebook" for a story that is already live. Nothing is posted until the
// publisher presses the final button; the scheduled worker then delivers it within about a minute.
const PLATFORM_NAME = { instagram: 'Instagram', facebook: 'Facebook' };
export function ShareToSocialDialog({ post, platform = 'instagram', open, onClose, defaults = {} }) {
  const [card, setCard] = useState('window');
  const [caption, setCaption] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const status = useQuery({ queryKey: ['newsroom-social-post', post?.id], enabled: open && !!post?.id, queryFn: () => socialAction('post_status', { post_id: post.id }), refetchInterval: (q) => (q.state.data?.jobs || []).some(j => ['queued','waiting','processing'].includes(j.status)) ? 5000 : false, retry: false });
  useEffect(() => { if (open) { setConfirm(false); setCaption(defaults.caption || ''); setCard(INSTAGRAM_CARDS.some(c => c.id === defaults.card) ? defaults.card : 'window'); } }, [open, post?.id, platform]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!open || !post) return null;
  const name = PLATFORM_NAME[platform];
  const job = status.data?.jobs?.find(j => j.platform === platform);
  const conn = status.data?.connections?.find(c => c.platform === platform);
  const live = String(post.status || '').toLowerCase() === 'published' && post.slug;
  const inFlight = job && ['queued','waiting','processing'].includes(job.status);
  const done = job && ['published','uncertain'].includes(job.status);
  const fallback = `${post.title || ''}${post.excerpt ? `\n\n${post.excerpt}` : ''}${platform === 'instagram' ? '\n\nRead the full story through the link in our bio.' : ''}`;
  const cover = post.cover_image_url || post.cover_image;
  const image = platform === 'instagram' ? (card === 'cover' ? cover : `/news-card.php?slug=${encodeURIComponent(post.slug || '')}&t=${card}`) : cover;
  const blocked = !live ? 'Publish the story on SKOR first.' : !conn ? `${name} is not connected. A publisher connects it in Social publishing.` : !conn.enabled ? `Publishing to ${name} is switched off in Social publishing.` : null;
  async function send() {
    if (!confirm) { setConfirm(true); return; }
    setBusy(true);
    try { await socialAction('share_now', { post_id: post.id, platform, card, caption: caption.trim() }); toast.success(`Sending to ${name}. It usually appears within a minute.`); await status.refetch(); setConfirm(false); }
    catch (e) { toast.error(e.message); } finally { setBusy(false); }
  }
  return <div className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-black/70 p-0 sm:p-4" role="dialog" aria-modal="true" aria-label={`Share to ${name}`} onClick={e => { if (e.target === e.currentTarget && !busy) onClose(); }}>
    <div className="w-full sm:max-w-2xl max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl border bg-background p-5 space-y-4">
      <div className="flex items-start justify-between gap-3"><div><h2 className="text-lg font-bold">Share to {name}</h2><p className="text-sm text-muted-foreground line-clamp-2">{post.title}</p></div><Button variant="ghost" size="sm" onClick={onClose} disabled={busy}>Close</Button></div>
      {job && <div className={`rounded-xl border p-3 text-sm ${job.status === 'published' ? 'border-emerald-500/50' : job.status === 'failed' ? 'border-amber-500/60' : ''}`}>
        <strong className="capitalize">{job.status === 'published' ? `Posted to ${name}` : job.status === 'uncertain' ? 'Outcome unknown' : inFlight ? `Sending to ${name}…` : job.status === 'failed' ? 'Last attempt failed' : 'Not posted'}</strong>
        {job.error && <p className="text-amber-500 mt-1">{job.error}</p>}
        {job.remote_url && <a className="block mt-1 text-primary underline" href={job.remote_url} target="_blank" rel="noreferrer">View the post</a>}
      </div>}
      {status.isLoading && <p className="text-sm text-muted-foreground">Checking {name}…</p>}
      {status.error && <p role="alert" className="text-sm text-destructive">{status.error.message}</p>}
      {!done && !inFlight && <>
        {platform === 'instagram' && <fieldset className="space-y-2"><legend className="text-sm font-semibold">Card design</legend><div className="grid grid-cols-5 gap-2">{INSTAGRAM_CARDS.map(c => <button key={c.id} type="button" aria-pressed={card === c.id} onClick={() => setCard(c.id)} className={`rounded-lg border-2 p-1 text-xs font-semibold ${card === c.id ? 'border-[#BFFE00] bg-[#BFFE00]/10' : 'border-transparent bg-muted/40'}`}>{c.sample ? <img src={c.sample} alt="" loading="lazy" width="240" height="300" className="w-full aspect-[4/5] object-cover rounded" /> : <span className="flex w-full aspect-[4/5] items-center justify-center rounded bg-muted text-[10px] text-muted-foreground">Photo only</span>}<span className="block mt-1">{c.label}</span></button>)}</div></fieldset>}
        <div className="grid gap-4 sm:grid-cols-[200px_1fr]">
          {image ? <img key={image} src={image} alt="Post preview" onError={e => { const sample = INSTAGRAM_CARDS.find(c => c.id === card)?.sample; if (sample && !e.currentTarget.src.endsWith(sample)) e.currentTarget.src = sample; }} className="w-full max-w-[200px] aspect-[4/5] object-cover rounded-lg border bg-muted" /> : <div className="w-full max-w-[200px] aspect-[4/5] rounded-lg border bg-muted flex items-center justify-center text-xs text-muted-foreground p-3 text-center">No featured image</div>}
          <label className="block text-sm">Caption<textarea className="block w-full mt-1 rounded border bg-background p-2 min-h-40" maxLength={2200} placeholder={fallback} value={caption} onChange={e => setCaption(e.target.value)} /><span className="text-xs text-muted-foreground">Leave empty to use the headline and summary.</span></label>
        </div>
        {blocked && <p className="text-sm text-amber-500">{blocked}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          {confirm && <Button variant="outline" disabled={busy} onClick={() => setConfirm(false)}>Back</Button>}
          <Button disabled={busy || !!blocked || status.isLoading || (platform === 'instagram' && !image)} onClick={send} className={confirm ? 'bg-[#BFFE00] text-black hover:bg-[#BFFE00]/90' : ''}>{busy ? 'Sending…' : confirm ? `Yes, post it on ${name} now` : job?.status === 'failed' || job?.status === 'cancelled' ? `Try ${name} again` : `Share to ${name}`}</Button>
        </div>
        {confirm && <p className="text-xs text-muted-foreground text-right">This posts publicly on the SKOR {name} account.</p>}
      </>}
    </div>
  </div>;
}
