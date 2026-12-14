import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowRight, Search } from 'lucide-react';
import { usePageMeta } from '@/hooks/usePageMeta';
import { supabase } from '@/lib/supabase';
import { HOUSE_AUTHOR, PUBLISHER_LOGO, SITE, fetchStories, hrefOf, sectionFromSlug, sectionOf, imageOf, altOf, authorName, publishedAt, fmtDate, readingTime, isBreaking } from '@/lib/newsroom';
import '@/components/newsroom/editorial.css';
import { LiveScoresStrip } from '@/components/newsroom/NewsroomUI';

export const isMagazineStory = p => /feature|interview|magazine|profile|exclusive/i.test(`${p.category || ''} ${p.newsroom_section || ''} ${(p.tags || []).join(' ')}`);
const isAnalysis = p => /analysis|intelligence|data|records/i.test(`${p.category || ''} ${p.newsroom_section || ''}`);
const isWomenWhoPlay = p => (p.tags || []).some(t => /^women who play$/i.test(t)) || /^women who play\b/i.test(p.title || '');
const editions = {
 all: {title:"Latest news",intro:"The latest reporting from SKOR Africa.",test:()=>true},
 magazine: { title:'The magazine', intro:'The people, places and ideas shaping African sport.', test:isMagazineStory },
 analysis: { title:'Analysis', intro:'The numbers, decisions and performances behind the results.', test:isAnalysis },
 'women-who-play': {title:'Women Who Play',intro:'Conversations and stories about women competing, leading and building a life in sport.',test:isWomenWhoPlay},
 exclusives: {title:'Exclusives',intro:'Original reporting and conversations from the SKOR Africa newsroom.',test:p => (p.tags || []).some(t=>/^exclusive$/i.test(t)) || p.category === 'Exclusive'},
};
const nav=[['Latest','/newsroom'],['Football','/newsroom/football'],['Campus sport','/newsroom/campus-sports'],['Grassroots','/newsroom/grassroots'],["Women's sport",'/newsroom/women-s-sport'],['Analysis','/newsroom?edition=analysis'],['Features','/newsroom/features'],['Interviews','/newsroom/interviews'],['Exclusives','/newsroom?edition=exclusives'],['Magazine','/newsroom?edition=magazine']];
export function EditorialMasthead({ active='/newsroom', search='', onSearch }) {
 return <><LiveScoresStrip /><div className="ed-wrap ed-mast"><div className="ed-dateline"><time>{fmtDate(new Date().toISOString(),{weekday:'long',day:'numeric',month:'long',year:'numeric'})}</time><span>Reporting African sport. Beyond the score.</span></div><div className="ed-brand"><Link to="/newsroom" aria-label="SKOR Africa newsroom" className="ed-brand-name">SKOR<span> AFRICA</span><small>NEWSROOM</small></Link><p>Grassroots. Campus. The next generation.<br/>Stories from across African sport.</p></div><nav className="ed-nav" aria-label="Newsroom sections">{nav.map(([label,url])=><Link key={url} to={url} aria-current={active===url?'page':undefined}>{label}</Link>)}</nav><div className="ed-utility"><Link to="/match-centre"><span className="ed-dot"/>Scores & fixtures <ArrowRight size={13}/></Link>{onSearch ? <label className="ed-search"><Search size={15}/><span className="sr-only">Search stories</span><input type="search" value={search} onChange={e=>onSearch(e.target.value)} placeholder="Search the newsroom"/></label>:<Link to="/newsroom">Explore the newsroom <ArrowRight size={13}/></Link>}</div></div></>;
}
export function EditorialFooter(){return <div className="ed-wrap"><footer className="ed-footer"><div><Link to="/newsroom"><strong>SKOR AFRICA</strong></Link><p>Sport has a story. We follow it.</p></div><nav aria-label="Publication links"><Link to="/newsroom/author/skor-africa-newsroom">The newsroom</Link><Link to="/newsroom?edition=women-who-play">Women Who Play</Link><Link to="/competitions">Competitions</Link><Link to="/">SKOR Africa home</Link></nav></footer></div>}
function Picture({post,eager=false}){const [failed,setFailed]=useState(false);const image=imageOf(post);return <div className="ed-picture">{image&&!failed?<img src={image} alt={altOf(post)} loading={eager?'eager':'lazy'} fetchPriority={eager?'high':'auto'} width="800" height="500" onError={()=>setFailed(true)}/>:<div className="ed-no-image" aria-hidden="true"><strong>SKOR AFRICA</strong><span>{sectionOf(post)}</span></div>}</div>}
export function EditorialCard({post,lead=false,image=true,excerpt=false}){if(!post)return null;const Heading=lead?'h2':'h3';const exclusive=(post.tags || []).some(t=>/^exclusive$/i.test(t))||post.category==='Exclusive';return <article className={`ed-card ${lead?'ed-lead':''}`}><Link to={hrefOf(post)}>{image&&<Picture key={imageOf(post)} post={post} eager={lead}/>}<div className="ed-kicker">{exclusive&&<span className="ed-tag">Exclusive</span>}{isAnalysis(post)?'Analysis':sectionOf(post)}</div><Heading>{post.title}</Heading></Link>{excerpt&&(post.subtitle||post.excerpt)&&<p>{post.subtitle||post.excerpt}</p>}<div className="ed-meta"><span>{authorName(post)}</span><time dateTime={publishedAt(post)}>{fmtDate(publishedAt(post),{day:'numeric',month:'short'})}</time><span>{readingTime(post)} min read</span></div></article>}
function Section({title,href,posts,four=false}){if(!posts.length)return null;return <section className="ed-section"><div className="ed-section-heading"><h2>{title}</h2><Link to={href}>Explore <ArrowRight size={14}/></Link></div><div className={`ed-grid ${four?'ed-grid-four':''}`}>{posts.map(p=><EditorialCard key={p.id} post={p}/>)}</div></section>}
function Magazine({posts}) {
 if (!posts.length) return null;
 const lead=posts[0];
 return <section className="ed-magazine"><div className="ed-section-heading"><div><p className="ed-kicker">Take a closer look</p><h2>The magazine</h2></div><Link to="/newsroom?edition=magazine">All stories <ArrowRight size={14}/></Link></div>
  <div className="ed-magazine-feature"><Link to={hrefOf(lead)} aria-label={lead.title}><Picture post={lead}/></Link><EditorialCard post={lead} image={false} excerpt/></div>
  {posts.length>1&&<div className="ed-magazine-stories">{posts.slice(1,4).map(p=><EditorialCard key={p.id} post={p} image={false} excerpt/>)}</div>}
 </section>;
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
 const title=authorParam?(author?.display_name||'Author'):hub?`${competition?.name||'Competition'} news`:search?`Search: ${search}`:edition?.title||section||'African sport, beyond the score';
 const intro=authorParam?author?.bio:hub?'Reports, results and stories from the competition.':edition?.intro||'News, reporting and conversations from African grassroots and campus sport.';
 const path=authorParam?`/newsroom/author/${authorParam}`:hub?`/newsroom/competition/${hub}`:sectionParam?`/newsroom/${sectionParam}`:'/newsroom';
 const url=`${SITE}${path}${edition?`?edition=${editionKey}`:''}`;
 usePageMeta({title:home?'SKOR Africa Newsroom | African Sports News, Features & Analysis':`${title} | SKOR Africa`,description:intro||'',url,robots:notFound||search?'noindex,follow':undefined,structuredData:notFound?undefined:{'@context':'https://schema.org','@graph':[authorParam&&author?{'@type':'ProfilePage',url,name:title,mainEntity:{'@type':author.is_house?'Organization':'Person',name:author.display_name,url,image:author.photo_url,description:author.bio}}:{'@type':'CollectionPage',url,name:title,description:intro,publisher:{'@type':'Organization',name:'SKOR Africa',logo:{'@type':'ImageObject',url:PUBLISHER_LOGO}},mainEntity:{'@type':'ItemList',itemListElement:posts.slice(0,20).map((p,i)=>({'@type':'ListItem',position:i+1,url:`${SITE}${hrefOf(p)}`,name:p.title}))}}]}});
 const lead=posts.filter(p=>p.is_featured).sort((a,b)=>(a.featured_rank??999)-(b.featured_rank??999))[0]||posts[0];
 const supporting=posts.filter(p=>p.id!==lead?.id).slice(0,2);
 const used=new Set([lead?.id,...supporting.map(p=>p.id)]);
 const latest=posts.filter(p=>!used.has(p.id)).slice(0,5);
 const magazines=posts.filter(p=>isMagazineStory(p)&&!used.has(p.id)).slice(0,4);
 const analysis=posts.filter(isAnalysis).slice(0,3);
 const women=posts.filter(isWomenWhoPlay).slice(0,3);
 const breaking=all.find(p=>isBreaking(p));
 const active=edition?`/newsroom?edition=${editionKey}`:sectionParam?path:'/newsroom';
 return <div className="editorial"><EditorialMasthead active={active} search={search} onSearch={q=>{setShown(18);setParams(prev=>{const n=new URLSearchParams(prev);q?n.set('q',q):n.delete('q');return n},{replace:true})}}/><main className="ed-wrap ed-main">
  {breaking&&home&&<Link to={hrefOf(breaking)} className="ed-break"><strong>Breaking</strong><span>{breaking.title}</span></Link>}
  {!home&&<><div className="ed-breadcrumb"><Link to="/newsroom">Newsroom</Link> / {title}</div><header className={`ed-collection-title ${authorParam?'ed-author':''}`}>{author?.photo_url&&<img src={author.photo_url} alt={author.display_name} width="150" height="150"/>}<div><p className="ed-kicker">{author?.role_title|| (editionKey==='magazine'?'SKOR Africa magazine':'The newsroom')}</p><h1>{title}</h1>{intro&&<p>{intro}</p>}{authorParam&&posts.length>0&&<a href="#author-stories" className="ed-more">Read latest stories</a>}</div></header></>}
  {home&&<h1 className="sr-only">SKOR Africa newsroom</h1>}
  {loading?<p className="ed-empty" role="status" style={{minHeight:"120vh"}}>Loading the newsroom...</p>:error?<div className="ed-empty" role="alert"><p>We couldn't load the stories.</p><button className="ed-more" onClick={()=>refetch()}>Try again</button></div>:notFound?<div className="ed-empty"><h2>Page not found</h2><Link to="/newsroom">Return to the newsroom</Link></div>:!posts.length?<p className="ed-empty">{search?'No stories match your search.':'Stories will appear here when they are published.'}</p>:home?<>
   <section className="ed-front" aria-label="Leading stories"><EditorialCard post={lead} lead excerpt/><div className="ed-support">{supporting.map(p=><EditorialCard key={p.id} post={p}/>)}</div><aside className="ed-latest"><h2>Latest dispatches</h2><ol>{latest.map(p=><li key={p.id}><Link to={hrefOf(p)}><time dateTime={publishedAt(p)}>{fmtDate(publishedAt(p),{day:'numeric',month:'short'})}</time><h3>{p.title}</h3></Link></li>)}</ol></aside></section>
   <Magazine posts={magazines}/>
   <Section title="Analysis & intelligence" href="/newsroom?edition=analysis" posts={analysis}/>
   <Section title="Women Who Play" href="/newsroom?edition=women-who-play" posts={women}/>
   <Section title="From the touchline" href="/newsroom/match-reports" posts={posts.filter(p=>sectionOf(p)==='Match Reports').slice(0,4)} four/>
   <Section title="More from the newsroom" href="/newsroom?edition=all" posts={posts.filter(p=>!used.has(p.id)&&!magazines.some(m=>m.id===p.id)&&!analysis.some(m=>m.id===p.id)&&!women.some(m=>m.id===p.id)).slice(0,shown)} />
   {posts.length>shown+used.size&&<button className="ed-more" onClick={()=>setShown(n=>n+18)}>Load more stories</button>}
  </>:<section id="author-stories" aria-label={authorParam?'Latest stories':title}>{authorParam&&<h2 className="ed-kicker">Latest stories</h2>}<div className="ed-grid">{posts.slice(0,shown).map(p=><EditorialCard key={p.id} post={p} excerpt={!!edition}/>)}</div>{posts.length>shown&&<button className="ed-more" onClick={()=>setShown(n=>n+18)}>Load more stories</button>}</section>}
 </main><EditorialFooter/></div>;
}
