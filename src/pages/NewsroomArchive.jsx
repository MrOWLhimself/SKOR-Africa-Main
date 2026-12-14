import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { usePageMeta } from '@/hooks/usePageMeta';
import { SITE, authorName, fetchStories, fmtTime, hrefOf, publishedAt, sectionOf } from '@/lib/newsroom';
import { EditorialFooter, EditorialMasthead } from './Newsroom';
import '@/components/newsroom/editorial.css';

// The full record of published stories, month by month (Lagos time), newest first.
const monthKey = (v) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos', year: 'numeric', month: '2-digit' }).format(new Date(v)).slice(0, 7);
const dayKey = (v) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos' }).format(new Date(v));
const monthLabel = (k) => new Date(`${k}-15T12:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
const dayLabel = (k) => new Date(`${k}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

export default function NewsroomArchive() {
  const { month } = useParams();
  const { data: all = [], isLoading, error, refetch } = useQuery({ queryKey: ['newsroom-archive'], staleTime: 300000, queryFn: () => fetchStories({ limit: 3000 }) });
  const months = useMemo(() => {
    const m = new Map();
    for (const p of all) { const at = publishedAt(p); if (!at) continue; const k = monthKey(at); m.set(k, (m.get(k) || 0) + 1); }
    return [...m.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1));
  }, [all]);
  const valid = !month || /^\d{4}-\d{2}$/.test(month);
  const current = valid ? (month || months[0]?.[0]) : null;
  const days = useMemo(() => {
    const d = new Map();
    for (const p of all) { const at = publishedAt(p); if (!at || monthKey(at) !== current) continue; const k = dayKey(at); if (!d.has(k)) d.set(k, []); d.get(k).push(p); }
    for (const list of d.values()) list.sort((a, b) => new Date(publishedAt(b)) - new Date(publishedAt(a)));
    return [...d.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1));
  }, [all, current]);
  const count = days.reduce((s, [, l]) => s + l.length, 0);
  const notFound = !valid || (!isLoading && month && !count);
  const title = current ? `Archive: ${monthLabel(current)}` : 'Story archive';
  usePageMeta({
    title: `${title} | SKOR Africa Newsroom`,
    description: current ? `Every story published by the SKOR Africa Newsroom in ${monthLabel(current)}: ${count} match reports, news stories, features and analysis.` : 'Every story published by the SKOR Africa Newsroom, month by month.',
    url: `${SITE}/newsroom/archive${month ? `/${month}` : ''}`, robots: notFound ? 'noindex,follow' : undefined,
  });

  return <div className="editorial"><EditorialMasthead active="/newsroom/archive" /><main className="ed-wrap ed-main">
    <div className="ed-breadcrumb"><Link to="/newsroom">Newsroom</Link> / Archive</div>
    <header className="ed-collection-title"><div><p className="ed-kicker">The record</p><h1>{title}</h1><p>Every story the newsroom has published, by date. {all.length > 0 && `${all.length.toLocaleString('en-GB')} stories across ${months.length} months.`}</p></div></header>
    {isLoading ? <p className="ed-empty" role="status" style={{ minHeight: '80vh' }}>Loading the archive...</p>
      : error ? <div className="ed-empty" role="alert"><p>We couldn't load the archive.</p><button className="ed-more" onClick={() => refetch()}>Try again</button></div>
      : notFound ? <div className="ed-empty"><h2>No stories for that month</h2><Link to="/newsroom/archive">Open the archive</Link></div>
      : <div className="ed-archive">
        <nav className="ed-archive-months" aria-label="Months">{months.map(([k, c]) => <Link key={k} to={`/newsroom/archive/${k}`} aria-current={k === current ? 'page' : undefined}><span>{monthLabel(k)}</span><span>{c}</span></Link>)}</nav>
        <div className="ed-archive-days">{days.map(([d, list]) => <section key={d}><h2>{dayLabel(d)}</h2><ol>{list.map((p) => <li key={p.id}><time dateTime={publishedAt(p)}>{fmtTime(publishedAt(p))}</time><span className="ed-kicker">{sectionOf(p)}</span><Link to={hrefOf(p)}>{p.title}</Link><span className="ed-archive-by">{authorName(p)}</span></li>)}</ol></section>)}</div>
      </div>}
  </main><EditorialFooter /></div>;
}
