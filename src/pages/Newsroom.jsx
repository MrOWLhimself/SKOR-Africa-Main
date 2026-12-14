import React, { createContext, useContext, useMemo, useState } from 'react';
import SocialLinks from '@/components/brand/SocialLinks';
import { SAME_AS } from '@/lib/brand';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowRight, Search } from 'lucide-react';
import { usePageMeta } from '@/hooks/usePageMeta';
import { supabase } from '@/lib/supabase';
import { HOUSE_AUTHOR, PUBLISHER_LOGO, SITE, fetchStories, hrefOf, sectionFromSlug, sectionOf, sectionSlug, imageOf, altOf, authorName, publishedAt, fmtDate, fmtTime, readingTime, isBreaking, showViews, timeAgo } from '@/lib/newsroom';
import { listPublishedReports } from '@/lib/reports';
import ReportCard from '@/components/reports/ReportCard';
import '@/components/newsroom/editorial.css';
import { LiveScoresStrip } from '@/components/newsroom/NewsroomUI';

export const isMagazineStory = p => /feature|interview|magazine|profile|exclusive/i.test(`${p.category || ''} ${p.newsroom_section || ''} ${(p.tags || []).join(' ')}`);
const isAnalysis = p => /analysis|intelligence|data|records/i.test(`${p.category || ''} ${p.newsroom_section || ''}`);
const isWomenWhoPlay = p => (p.tags || []).some(t => /^women who play$/i.test(t)) || /^women who play\b/i.test(p.title || '');
const isExclusive = p => (p.tags || []).some(t => /^exclusive$/i.test(t)) || p.category === 'Exclusive';
const editions = {
 all: {title:"Latest news",intro:"The latest reporting from SKOR Africa.",test:()=>true},
 magazine: { title:'The magazine', intro:'The people, places and ideas shaping African sport.', test:isMagazineStory },
 analysis: { title:'Analysis', intro:'The numbers, decisions and performances behind the results.', test:isAnalysis },
 'women-who-play': {title:'Women Who Play',intro:'Conversations and stories about women competing, leading and building a life in sport.',test:isWomenWhoPlay},
 exclusives: {title:'Exclusives',intro:'Original reporting and conversations from the SKOR Africa newsroom.',test:isExclusive},
};

// Sections appear in the navigation only once they hold stories, so no link leads to an empty page.
const SECTION_NAV = [['Football','Football'],['Match reports','Match Reports'],['Campus sport','Campus Sports'],['Grassroots','Grassroots'],['Basketball','Basketball'],['Athletics','Athletics'],['Transfers','Transfers'],['Features','Features'],['Interviews','Interviews'],["Women's sport","Women's Sport"],['International','International'],['Clubs','Clubs']];
const NEWSMEDIA = {'@type':'NewsMediaOrganization','@id':`${SITE}/#newsroom`,sameAs:SAME_AS,name:'SKOR Africa',url:`${SITE}/newsroom`,logo:{'@type':'ImageObject',url:PUBLISHER_LOGO},
 publishingPrinciples:`${SITE}/editorial-policy`,correctionsPolicy:`${SITE}/editorial-policy#corrections`,ethicsPolicy:`${SITE}/editorial-policy`,
 masthead:`${SITE}/editorial-policy#team`,actionableFeedbackPolicy:`${SITE}/report-error`,parentOrganization:{'@id':`${SITE}/#organization`}};

// Story, match and report totals for the masthead and navigation. Light columns only, cached for ten minutes.
export function useNewsroomIndex() {
 return useQuery({ queryKey:['newsroom-index'], staleTime:600000, queryFn: async () => {
  const [stories, matches] = await Promise.all([
   supabase.from('blog_posts').select('newsroom_section,category,source_type,tags,title').ilike('status','published').not('slug','is',null).limit(3000),
   supabase.from('matches').select('id',{count:'exact',head:true}).in('status',['Completed','completed','Finished','finished']),
  ]);
  const rows = stories.data || [];
  const counts = {}; for (const p of rows) { const s = sectionOf(p); counts[s] = (counts[s] || 0) + 1; }
  return { counts, total: rows.length, matches: matches.count || 0, analysis: rows.filter(isAnalysis).length, magazine: rows.filter(isMagazineStory).length };
 }});
}
function navFor(index) {
 const c = index?.counts || {};
 return [['Latest','/newsroom'],
  ...SECTION_NAV.filter(([,s]) => (c[s] || 0) >= 2).map(([label,s]) => [label,`/newsroom/${sectionSlug(s)}`]),
  ...((index?.analysis || 0) >= 2 ? [['Analysis','/newsroom?edition=analysis']] : []),
  ...((index?.magazine || 0) >= 3 ? [['Magazine','/newsroom?edition=magazine']] : []),
  ['Reports','/reports'],['Archive','/newsroom/archive']];
}
const n = v => Number(v || 0).toLocaleString('en-GB');

