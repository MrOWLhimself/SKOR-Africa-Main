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
  return <div className="space-y-5"><p className="text-sm text-muted-foreground">Sharing is queued on first publication. Saving changes to an already published article does not repost it. A publisher connects accounts in Social publishing.</p>{['facebook','instagram'].map(platform => {
    const o = value[platform] || {};
    const update = (key, v) => onChange({ ...value, [platform]: { ...o, [key]: v } });
    const fallback = `${post.title || 'Article headline'}${post.excerpt ? `\n\n${post.excerpt}` : ''}${platform === 'instagram' ? '\n\nRead the full story through the link in our bio.' : ''}`;
    const coverImage = post.cover_image || post.cover_image_url;
    const card = INSTAGRAM_CARDS.some(c => c.id === o.card) ? o.card : 'window';
    const image = o.image_url || (platform === 'instagram' ? instagramCardImage(card, post) || coverImage : coverImage);
    return <section key={platform} className="rounded-xl border p-4 space-y-3"><h3 className="font-bold capitalize">{platform}</h3><label className="block text-sm">Sharing preference<select className="block w-full mt-1 rounded border bg-background p-2" value={o.mode || 'default'} onChange={e => update('mode', e.target.value)}><option value="default">Use account default</option><option value="on">Share when published</option><option value="off">Do not share</option></select></label><label className="block text-sm">Caption<textarea className="block w-full mt-1 rounded border bg-background p-2 min-h-28" maxLength={2200} placeholder={fallback} value={o.caption || ''} onChange={e => update('caption',e.target.value)} /></label>{platform === 'instagram' && <label className="block text-sm">Instagram image URL (optional)<input type="url" className="block w-full mt-1 rounded border bg-background p-2" placeholder="Use the featured image" value={o.image_url || ''} onChange={e => update('image_url',e.target.value)} /><span className="text-xs text-muted-foreground">Public JPEG, up to 8 MB, aspect ratio between 4:5 and 1.91:1. Caption links do not provide an article link preview.</span></label>}{platform === 'instagram' && <fieldset className="space-y-2"><legend className="text-sm">Card design</legend><div className="grid grid-cols-5 gap-2">{INSTAGRAM_CARDS.map(c => <button key={c.id} type="button" aria-pressed={card === c.id} onClick={() => update('card', c.id)} className={`rounded-lg border-2 p-1 text-xs font-semibold ${card === c.id ? 'border-[#BFFE00] bg-[#BFFE00]/10' : 'border-transparent bg-muted/40'}`}>{c.sample ? <img src={c.sample} alt="" loading="lazy" width="240" height="300" className="w-full aspect-[4/5] object-cover rounded" /> : <span className="flex w-full aspect-[4/5] items-center justify-center rounded bg-muted text-[10px] text-muted-foreground">Photo only</span>}<span className="block mt-1">{c.label}</span></button>)}</div><span className="text-xs text-muted-foreground">{o.image_url ? 'The Instagram image URL above is used instead of the card.' : card === 'cover' ? 'Posts the featured image without a card.' : 'Sample shown until the story is published; then the preview shows this story\'s card.'}</span></fieldset>}<div className="rounded border p-3 space-y-3">{image && <img src={image} alt={post.cover_image_alt || 'Social post preview'} className="max-h-64 w-full object-contain" />}<p className="whitespace-pre-wrap">{o.caption || fallback}</p>{platform === 'facebook' && <p className="text-sm text-muted-foreground">skor.africa/blog/{post.slug || 'article-url'}</p>}</div></section>;
  })}</div>;
}
