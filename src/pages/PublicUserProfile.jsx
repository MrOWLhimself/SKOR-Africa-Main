import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { ExternalLink, Heart, MapPin, Share2, ShieldCheck, Trophy, UserRound, Users } from 'lucide-react';
import { getPublicUserProfile } from '@/lib/publicUserProfile';
import { usePageMeta } from '@/hooks/usePageMeta';
import { getInitials } from '@/lib/constants';
import { socialMetadata } from '@/lib/socialMetadata';

const socialUrl = (network, value) => {
  if (!value) return '';
  if (/^https?:\/\//i.test(value)) return value;
  return `https://${network}.com/${String(value).replace(/^@/, '')}`;
};

export default function PublicUserProfile() {
  const { slug } = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { setData(null); setError(''); getPublicUserProfile(slug).then(setData).catch(err => setError(err.message)); }, [slug]);
  const profile = data?.profile;
  usePageMeta(profile ? { title: `${profile.display_name} | SKOR Africa`, description: profile.bio || `${profile.display_name}'s public supporter profile on SKOR Africa.`, image: profile.avatar_url, url: `https://skor.africa/user/${profile.public_slug}` } : {});
  if (error) return <div className="grid min-h-screen place-items-center bg-[#070b08] p-6 text-white"><div className="max-w-lg text-center"><UserRound className="mx-auto text-white/20" size={42} /><h1 className="mt-4 text-3xl font-black">Profile unavailable</h1><p className="mt-2 text-white/40">{error}</p></div></div>;
  if (!data) return <div className="grid min-h-screen place-items-center bg-[#070b08] text-white/40">Loading public profile...</div>;
  const location = [profile.city, profile.state, profile.country].filter(Boolean).join(', ');
  const stats = [['Club follows', data.clubFollows, Trophy], ['Player follows', data.playerFollows, Users], ['Fan points', data.fan?.total_points || 0, ShieldCheck], ['Influence', data.fan?.influence_score || 0, Heart]];
  return <div className="min-h-screen bg-[#070b08] text-white"><main>
    <section className="relative overflow-hidden border-b border-white/10"><div className="absolute inset-0 bg-[radial-gradient(circle_at_15%_0%,rgba(191,254,0,.18),transparent_34%)]" /><div className="relative mx-auto max-w-6xl px-5 py-16 sm:py-24"><div className="flex flex-col gap-7 sm:flex-row sm:items-end">{profile.avatar_url ? <img src={profile.avatar_url} alt={profile.display_name} className="h-36 w-36 rounded-3xl border-2 border-[#BFFE00]/30 object-cover" /> : <div className="grid h-36 w-36 place-items-center rounded-3xl border border-white/10 bg-white/5 text-5xl font-black text-[#BFFE00]">{getInitials(profile.display_name)}</div>}<div className="flex-1"><p className="text-[10px] font-black uppercase tracking-[.22em] text-[#BFFE00]">SKOR public profile</p><h1 className="mt-3 text-5xl font-black tracking-[-.05em] sm:text-7xl">{profile.display_name}</h1><p className="mt-3 text-lg text-white/45">{profile.position || data.fan?.tier || 'SKOR Africa fan'}</p>{location && <p className="mt-3 flex items-center gap-2 text-sm text-white/35"><MapPin size={15} />{location}</p>}</div><button onClick={() => { void socialMetadata.track({entity_type:'user',entity_id:profile.user_id,platform:'native',canonical_path:'/user/'+profile.public_slug}); navigator.share?.({ title: profile.display_name, url: window.location.href }); }} className="inline-flex items-center gap-2 rounded-xl border border-white/15 px-4 py-3 text-xs font-black uppercase"><Share2 size={15} /> Share profile</button></div>{profile.bio && <p className="mt-8 max-w-3xl text-base leading-8 text-white/55">{profile.bio}</p>}</div></section>
    <div className="mx-auto max-w-6xl px-5 py-10"><section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{stats.map(([label, value, Icon]) => <article key={label} className="rounded-2xl border border-white/10 bg-white/[.035] p-5"><Icon className="text-[#BFFE00]" size={19} /><p className="mt-4 text-4xl font-black">{value}</p><p className="mt-1 text-xs text-white/35">{label}</p></article>)}</section><section className="mt-8 grid gap-6 lg:grid-cols-[1fr_.7fr]"><article className="rounded-3xl border border-white/10 bg-white/[.035] p-7"><p className="text-[10px] font-black uppercase tracking-[.2em] text-[#BFFE00]">Fan identity</p><h2 className="mt-2 text-3xl font-black">Supporting African sport</h2><p className="mt-4 leading-7 text-white/45">This public profile carries the fan's follows, participation and supporter activity across SKOR Africa.</p><div className="mt-6 grid grid-cols-2 gap-3">{[['Prediction points', data.fan?.prediction_points || 0], ['Reaction points', data.fan?.reaction_points || 0], ['Share points', data.fan?.share_points || 0], ['Current streak', data.fan?.streak || 0]].map(([label, value]) => <div key={label} className="rounded-xl bg-black/20 p-4"><b>{value}</b><p className="mt-1 text-[10px] text-white/30">{label}</p></div>)}</div></article><article className="rounded-3xl border border-white/10 bg-white/[.035] p-7"><h2 className="text-2xl font-black">Around the web</h2><div className="mt-5 space-y-3">{profile.instagram && <a href={socialUrl('instagram', profile.instagram)} target="_blank" rel="noreferrer" className="flex items-center justify-between rounded-xl border border-white/10 p-4">Instagram <ExternalLink size={14} /></a>}{profile.tiktok && <a href={socialUrl('tiktok', profile.tiktok)} target="_blank" rel="noreferrer" className="flex items-center justify-between rounded-xl border border-white/10 p-4">TikTok <ExternalLink size={14} /></a>}{profile.website && <a href={profile.website} target="_blank" rel="noreferrer" className="flex items-center justify-between rounded-xl border border-white/10 p-4">Website <ExternalLink size={14} /></a>}{!profile.instagram && !profile.tiktok && !profile.website && <p className="text-sm text-white/35">No public links have been added.</p>}</div></article></section></div>
  </main></div>;
}