export function EditorialMasthead({ active='/newsroom', search='', onSearch }) {
 const { data: index } = useNewsroomIndex();
 return <><LiveScoresStrip /><div className="ed-wrap ed-mast"><div className="ed-dateline"><time>{fmtDate(new Date().toISOString(),{weekday:'long',day:'numeric',month:'long',year:'numeric'})}</time><span>{index?.total ? `${n(index.total)} stories · ${n(index.matches)} matches on the record` : 'Reporting African sport. Beyond the score.'}</span></div><div className="ed-brand"><Link to="/newsroom" aria-label="SKOR Africa newsroom" className="ed-brand-name">SKOR<span> AFRICA</span><small>NEWSROOM</small></Link><p>African sport, reported from the ground up.<br/>Every match report built from the official record.</p></div><nav className="ed-nav" aria-label="Newsroom sections">{navFor(index).map(([label,url])=><Link key={url} to={url} aria-current={active===url?'page':undefined}>{label}</Link>)}</nav><div className="ed-utility"><Link to="/match-centre"><span className="ed-dot"/>Scores & fixtures <ArrowRight size={13}/></Link>{onSearch ? <label className="ed-search"><Search size={15}/><span className="sr-only">Search stories</span><input type="search" value={search} onChange={e=>onSearch(e.target.value)} placeholder="Search the newsroom"/></label>:<Link to="/newsroom">Explore the newsroom <ArrowRight size={13}/></Link>}</div></div></>;
}

export function EditorialFooter(){
 const { data: index } = useNewsroomIndex();
 const year = new Date().getFullYear();
 const cols = [
  ['Sections', navFor(index).filter(([,u]) => u.startsWith('/newsroom') && u !== '/newsroom/archive').slice(0, 9)],
  ['The newsroom', [['About SKOR Africa','/about'],['Editorial standards','/editorial-policy'],['Corrections','/editorial-policy#corrections'],['Newsroom team','/editorial-policy#team'],['Report an error','/report-error'],['Write for SKOR','/write-for-skor'],['Campus reps','/campus-reps']]],
  ['Explore', [['Scores and fixtures','/match-centre'],['Competitions','/competitions'],['Official reports','/reports'],['Story archive','/newsroom/archive'],['Clubs','/clubs'],['Players','/players'],['Rankings','/rankings']]],
  ['SKOR Africa', [['Advertise and partner','/partnerships'],['Contact','/contact'],['Run a competition','/how-it-works'],['Privacy','/privacy'],['Terms','/terms']]],
 ];
 return <div className="ed-wrap"><footer className="ed-footer ed-footer-full">
  <div className="ed-footer-brand"><Link to="/newsroom" className="ed-brand-name">SKOR<span> AFRICA</span><small>NEWSROOM</small></Link><p>Reporting on African sport from campus pitches to national leagues. Match reports are built from the official match record; stories by our reporters carry their name.</p>{index?.total>0&&<p className="ed-footer-stat"><strong>{n(index.total)}</strong> stories published · <strong>{n(index.matches)}</strong> matches on the record</p>}</div>
  {cols.map(([h, links]) => <nav key={h} aria-label={h}><h2>{h}</h2>{links.map(([label,url]) => <Link key={url} to={url}>{label}</Link>)}</nav>)}
  <div className="ed-footer-base"><span>© {year} SKOR Africa. All rights reserved.</span><SocialLinks className="ed-social" linkClassName="ed-social-link" size={17} /><span>Sport has a story. We follow it.</span></div>
 </footer></div>;
}

