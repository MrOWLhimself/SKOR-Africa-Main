import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { readWorkspaceRows } from '@/lib/competitionWorkspace';
import { skor } from '@/api/skorClient';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toast } from 'sonner';

export default function ManualAdCampaignForm({ inventory, onSaved }) {
  const [form, setForm] = useState({ brand: '', name: '', url: '', starts: '', ends: '', amount: '', cta: 'Learn more', tier: 'associate', category: 'general', capSession: '3', capMinutes: '30' });
  const [file, setFile] = useState(null);
  const [slots, setSlots] = useState([]);
  const [saving, setSaving] = useState(false);
  const [target, setTarget] = useState({ institution_id:'',game_id:'',sport_slug:'' });
  const {data:targets,error:targetError}=useQuery({queryKey:['commercial-target-options'],queryFn:async()=>{
    const [institutions,games,sports,placements]=await Promise.all([
      readWorkspaceRows(()=>skor.supabase.from('institution_profiles').select('id,public_slug,slug,sport_organizations(name)').eq('status','active').order('id')),
      readWorkspaceRows(()=>skor.supabase.from('multi_sport_games').select('id,name,is_public').order('id')),
      readWorkspaceRows(()=>skor.supabase.from('platform_sports').select('id,slug,name').eq('is_active',true).order('id')),
      readWorkspaceRows(()=>skor.supabase.from('commercial_placements').select('id,desktop_width,desktop_height,mobile_width,mobile_height,max_file_mb').order('id')),
    ]);return {institutions,games,sports,placements};
  }});
  const placements=inventory.map(item=>({...item,...targets?.placements?.find(p=>p.id===item.id)}));
  const update = (key, value) => setForm(v => ({ ...v, [key]: value }));
  const save = async () => {
    if (!form.brand.trim() || !form.name.trim() || !file || !slots.length || !form.starts || !form.ends) return toast.error('Enter the brand, campaign, dates, image and at least one placement.');
    if (file.size > 300 * 1024 || !['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type)) return toast.error('Upload a PNG, JPEG, WebP or GIF image of 300 KB or less.');
    if (form.url && !/^https:\/\//i.test(form.url)) return toast.error('Use an https:// destination URL.');
    const starts = new Date(form.starts), ends = new Date(form.ends);
    if (!Number.isFinite(starts.getTime()) || !Number.isFinite(ends.getTime()) || ends <= starts) return toast.error('The end date must follow the start date.');
    setSaving(true);
    try {
      const selected=placements.filter(p=>slots.includes(p.id));
      if(selected.length!==slots.length)throw new Error('Placement inventory changed. Select your placements again.');
      const sizes=new Set(selected.map(p=>`${p.desktop_width}x${p.desktop_height}`));
      if(sizes.size>1)throw new Error('These placements require different banner sizes. Select placements with the same size for this image.');
      const dimensions=await new Promise((resolve,reject)=>{const url=URL.createObjectURL(file),image=new Image();image.onload=()=>{URL.revokeObjectURL(url);resolve({width:image.naturalWidth,height:image.naturalHeight});};image.onerror=()=>{URL.revokeObjectURL(url);reject(new Error('The image could not be opened.'));};image.src=url;});
      if(!selected[0]?.desktop_width || !selected[0]?.desktop_height)throw new Error('This placement has no banner size configured.');
      if(dimensions.width!==Number(selected[0].desktop_width)||dimensions.height!==Number(selected[0].desktop_height))throw new Error(`Use ${selected[0].desktop_width} x ${selected[0].desktop_height} px for these placements.`);
      const { data: auth, error: authError } = await skor.supabase.auth.getUser();
      if (authError || !auth?.user) throw new Error('Sign in as a SKOR administrator first.');
      const { file_url } = await skor.integrations.Core.UploadFile({ file });
      if (!file_url) throw new Error('Image upload did not return a URL.');
      const slug = `${form.brand.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40)}-${Date.now().toString(36)}`;
      const { data: sponsor, error: sponsorError } = await skor.supabase.from('commercial_sponsors').insert({ brand_name: form.brand.trim(), slug, website_url: form.url || null, created_by: auth.user.id }).select().single();
      if (sponsorError) throw sponsorError;
      const { data: campaign, error: campaignError } = await skor.supabase.from('commercial_campaigns').insert({ sponsor_id: sponsor.id, name: form.name.trim(), campaign_type: 'sponsorship', inventory_source: 'platform', sponsorship_tier: form.tier, starts_at: starts.toISOString(), ends_at: ends.toISOString(), destination_url: form.url || null, cta_label: form.cta.trim() || null, budget_minor: form.amount ? Math.round(Number(form.amount) * 100) : null, targeting:Object.fromEntries(Object.entries(target).filter(([,value])=>value)), ad_category: form.category, frequency_cap_per_session: Math.max(1, Number(form.capSession) || 3), frequency_cap_minutes: Math.max(5, Number(form.capMinutes) || 30), status: 'draft', approval_status: 'draft', created_by: auth.user.id }).select().single();
      if (campaignError) throw campaignError.code === '42501' || /permission|row.level.security/i.test(campaignError.message || '') ? new Error('This account does not have SKOR administrator access to create platform ads. Sign in with an administrator account.') : campaignError;
      const { data: creative, error: creativeError } = await skor.supabase.from('commercial_creatives').insert({ campaign_id: campaign.id, name: 'Main image', creative_type: 'image', destination_url: form.url || null, cta_label: form.cta.trim() || null, alt_text: `${form.brand.trim()} advertisement`, status: 'draft', metadata: { creative_url: file_url, image_width:dimensions.width,image_height:dimensions.height } }).select().single();
      if (creativeError) throw creativeError;
      const rows = slots.map(id => ({ campaign_id: campaign.id, placement_id: id, creative_id: creative.id, sponsorship_level: form.tier, starts_at: starts.toISOString(), ends_at: ends.toISOString(), status: 'booked', booking_status: 'confirmed' }));
      const { error: placementError } = await skor.supabase.from('commercial_campaign_placements').insert(rows);
      if (placementError) throw placementError;
      toast.success('Manual ad saved as a draft. Review and publish it from campaign control.');
      setForm({ brand: '', name: '', url: '', starts: '', ends: '', amount: '', cta: 'Learn more', tier: 'associate', category: 'general', capSession: '3', capMinutes: '30' }); setTarget({institution_id:'',game_id:'',sport_slug:''});setFile(null); setSlots([]); onSaved?.();
    } catch (error) { toast.error(error.message || 'Could not save the campaign.'); }
    finally { setSaving(false); }
  };
  return <div className="space-y-4 rounded-2xl border p-5">
    <div><h3 className="font-heading text-xl">Upload a SKOR ad</h3><p className="text-xs text-muted-foreground">Create a platform campaign as a draft. Ads appear only after approval and activation.</p></div>
    <div className="grid gap-3 md:grid-cols-2"><Input aria-label="Brand name" placeholder="Brand name" value={form.brand} onChange={e => update('brand', e.target.value)}/><Input aria-label="Campaign name" placeholder="Campaign name" value={form.name} onChange={e => update('name', e.target.value)}/><Input aria-label="Destination URL" placeholder="https://brand.example/offer" value={form.url} onChange={e => update('url', e.target.value)}/><Input aria-label="Call to action" placeholder="Call to action" value={form.cta} onChange={e => update('cta', e.target.value)}/><label className="text-xs">Starts<Input type="datetime-local" value={form.starts} onChange={e => update('starts', e.target.value)}/></label><label className="text-xs">Ends<Input type="datetime-local" value={form.ends} onChange={e => update('ends', e.target.value)}/></label><Input aria-label="Agreed amount in naira" type="number" min="0" placeholder="Agreed amount (NGN, optional)" value={form.amount} onChange={e => update('amount', e.target.value)}/><label className="text-xs">Banner image (PNG, JPEG, WebP or GIF, 300 KB maximum, exact slot size)<Input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={e => setFile(e.target.files?.[0] || null)}/></label></div>
    <div className="grid gap-3 md:grid-cols-3">{[['institution_id','Institution',targets?.institutions],['game_id','Games edition',targets?.games],['sport_slug','Sport',targets?.sports]].map(([key,label,items])=><label key={key} className="text-xs">{label}<select aria-label={label} className="mt-1 w-full rounded-lg border bg-background p-2" value={target[key]} onChange={e=>setTarget(v=>({...v,[key]:e.target.value}))}><option value="">All {label.toLowerCase()} pages</option>{(items||[]).map(item=><option key={item.id} value={key==='sport_slug'?item.slug:item.id}>{item.sport_organizations?.name||item.name||item.public_slug||item.slug}</option>)}</select></label>)}</div><p className="text-xs text-muted-foreground">Selected filters apply together. A targeted campaign only appears on placements that provide that page context.</p>{targetError&&<p role="alert" className="text-xs text-red-500">Target options could not load. Retry before creating a targeted campaign.</p>}
    <div className="grid gap-3 md:grid-cols-3"><label className="text-xs">Ad category<select aria-label="Ad category" className="mt-1 w-full rounded-lg border bg-background p-2" value={form.category} onChange={e=>update('category',e.target.value)}>{[['general','General'],['education','Education'],['sport','Sport and fitness'],['telecoms','Telecoms'],['food','Food and drink'],['betting','Betting (not on family-safe pages)'],['alcohol','Alcohol (not on family-safe pages)'],['adult','Adult (not on family-safe pages)']].map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label><label className="text-xs">Times per visitor<Input type="number" min="1" max="20" value={form.capSession} onChange={e=>update('capSession',e.target.value)}/></label><label className="text-xs">Within minutes<Input type="number" min="5" max="1440" value={form.capMinutes} onChange={e=>update('capMinutes',e.target.value)}/></label></div>
    <div><p className="mb-2 text-xs font-semibold">Where should it appear?</p><div className="grid max-h-48 gap-2 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">{placements.filter(p => p.availability_status === 'available').map(p => <label key={p.id} className="flex gap-2 rounded-lg border p-2 text-xs"><input type="checkbox" checked={slots.includes(p.id)} onChange={e => setSlots(v => e.target.checked ? [...v, p.id] : v.filter(id => id !== p.id))}/><span>{p.name} <span className="text-muted-foreground">({p.surface || p.placement_key})</span><span className="block text-muted-foreground">{p.desktop_width} x {p.desktop_height} px</span></span></label>)}</div></div>
    <Button disabled={saving} onClick={save}>{saving ? 'Saving...' : 'Save draft ad'}</Button>
  </div>;
}
