import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BadgeCheck, Image, Save, ShieldCheck, Star, Video } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { clubPremiumService } from '@/lib/clubPremiumService';

const field='w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm outline-none focus:border-primary/60';
export default function ClubProfileStudio({ club }) {
  const qc=useQueryClient();
  const {data,isLoading}=useQuery({queryKey:['club-premium-profile',club?.id],queryFn:()=>clubPremiumService.profileOverview(club.id),enabled:!!club?.id});
  const caps=data?.capabilities||{}; const plan=caps.plan_key||'club_basic'; const plus=plan==='club_pro_plus'||plan==='club_enterprise'; const enterprise=plan==='club_enterprise';
  const [form,setForm]=useState({site_title:'',hero_image_url:'',premium_tagline:'',featured_video_url:'',public_cta_label:'',public_cta_url:'',seo_title:'',seo_description:'',primary_color:'',secondary_color:'',custom_domain:'',white_label_enabled:false,embed_enabled:false});
  useEffect(()=>{if(data?.site)setForm((f)=>({...f,...data.site}))},[data?.site]);
  const save=useMutation({mutationFn:()=>clubPremiumService.saveProfile(club.id,form),onSuccess:()=>{qc.invalidateQueries({queryKey:['club-premium-profile',club.id]});toast.success('Public profile updated')},onError:(e)=>toast.error(e?.message||'Profile could not be saved')});
  const verify=useMutation({mutationFn:()=>clubPremiumService.requestVerification(club.id),onSuccess:()=>{qc.invalidateQueries({queryKey:['club-premium-profile',club.id]});toast.success('Verification request submitted')},onError:(e)=>toast.error(e?.message||'Verification request failed')});
  if(isLoading)return <div className="rounded-2xl border border-border p-6 text-sm text-muted-foreground">Loading profile studio...</div>;
  if(!caps.is_paid)return <div className="rounded-2xl border border-amber-500/25 bg-amber-500/5 p-6"><p className="font-black">Premium Public Profile</p><p className="mt-2 text-sm text-muted-foreground">Club Basic keeps the existing SKOR public profile. Upgrade to Club Pro to add a professional cover, premium identity and verification eligibility.</p></div>;
  const status=data?.verification?.status||'unverified';
  return <div className="space-y-5">
    <div className="rounded-3xl border border-primary/20 bg-card p-6"><div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between"><div><p className="text-xs font-black uppercase tracking-[.18em] text-primary">Public Profile Studio</p><h3 className="mt-1 text-2xl font-black">Make {club.name} look official</h3><p className="mt-2 text-sm text-muted-foreground">This controls the public club page. Payment never creates a verification badge automatically.</p></div><Badge variant="outline" className="capitalize">{status==='verified'?<><BadgeCheck className="mr-1 h-3.5 w-3.5"/>Verified</>:status}</Badge></div></div>
    <div className="grid gap-5 xl:grid-cols-2">
      <div className="space-y-4 rounded-3xl border border-border bg-card p-5"><div className="flex items-center gap-2"><Image className="h-5 w-5 text-primary"/><h4 className="font-black">Professional identity</h4></div>
        <label className="block text-xs font-bold text-muted-foreground">Site title<input className={`${field} mt-1.5`} value={form.site_title||''} onChange={e=>setForm({...form,site_title:e.target.value})}/></label>
        <label className="block text-xs font-bold text-muted-foreground">Cover image URL<input className={`${field} mt-1.5`} value={form.hero_image_url||''} onChange={e=>setForm({...form,hero_image_url:e.target.value})} placeholder="https://..."/></label>
        <label className="block text-xs font-bold text-muted-foreground">Premium tagline<input className={`${field} mt-1.5`} value={form.premium_tagline||''} onChange={e=>setForm({...form,premium_tagline:e.target.value})} placeholder="Built for the next level"/></label>
        <div className="grid gap-3 sm:grid-cols-2"><label className="block text-xs font-bold text-muted-foreground">Primary colour<input className={`${field} mt-1.5`} value={form.primary_color||''} onChange={e=>setForm({...form,primary_color:e.target.value})}/></label><label className="block text-xs font-bold text-muted-foreground">Secondary colour<input className={`${field} mt-1.5`} value={form.secondary_color||''} onChange={e=>setForm({...form,secondary_color:e.target.value})}/></label></div>
        <div className="grid gap-3 sm:grid-cols-2"><label className="block text-xs font-bold text-muted-foreground">CTA label<input className={`${field} mt-1.5`} value={form.public_cta_label||''} onChange={e=>setForm({...form,public_cta_label:e.target.value})}/></label><label className="block text-xs font-bold text-muted-foreground">CTA URL<input className={`${field} mt-1.5`} value={form.public_cta_url||''} onChange={e=>setForm({...form,public_cta_url:e.target.value})}/></label></div>
      </div>
      <div className="space-y-4 rounded-3xl border border-border bg-card p-5"><div className="flex items-center gap-2"><Star className="h-5 w-5 text-violet-300"/><h4 className="font-black">Higher-tier presentation</h4></div>
        {plus?<label className="block text-xs font-bold text-muted-foreground"><span className="flex items-center gap-1"><Video className="h-3.5 w-3.5"/>Featured video URL</span><input className={`${field} mt-1.5`} value={form.featured_video_url||''} onChange={e=>setForm({...form,featured_video_url:e.target.value})} placeholder="YouTube, Vimeo or club media URL"/></label>:<p className="rounded-2xl border border-dashed border-border p-4 text-sm text-muted-foreground">Featured video, advanced highlights and performance presentation become available on Pro Plus.</p>}
        {enterprise?<><label className="block text-xs font-bold text-muted-foreground">Custom domain<input className={`${field} mt-1.5`} value={form.custom_domain||''} onChange={e=>setForm({...form,custom_domain:e.target.value})}/></label><label className="flex items-center gap-3 rounded-xl border border-border p-3 text-sm font-bold"><input type="checkbox" checked={!!form.white_label_enabled} onChange={e=>setForm({...form,white_label_enabled:e.target.checked})}/>White-label public experience</label><label className="flex items-center gap-3 rounded-xl border border-border p-3 text-sm font-bold"><input type="checkbox" checked={!!form.embed_enabled} onChange={e=>setForm({...form,embed_enabled:e.target.checked})}/>Allow Enterprise embeds</label></>:<p className="text-xs text-muted-foreground">Custom domains, white-label presentation and embeds are Enterprise controls.</p>}
        <label className="block text-xs font-bold text-muted-foreground">SEO title<input className={`${field} mt-1.5`} value={form.seo_title||''} onChange={e=>setForm({...form,seo_title:e.target.value})}/></label>
        <label className="block text-xs font-bold text-muted-foreground">SEO description<textarea className={`${field} mt-1.5 min-h-24`} value={form.seo_description||''} onChange={e=>setForm({...form,seo_description:e.target.value})}/></label>
      </div>
    </div>
    <div className="flex flex-col gap-3 sm:flex-row"><Button onClick={()=>save.mutate()} disabled={save.isPending}><Save className="mr-2 h-4 w-4"/>Save public profile</Button>{status!=='verified'&&<Button variant="outline" onClick={()=>verify.mutate()} disabled={verify.isPending||status==='submitted'}><ShieldCheck className="mr-2 h-4 w-4"/>{status==='submitted'?'Verification pending':'Request verification'}</Button>}</div>
  </div>
}