// Stories whose picture already appeared higher on the page show the typographic cover instead, so the
// front page never repeats the same poster.
const RepeatContext = createContext(null);
function Picture({post,eager=false}){const [failed,setFailed]=useState(false);const repeats=useContext(RepeatContext);const image=imageOf(post);const show=image&&!failed&&!repeats?.has(post.id);return <div className="ed-picture">{show?<img src={image} alt={altOf(post)} loading={eager?'eager':'lazy'} fetchPriority={eager?'high':'auto'} width="800" height="500" onError={()=>setFailed(true)}/>:<div className="ed-no-image" aria-hidden="true"><strong>SKOR AFRICA</strong><em>{isAnalysis(post)?'Analysis':sectionOf(post)}</em><span>{fmtDate(publishedAt(post),{day:'numeric',month:'long',year:'numeric'})}</span></div>}</div>}
export function EditorialCard({post,lead=false,image=true,excerpt=false}){if(!post)return null;const Heading=lead?'h2':'h3';return <article className={`ed-card ${lead?'ed-lead':''}`}><Link to={hrefOf(post)}>{image&&<Picture key={imageOf(post)} post={post} eager={lead}/>}<div className="ed-kicker">{isExclusive(post)&&<span className="ed-tag">Exclusive</span>}{post.report_id&&<span className="ed-tag ed-tag-report">Report</span>}{isAnalysis(post)?'Analysis':sectionOf(post)}</div><Heading>{post.title}</Heading></Link>{excerpt&&(post.subtitle||post.excerpt)&&<p>{post.subtitle||post.excerpt}</p>}<div className="ed-meta"><span>{authorName(post)}</span><time dateTime={publishedAt(post)}>{fmtDate(publishedAt(post),{day:'numeric',month:'short',year:'numeric'})}</time><span>{readingTime(post)} min read</span></div></article>}
function Section({title,href,posts,four=false}){if(!posts.length)return null;return <section className="ed-section"><div className="ed-section-heading"><h2>{title}</h2><Link to={href}>Explore <ArrowRight size={14}/></Link></div><div className={`ed-grid ${four?'ed-grid-four':''}`}>{posts.map(p=><EditorialCard key={p.id} post={p}/>)}</div></section>}
function Magazine({posts}) {
 if (!posts.length) return null;
 const lead=posts[0];
 return <section className="ed-magazine"><div className="ed-section-heading"><div><p className="ed-kicker">Take a closer look</p><h2>The magazine</h2></div><Link to="/newsroom?edition=magazine">All stories <ArrowRight size={14}/></Link></div>
  <div className="ed-magazine-feature"><Link to={hrefOf(lead)} aria-label={lead.title}><Picture post={lead}/></Link><EditorialCard post={lead} image={false} excerpt/></div>
  {posts.length>1&&<div className="ed-magazine-stories">{posts.slice(1,4).map(p=><EditorialCard key={p.id} post={p} image={false} excerpt/>)}</div>}
 </section>;
}
function MostRead({posts}) {
 if (posts.length < 3) return null;
 return <section className="ed-mostread" aria-labelledby="most-read"><h2 id="most-read">Most read</h2><ol>{posts.map((p,i)=><li key={p.id}><span className="ed-rank">{i+1}</span><Link to={hrefOf(p)}><span className="ed-kicker">{sectionOf(p)}</span><h3>{p.title}</h3>{showViews(p)&&<span className="ed-reads">{n(p.view_count)} reads</span>}</Link></li>)}</ol></section>;
}
function OfficialReports({reports}) {
 if (!reports.length) return null;
 return <section className="ed-section ed-reports"><div className="ed-section-heading"><div><p className="ed-kicker">Read in full · Download the PDF</p><h2>Official reports</h2></div><Link to="/reports">All reports <ArrowRight size={14}/></Link></div><div className="ed-reports-grid">{reports.map(r=><ReportCard key={r.id} report={r} compact/>)}</div></section>;
}

