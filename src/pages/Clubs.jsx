import React, { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { skor } from '@/api/skorClient';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ArrowRight, Crown, Shield, Users, Trophy, Heart, Search, SlidersHorizontal, BadgeCheck, MapPin } from 'lucide-react';
import { getPublicSportsRows } from '@/lib/publicSportsCatalog';
import CommercialSponsorSlot from "@/components/sponsors/CommercialSponsorSlot";

const safe = async (p, f = []) => { try { return await p; } catch { return f; } };
const slugify = (v = '') => v.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

const INSTITUTION_TYPES = ['All', 'school', 'university', 'community', 'company', 'open'];

export default function Clubs() {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('All');

  const { data: clubs = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['public-clubs'],
    queryFn: () => getPublicSportsRows('clubs', {}, 5000),
  });

  const { data: followers = [] } = useQuery({
    queryKey: ['club-followers'],
    queryFn: () => safe(skor.entities.ClubFollower?.list?.('-created_date', 1000) || Promise.resolve([]), []),
  });

  const followerCount = (id) => followers.filter(f => f.club_id === id).length;

  const filtered = useMemo(() => {
    let list = clubs;
    if (typeFilter !== 'All') {
      list = list.filter(c => (c.institution_type || '').toLowerCase() === typeFilter);
    }
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(c =>
        (c.name || '').toLowerCase().includes(q) ||
        (c.city || '').toLowerCase().includes(q) ||
        (c.state || '').toLowerCase().includes(q) ||
        (c.institution_name || '').toLowerCase().includes(q)
      );
    }
    return list;
  }, [clubs, search, typeFilter]);

  const claimed = filtered.filter(c => c.claim_status === 'claimed' || c.owner_email || c.owner_user_id);
  const unclaimed = filtered.filter(c => !(c.claim_status === 'claimed' || c.owner_email || c.owner_user_id));
  const trending = useMemo(() => [...clubs].sort((a, b) => followerCount(b.id) - followerCount(a.id) || Number(b.total_wins || 0) - Number(a.total_wins || 0)).slice(0, 3), [clubs, followers]);

  return (
    <div className="max-w-7xl mx-auto px-4 py-8 sm:py-12 space-y-10">

      {/* Header */}
      <section className="rounded-[2rem] border border-white/10 bg-[radial-gradient(circle_at_85%_10%,rgba(191,254,0,.14),transparent_34%),rgba(255,255,255,.025)] p-6 sm:p-10">
        <Badge className="mb-4 bg-primary text-primary-foreground">Club football</Badge>
        <h1 className="font-heading text-5xl sm:text-7xl">CLUB DIRECTORY</h1>
        <p className="text-muted-foreground max-w-2xl mt-3 text-base leading-7">Follow clubs, check squads and results, or contact an official when a club is open to new players.</p>
        <div className="mt-6 flex flex-wrap gap-3"><a href="#club-list" className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-black text-primary-foreground">Find a club <ArrowRight className="h-4 w-4"/></a><Link to="/register" className="rounded-xl border border-white/15 px-5 py-3 text-sm font-black">Register a club</Link></div>
      </section>

      <CommercialSponsorSlot placementKey="clubs_directory_inline" />

      {!!trending.length && <section><div className="mb-4 flex items-end justify-between"><div><p className="text-[10px] font-black uppercase tracking-[.18em] text-primary">Fan favourites</p><h2 className="mt-1 text-2xl font-black">Trending clubs</h2></div><p className="text-xs text-muted-foreground">Ranked by followers and form</p></div><div className="grid gap-3 md:grid-cols-3">{trending.map((club, index) => { const logo = club.logo_url || club.badge_url; const clubSlug = club.slug || club.subdomain || slugify(club.name); return <Link key={club.id} to={`/club/${clubSlug}`} className="group flex items-center gap-4 rounded-2xl border border-white/10 bg-white/[.035] p-4 hover:border-primary/35"><div className="relative grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-2xl bg-white p-1">{logo ? <img src={logo} alt="" className="h-full w-full object-contain"/> : <Shield className="text-black"/>}<span className="absolute -left-1 -top-1 grid h-6 w-6 place-items-center rounded-full bg-primary text-[10px] font-black text-black">{index + 1}</span></div><div className="min-w-0"><p className="truncate text-lg font-black group-hover:text-primary">{club.name}</p><p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground"><Heart className="h-3 w-3"/> {followerCount(club.id)} followers</p></div>{index === 0 && <Crown className="ml-auto h-5 w-5 text-primary"/>}</Link>; })}</div></section>}

      {/* Search + Filters */}
      <div id="club-list" className="flex flex-col sm:flex-row gap-3 scroll-mt-24">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search clubs by name, city or school…"
            className="w-full bg-card border border-border rounded-xl pl-9 pr-4 py-2.5 text-sm text-foreground placeholder:text-muted-foreground outline-none focus:border-primary/50 transition-colors"
          />
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <SlidersHorizontal className="w-4 h-4 text-muted-foreground shrink-0" />
          {INSTITUTION_TYPES.map(t => (
            <button
              key={t}
              onClick={() => setTypeFilter(t)}
              className={`text-xs px-3 py-1.5 rounded-lg font-medium capitalize transition-all ${
                typeFilter === t
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-card border border-border text-muted-foreground hover:border-primary/40'
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      {/* Stats summary */}
      <div className="flex gap-6 text-sm text-muted-foreground">
        <span><strong className="text-foreground">{filtered.length}</strong> clubs</span>
        <span><strong className="text-green-400">{claimed.length}</strong> claimed</span>
        <span><strong className="text-amber-400">{unclaimed.length}</strong> unclaimed</span>
      </div>

      {isError ? <div role="alert" className="text-center py-12">Clubs could not load. <Button onClick={() => refetch()}>Retry</Button></div> : isLoading ? (
        <div className="flex items-center justify-center py-20">
          <div className="w-8 h-8 border-2 border-border border-t-primary rounded-full animate-spin" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-20">
          <Shield className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
          <p className="font-heading text-2xl mb-2">No clubs found</p>
          <p className="text-sm text-muted-foreground">Try a different search or filter</p>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
          {filtered.map(c => {
            const isClaimed = c.claim_status === 'claimed' || !!c.owner_email || !!c.owner_user_id;
            const logo = c.logo_url || c.badge_url;
            const fans = followerCount(c.id);
            const clubSlug = c.slug || c.subdomain || slugify(c.name);

            return (
              <Card key={c.id} className="group hover:border-primary/30 transition-all duration-200 overflow-hidden">
                {/* Banner / gradient header */}
                <div className="h-16 bg-gradient-to-br from-primary/10 via-primary/5 to-transparent relative overflow-hidden">
                  {c.banner_url && (
                    <img src={c.banner_url} alt="" className="w-full h-full object-cover opacity-30" />
                  )}
                  {isClaimed && (
                    <div className="absolute top-2 right-2">
                      <span className="flex items-center gap-1 text-[10px] font-bold bg-green-500/20 text-green-400 border border-green-500/30 rounded-full px-2 py-0.5">
                        <BadgeCheck className="w-3 h-3" /> Claimed
                      </span>
                    </div>
                  )}
                </div>

                <CardContent className="p-5 -mt-8 relative">
                  {/* Logo */}
                  <div className="w-16 h-16 rounded-2xl bg-card border-2 border-border group-hover:border-primary/30 transition-colors flex items-center justify-center overflow-hidden mb-3 shadow-lg">
                    {logo
                      ? <img src={logo} className="w-full h-full object-cover" alt={c.name} />
                      : <Shield className="text-primary w-8 h-8" />
                    }
                  </div>

                  <h3 className="font-heading text-xl leading-tight group-hover:text-primary transition-colors">{c.name}</h3>

                  <div className="flex items-center gap-1 text-xs text-muted-foreground mt-1">
                    <MapPin className="w-3 h-3 shrink-0" />
                    <span className="truncate">{[c.city, c.state].filter(Boolean).join(', ') || 'Football Club'}</span>
                  </div>

                  {c.institution_name && (
                    <p className="text-xs text-muted-foreground mt-1 truncate">🏫 {c.institution_name}</p>
                  )}

                  {/* Stats row */}
                  <div className="grid grid-cols-3 gap-2 my-4">
                    <div className="bg-secondary rounded-xl p-2 text-center">
                      <Users className="w-3.5 h-3.5 mx-auto text-primary mb-1" />
                      <p className="font-bold text-sm leading-none">{c.total_matches || 0}</p>
                      <p className="text-[10px] text-muted-foreground mt-0.5">Matches</p>
                    </div>
                    <div className="bg-secondary rounded-xl p-2 text-center">
                      <Trophy className="w-3.5 h-3.5 mx-auto text-primary mb-1" />
                      <p className="font-bold text-sm leading-none">{c.total_trophies || 0}</p>
                      <p className="text-[10px] text-muted-foreground mt-0.5">Trophies</p>
                    </div>
                    <div className="bg-secondary rounded-xl p-2 text-center">
                      <Heart className="w-3.5 h-3.5 mx-auto text-primary mb-1" />
                      <p className="font-bold text-sm leading-none">{fans}</p>
                      <p className="text-[10px] text-muted-foreground mt-0.5">Fans</p>
                    </div>
                  </div>

                  <Button asChild className="w-full text-sm h-9">
                    <Link to={`/club/${clubSlug}`}>Enter Club Site →</Link>
                  </Button>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* CTA — unclaimed clubs */}
      {unclaimed.length > 0 && !search && (
        <div className="rounded-2xl border border-primary/20 bg-primary/5 p-6 flex flex-col sm:flex-row items-start sm:items-center gap-4 justify-between">
          <div>
            <p className="font-heading text-xl">Own one of these clubs?</p>
            <p className="text-sm text-muted-foreground mt-1">
              {unclaimed.length} club{unclaimed.length !== 1 ? 's are' : ' is'} unclaimed. Claim your club to manage the squad, register for tournaments, and customize your microsite.
            </p>
          </div>
          <Button asChild className="shrink-0 bg-primary text-primary-foreground">
            <Link to="/clubs">Claim a Club</Link>
          </Button>
        </div>
      )}
    </div>
  );
}
