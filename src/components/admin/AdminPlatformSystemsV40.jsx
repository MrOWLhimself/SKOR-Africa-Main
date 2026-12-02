import React from 'react';
import {Link} from 'react-router-dom';
import {Activity,BarChart3,Building2,FileCheck2,Globe2,IdCard,Image,KeyRound,Newspaper,Network,Search,ServerCog,ShieldCheck,Trophy,Users,WalletCards} from 'lucide-react';

const groups=[
 {title:'Competition infrastructure',description:'Create and operate competitions from the canonical SKOR sport/data layer.',items:[
  ['Competition Registry','/admin/competition-registry',Trophy,'Create leagues, tournaments and Games once, choose a template, publish to Discovery and connect the canonical Sport Engine.'],
  ['Sport Engine Registry','/admin/sport-engines',Network,'Manage canonical sports, engine families, rule profiles and bindings used across every competition.'],
  ['Competition Dashboard','/competition',BarChart3,'Competition operations, seasons, results and connected competition management.'],
 ]},
 {title:'Club & athlete infrastructure',description:'Permanent identities that exist beyond a single tournament.',items:[
  ['Club & Academy OS','/club-os',Building2,'Organisation setup, squads, player import, staff, documents, website and external records.'],
  ['Club Growth','/club-os/growth',BarChart3,'Trials, newsroom, media, sponsors, player movement and embeddable club data.'],
  ['Club Governance','/club-os/governance',ShieldCheck,'Staff permissions, transfer trust, sponsor reporting and storage readiness.'],
  ['External Record Verification','/admin/club-verification',FileCheck2,'Review evidence-backed club results before they become verified external records.'],
  ['Player Movement Verification','/admin/player-movement-verification',FileCheck2,'Approve transfers, loans, promotions and releases before they enter verified career history.'],
  ['Player Claim Review','/admin/player-claims',IdCard,'Review ownership claims that connect users to existing SKOR player identities.'],
  ['Player Verification','/admin/player-verification',IdCard,'Check player ID documents and award the Verified badge on their CV.'],
  ['Player Identity Hub','/player-hub',Users,'Open the self-managed player identity workspace for testing and support.'],
 ]},
 {title:'Media, newsroom & commercial',description:'Publishing, media operations and monetisation systems.',items:[
  ['Newsroom Admin','/admin/newsroom',Newspaper,'Editorial workflow for SKOR and connected competition/club stories.'],
  ['Telegram Interface','/settings',Globe2,'Configure the premium Telegram bot navigation, Mini App entry point and distribution settings.'],
  ['Media Command','/media-command',Image,'Media storage, contributors, processing, licensing and marketplace operations.'],
  ['Sponsor Command','/sponsor-command',WalletCards,'Sponsor delivery, reporting and commercial visibility.'],
  ['Data Distribution','/data-distribution',Network,'Partner APIs, feed keys and embeddable data widgets.'],
 ]},
 {title:'Partners & white-label deployments',description:'Move organisations from outreach into configured SKOR deployments.',items:[
  ['Partner Growth CRM','/partner-growth',Users,'Partnership pipeline, opportunities, demos and onboarding.'],
  ['Partner Activation','/partner-activation',ShieldCheck,'Connect authoritative data, activate feeds and move approved partners into production.'],
  ['Platform Control','/platform-control',ServerCog,'Commercial ledger, partner state, health, backups and operating controls.'],
  ['Public Competition Discovery','/competitions',Search,'Review how published leagues, tournaments and Games appear publicly.'],
 ]},
 {title:'Platform operations & discoverability',description:'System health, SEO, storage and public platform presentation.',items:[
  ['Production & Security','/production-security',KeyRound,'Configure storage providers, production integrations and security dependencies.'],
  ['Africa Readiness','/admin/africa-readiness',Globe2,'Country, currency, phone, time-zone and regional configuration for pan-African workflows.'],
  ['Integrity & Operations','/admin/integrity-operations',Activity,'Monitor canonical data, Match Centre completion and external crawler/sync health from one read-only control room.'],
  ['System Health','/admin/system-health',Activity,'Inspect platform tests and operational health.'],
  ['Security Command Centre','/admin/security',ShieldCheck,'Review security events, rate-limit activity, result revisions and privileged-session readiness.'],
  ['Production Readiness','/admin/production-readiness',Activity,'Audit data integrity, permissions, scale, recovery, observability and deployment controls.'],
  ['Analytics','/analytics',BarChart3,'Platform analytics using exact server-side counts.'],
  ['SEO Admin','/admin?tab=seo',Search,'Search metadata and indexing administration.'],
  ['What SKOR Can Do','/platform',Globe2,'Review the public product-capabilities page.'],
 ]},
];

export default function AdminPlatformSystemsV40(){return <div className="space-y-8"><div><p className="text-xs font-black tracking-[.18em] text-primary">PLATFORM DIRECTORY</p><h2 className="mt-2 font-heading text-3xl">SKOR systems</h2><p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">This is the operating directory for the newer SKOR architecture. Use it instead of remembering release numbers or hidden routes.</p></div>{groups.map(g=><section key={g.title}><div className="mb-4"><h3 className="text-lg font-black">{g.title}</h3><p className="text-sm text-muted-foreground">{g.description}</p></div><div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{g.items.map(([title,path,Icon,desc])=><Link key={title} to={path} className="group rounded-2xl border border-border bg-card p-5 transition hover:border-primary/40 hover:bg-primary/[.03]"><div className="flex items-start gap-4"><div className="rounded-xl bg-primary/10 p-3 text-primary"><Icon className="h-5 w-5"/></div><div><h4 className="font-black group-hover:text-primary">{title}</h4><p className="mt-2 text-xs leading-5 text-muted-foreground">{desc}</p><p className="mt-3 text-[10px] font-bold text-primary/70">{path}</p></div></div></Link>)}</div></section>)}</div>}