export default function Newsroom(){
 const {section:sectionParam,hub,author:authorParam}=useParams();
 const [params,setParams]=useSearchParams();
 const [shown,setShown]=useState(18);
 const search=params.get('q')||'';const editionKey=params.get('edition');const edition=editions[editionKey];const section=sectionFromSlug(sectionParam);
 const {data:competition,isLoading:compLoading}=useQuery({queryKey:['newsroom-hub',hub],enabled:!!hub,queryFn:async()=>{const {data,error}=await supabase.from('competitions').select('id,name,slug,logo_url,description').or(`slug.eq.${hub},id.eq.${hub}`).limit(1).maybeSingle();if(error)throw error;return data||null}});
 const {data:author,isLoading:authorLoading}=useQuery({queryKey:['newsroom-author',authorParam],enabled:!!authorParam,queryFn:async()=>{const {data,error}=await supabase.from('newsroom_authors').select('*').eq('slug',authorParam).maybeSingle();if(error)throw error;return data||(authorParam===HOUSE_AUTHOR.slug?HOUSE_AUTHOR:null)}});
 const filter=authorParam?{authorSlug:authorParam,limit:300}:hub?{competitionId:competition?.id,limit:300}:{limit:300};
 const {data:all=[],isLoading,error,refetch}=useQuery({queryKey:['newsroom-edition-stories',filter],enabled:!hub||!!competition?.id,queryFn:()=>fetchStories(filter),staleTime:60000});
 const posts=useMemo(()=>all.filter(p=>(!sectionParam||sectionOf(p)===section)&&(!edition||edition.test(p))&&(!search||`${p.title} ${p.excerpt} ${(p.tags||[]).join(' ')}`.toLowerCase().includes(search.toLowerCase()))),[all,sectionParam,section,edition,search]);
 const notFound=(sectionParam&&!section)||(editionKey&&!edition)||(hub&&competition===null)||(authorParam&&author===null);
 const loading=(!hub||!!competition?.id)&&isLoading||(hub&&compLoading)||(authorParam&&authorLoading);
 const home=!sectionParam&&!hub&&!authorParam&&!editionKey&&!search;
 const {data:reports=[]}=useQuery({queryKey:['newsroom-reports',hub?competition?.id:'all'],enabled:home||!!competition?.id,staleTime:300000,queryFn:()=>listPublishedReports({competitionId:hub?competition.id:null,limit:4}).catch(()=>[])});
 const title=authorParam?(author?.display_name||'Author'):hub?`${competition?.name||'Competition'} news`:search?`Search: ${search}`:edition?.title||section||'African sport, beyond the score';
 const intro=authorParam?author?.bio:hub?'Reports, results and stories from the competition.':edition?.intro||'News, reporting and conversations from African grassroots and campus sport.';
 const path=authorParam?`/newsroom/author/${authorParam}`:hub?`/newsroom/competition/${hub}`:sectionParam?`/newsroom/${sectionParam}`:'/newsroom';
 const url=`${SITE}${path}${edition?`?edition=${editionKey}`:''}`;
 usePageMeta({title:home?'SKOR Africa Newsroom | African Sports News, Features & Analysis':`${title} | SKOR Africa`,description:intro||'',url,robots:notFound||search?'noindex,follow':undefined,structuredData:notFound?undefined:{'@context':'https://schema.org','@graph':[NEWSMEDIA,authorParam&&author?{'@type':'ProfilePage',url,name:title,mainEntity:{'@type':author.is_house?'Organization':'Person',name:author.display_name,url,image:author.photo_url,description:author.bio}}:{'@type':'CollectionPage',url,name:title,description:intro,publisher:{'@id':`${SITE}/#newsroom`},mainEntity:{'@type':'ItemList',itemListElement:posts.slice(0,20).map((p,i)=>({'@type':'ListItem',position:i+1,url:`${SITE}${hrefOf(p)}`,name:p.title}))}}]}});

 // Front-page layout. Every story appears once; later appearances of an already-used picture get the typographic cover.
 const lead=posts.filter(p=>p.is_featured).sort((a,b)=>(a.featured_rank??999)-(b.featured_rank??999))[0]||posts[0];
 const supporting=posts.filter(p=>p.id!==lead?.id).slice(0,2);
 const used=new Set([lead?.id,...supporting.map(p=>p.id)]);
 const latest=posts.filter(p=>!used.has(p.id)).slice(0,6);
 const take=(list,k)=>{const out=list.filter(p=>!used.has(p.id)).slice(0,k);out.forEach(p=>used.add(p.id));return out};
 const magazines=take(posts.filter(isMagazineStory),4);
 const analysis=take(posts.filter(isAnalysis),3);
 const women=take(posts.filter(isWomenWhoPlay),3);
 const touchline=take(posts.filter(p=>sectionOf(p)==='Match Reports'),4);
 const more=posts.filter(p=>!used.has(p.id));
 const monthAgo=Date.now()-30*864e5;
 const mostRead=posts.filter(p=>new Date(publishedAt(p)).getTime()>monthAgo&&Number(p.view_count)>0).sort((a,b)=>Number(b.view_count)-Number(a.view_count)).slice(0,5);
 const repeats=useMemo(()=>{const seen=new Set(),hide=new Set();for(const p of [lead,...supporting,...magazines,...analysis,...women,...touchline,...more.slice(0,shown)]){if(!p)continue;const img=imageOf(p);if(!img)continue;if(seen.has(img))hide.add(p.id);else seen.add(img)}return hide},[lead,supporting,magazines,analysis,women,touchline,more,shown]);
 const breaking=all.find(p=>isBreaking(p));
 const active=edition?`/newsroom?edition=${editionKey}`:sectionParam?path:'/newsroom';
 return <RepeatContext.Provider value={home?repeats:null}><div className="editorial"><EditorialMasthead active={active} search={search} onSearch={q=>{setShown(18);setParams(prev=>{const nx=new URLSearchParams(prev);q?nx.set('q',q):nx.delete('q');return nx},{replace:true})}}/><main className="ed-wrap ed-main">
  {breaking&&home&&<Link to={hrefOf(breaking)} className="ed-break"><strong>Breaking</strong><span>{breaking.title}</span></Link>}
  {!home&&<><div className="ed-breadcrumb"><Link to="/newsroom">Newsroom</Link> / {title}</div><header className={`ed-collection-title ${authorParam?'ed-author':''}`}>{author?.photo_url&&<img src={author.photo_url} alt={author.display_name} width="150" height="150"/>}<div><p className="ed-kicker">{author?.role_title|| (editionKey==='magazine'?'SKOR Africa magazine':'The newsroom')}</p><h1>{title}</h1>{intro&&<p>{intro}</p>}{authorParam&&posts.length>0&&<a href="#author-stories" className="ed-more">Read latest stories</a>}</div></header></>}
  {home&&<h1 className="sr-only">SKOR Africa newsroom</h1>}
  {loading?<p className="ed-empty" role="status" style={{minHeight:"120vh"}}>Loading the newsroom...</p>:error?<div className="ed-empty" role="alert"><p>We couldn't load the stories.</p><button className="ed-more" onClick={()=>refetch()}>Try again</button></div>:notFound?<div className="ed-empty"><h2>Page not found</h2><Link to="/newsroom">Return to the newsroom</Link></div>:!posts.length?<p className="ed-empty">{search?'No stories match your search.':'Stories will appear here when they are published.'}</p>:home?<>
   <section className="ed-front" aria-label="Leading stories"><EditorialCard post={lead} lead excerpt/><div className="ed-support">{supporting.map(p=><EditorialCard key={p.id} post={p}/>)}</div><aside className="ed-latest"><h2>Latest</h2><ol>{latest.map(p=><li key={p.id}><Link to={hrefOf(p)}><time dateTime={publishedAt(p)}>{Date.now()-new Date(publishedAt(p)).getTime()<864e5?timeAgo(publishedAt(p)):`${fmtDate(publishedAt(p),{day:'numeric',month:'short'})} · ${fmtTime(publishedAt(p))}`}</time><h3>{p.title}</h3></Link></li>)}</ol><Link to="/newsroom/archive" className="ed-latest-more">Full archive <ArrowRight size={13}/></Link></aside></section>
   <OfficialReports reports={reports}/>
   <MostRead posts={mostRead}/>
   <Magazine posts={magazines}/>
   <Section title="Analysis & intelligence" href="/newsroom?edition=analysis" posts={analysis}/>
   <Section title="Women Who Play" href="/newsroom?edition=women-who-play" posts={women}/>
   <Section title="From the touchline" href="/newsroom/match-reports" posts={touchline} four/>
   <Section title="More from the newsroom" href="/newsroom/archive" posts={more.slice(0,shown)} />
   {more.length>shown&&<button className="ed-more" onClick={()=>setShown(k=>k+18)}>Load more stories</button>}
  </>:<>{hub&&<OfficialReports reports={reports}/>}<section id="author-stories" aria-label={authorParam?'Latest stories':title}>{authorParam&&<h2 className="ed-kicker">Latest stories</h2>}<div className="ed-grid">{posts.slice(0,shown).map(p=><EditorialCard key={p.id} post={p} excerpt={!!edition}/>)}</div>{posts.length>shown&&<button className="ed-more" onClick={()=>setShown(k=>k+18)}>Load more stories</button>}</section></>}
 </main><EditorialFooter/></div></RepeatContext.Provider>;
}
