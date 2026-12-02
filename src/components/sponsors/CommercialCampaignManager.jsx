import CampaignEditor from './CampaignEditor';
import React, { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import { Megaphone, Plus, Upload, Play, Pause, Send, CheckCircle2, Eye, MousePointerClick, Users, Receipt, CreditCard } from "lucide-react";

const TIERS = [
  ["associate", "Associate"],
  ["official_partner", "Official Partner"],
  ["official_sponsor", "Official Sponsor"],
  ["title_sponsor", "Title Sponsor"],
];
const STATES = ["draft", "submitted", "approved", "live", "paused", "completed"];
const TIER_WEIGHT = { associate: 1, official_partner: 2, official_sponsor: 3, title_sponsor: 4 };

const clean = (value) => value || null;
const slugify = (value) => String(value || "sponsor").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48);

export default function CommercialCampaignManager({ tournament }) {
  const qc = useQueryClient();
  const competitionId = tournament?.competition_id || null;
  const seasonId = tournament?.season_id || null;
  const tournamentId = tournament?.id || null;
  const [adsDays, setAdsDays] = useState(30);
  const [open, setOpen] = useState(false);
  const [editingCampaign, setEditingCampaign] = useState(null);
  const [paymentCampaign, setPaymentCampaign] = useState(null);

  const { data: commercialConsole, isPending: deliveryLoading, error: deliveryError } = useQuery({
    queryKey: ["competition-commercial-delivery-v169", competitionId, adsDays],
    enabled: !!competitionId,
    queryFn: async () => {
      const { data, error } = await skor.supabase.rpc("build_competition_sponsor_report_v1", { p_competition_id: competitionId, p_sponsor_id: null, p_days: adsDays });
      if (error) throw error;
      return { totals: data?.sponsor_performance || {} };
    },
  });

  const { data: campaigns = [], isLoading } = useQuery({
    queryKey: ["commercial-campaigns", competitionId, seasonId, tournamentId],
    enabled: !!competitionId,
    queryFn: async () => {
      let q = skor.supabase.from("commercial_campaigns").select("*, commercial_sponsors(*), commercial_deals(*)").eq("competition_id", competitionId).order("created_at", { ascending: false });
      if (seasonId) q = q.or(`season_id.eq.${seasonId},season_id.is.null`);
      const { data, error } = await q;
      if (error) throw error;
      return data || [];
    },
  });

  const refresh = () => { qc.invalidateQueries({ queryKey: ["commercial-campaigns", competitionId, seasonId, tournamentId] }); qc.invalidateQueries({ queryKey: ["competition-commercial-delivery-v169", competitionId] }); };

  const statusMutation = useMutation({
    mutationFn: async ({ id, status }) => {
      const now = new Date().toISOString();
      const patch = { status, approval_status: status };
      if (status === "submitted") patch.submitted_at = now;
      if (status === "approved" || status === "live") patch.approved_at = now;
      if (status === "paused") patch.paused_at = now;
      if (status === "completed") patch.completed_at = now;
      const { error } = await skor.supabase.from("commercial_campaigns").update(patch).eq("id", id);
      if (error) throw error;
      if (status === "approved" || status === "live") {
        const { error: creativeError } = await skor.supabase.from("commercial_creatives").update({ status: "approved", approved_at: now }).eq("campaign_id", id);
        if (creativeError) throw creativeError;
      }
      if (status === "live") {
        const { error: placementError } = await skor.supabase.from("commercial_campaign_placements").update({ status: "active" }).eq("campaign_id", id);
        if (placementError) throw placementError;
      } else if (status === "paused" || status === "completed") {
        await skor.supabase.from("commercial_campaign_placements").update({ status }).eq("campaign_id", id);
      }
    },
    onSuccess: refresh,
    onError: (e) => toast.error(e.message || "Campaign status could not be changed"),
  });

  if (!competitionId) return (
    <div className="rounded-2xl border border-dashed border-border p-4 text-sm text-muted-foreground">
      Commercial campaigns become available after this tournament is linked to a competition.
    </div>
  );

  return (
    <div className="space-y-4 rounded-2xl border border-border bg-card p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2"><Megaphone className="h-4 w-4 text-primary"/><h3 className="font-heading text-lg">CAMPAIGNS & CREATIVES</h3></div>
          <p className="mt-1 text-xs text-muted-foreground">Competition-scoped sponsor campaigns. Organizer inventory cannot cross into another competition.</p>
        </div>
        <Button size="sm" onClick={() => setOpen(true)} className="gap-1"><Plus className="h-3.5 w-3.5"/> New campaign</Button>
      </div>

      <label className="block text-xs text-muted-foreground">Ad reporting range<select aria-label="Campaign reporting range" className="ml-2 min-h-11 max-w-full rounded-xl border border-border bg-background px-3 text-sm" value={adsDays??'all'} onChange={e=>setAdsDays(e.target.value==='all'?null:Number(e.target.value))}>{[['7 days',7],['30 days',30],['90 days',90],['1 year',365],['All time',null]].map(([label,n])=><option key={label} value={n??'all'}>{label}</option>)}</select></label>
      <p className="text-xs leading-relaxed text-muted-foreground">Whole competition. Ad totals use this range and the same qualified events as sponsor reporting. Sponsor and live-campaign counts show the current inventory. Ad sessions are separate from audience sessions.</p>
      {deliveryLoading&&<p role="status" className="text-sm">Loading ad activity...</p>}
      {deliveryError&&<p role="alert" className="text-sm">Unable to load ad activity: {deliveryError.message}</p>}
      {!deliveryError&&commercialConsole?.totals && <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
        {[
          ["Sponsors", commercialConsole.totals.sponsors || 0, Users],
          ["Live campaigns", commercialConsole.totals.live_campaigns || 0, Megaphone],
          ["Viewable ad impressions", commercialConsole.totals.impressions || 0, Eye],
          ["Ad clicks", commercialConsole.totals.clicks || 0, MousePointerClick],
          ["Ad sessions", commercialConsole.totals.unique_sessions || 0, Users],
        ].map(([label,value,Icon]) => <div key={label} className="rounded-xl border border-border bg-background/60 p-3"><div className="flex items-center justify-between"><p className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">{label}</p><Icon className="h-3.5 w-3.5 text-primary"/></div><p className="mt-1 font-heading text-xl">{Number(value).toLocaleString()}</p></div>)}
      </div>}

      {isLoading ? <p className="text-sm text-muted-foreground">Loading campaigns...</p> : campaigns.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">No commercial campaign has been created for this competition yet.</div>
      ) : (
        <div className="space-y-2">
          {campaigns.map(c => <CampaignRow key={c.id} campaign={c} onEdit={() => setEditingCampaign(c.id)} onStatus={(status) => statusMutation.mutate({ id: c.id, status })} onPayment={() => setPaymentCampaign(c)}/>) }
        </div>
      )}

      {editingCampaign && <CampaignEditor campaignId={editingCampaign} onClose={()=>setEditingCampaign(null)} onSaved={refresh}/>}
      {open && <CampaignForm tournament={tournament} onClose={() => setOpen(false)} onSaved={() => { setOpen(false); refresh(); }} />}
      {paymentCampaign && <PaymentDialog campaign={paymentCampaign} onClose={() => setPaymentCampaign(null)} onSaved={() => { setPaymentCampaign(null); refresh(); }} />}
    </div>
  );
}

function CampaignRow({ campaign, onStatus, onPayment, onEdit }) {
  const sponsor = campaign.commercial_sponsors;
  const state = String(campaign.status || "draft").toLowerCase();
  const next = state === "draft" ? "submitted" : state === "submitted" ? "approved" : state === "approved" ? "live" : null;
  const deal = Array.isArray(campaign.commercial_deals) ? campaign.commercial_deals[0] : campaign.commercial_deals;
  return (
    <div className="rounded-xl border border-border bg-background/60 p-3"><div className="flex flex-col gap-3 md:flex-row md:items-center">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2"><p className="font-semibold text-sm">{campaign.name}</p><Badge variant="outline" className="capitalize">{state}</Badge><Badge variant="secondary">{TIERS.find(([v]) => v === campaign.sponsorship_tier)?.[1] || campaign.sponsorship_tier || "Sponsor"}</Badge></div>
        <p className="mt-1 text-xs text-muted-foreground">{sponsor?.brand_name || "Sponsor"} · Competition scope{campaign.season_id ? " · Season" : ""}{campaign.tournament_id ? " · Tournament" : ""}</p>{deal && <p className="mt-1 text-xs text-muted-foreground">Deal: ₦{(Number(deal.agreed_amount_minor ?? deal.quoted_amount_minor ?? 0)/100).toLocaleString()} · <span className="capitalize">{String(deal.payment_status||"unpaid").replaceAll("_"," ")}</span> · Contract {deal.contract_status||"draft"}</p>}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={onEdit}>Edit campaign</Button>
        {deal && <Button size="sm" variant="outline" onClick={onPayment} className="gap-1"><CreditCard className="h-3.5 w-3.5"/>Record payment</Button>}
        {next && <Button size="sm" variant="outline" onClick={() => onStatus(next)} className="gap-1">{next === "submitted" ? <Send className="h-3.5 w-3.5"/> : next === "approved" ? <CheckCircle2 className="h-3.5 w-3.5"/> : <Play className="h-3.5 w-3.5"/>}{next === "submitted" ? "Submit" : next === "approved" ? "Approve" : "Go live"}</Button>}
        {state === "live" && <Button size="sm" variant="outline" onClick={() => onStatus("paused")} className="gap-1"><Pause className="h-3.5 w-3.5"/>Pause</Button>}
        {state === "paused" && <Button size="sm" variant="outline" onClick={() => onStatus("live")} className="gap-1"><Play className="h-3.5 w-3.5"/>Resume</Button>}
        {!["completed"].includes(state) && <Button size="sm" variant="ghost" onClick={() => onStatus("completed")}>Complete</Button>}
      </div></div><CreativeReviewQueue campaignId={campaign.id}/>
    </div>
  );
}

function CreativeReviewQueue({campaignId}){
  const qc=useQueryClient();const [busy,setBusy]=useState('');
  const {data:reviews=[]}=useQuery({queryKey:['organizer-creative-reviews',campaignId],queryFn:async()=>{const {data,error}=await skor.supabase.rpc('get_my_organizer_creative_reviews',{p_campaign_id:campaignId});if(error)throw error;return data||[];}});
  async function decide(id,approve){setBusy(id);try{const {error}=await skor.supabase.rpc('review_sponsor_banner',{p_submission_id:id,p_approve:approve,p_reason:approve?null:'Please revise the banner for this placement.'});if(error)throw error;toast.success(approve?'Sponsor banner approved for this placement.':'Banner returned to sponsor.');qc.invalidateQueries({queryKey:['organizer-creative-reviews',campaignId]});qc.invalidateQueries({queryKey:['commercial-slot-v1']});}catch(e){toast.error(e.message||'Review could not be saved.');}finally{setBusy('');}}
  if(!reviews.length)return null;
  return <div className="mt-3 space-y-3 border-t pt-3"><p className="text-xs font-bold uppercase tracking-wider">Sponsor banners awaiting approval</p>{reviews.map(r=><div key={r.id} className="grid gap-3 rounded-lg border bg-card p-3 sm:grid-cols-[160px_1fr]"><img src={r.image_url} alt={r.alt_text||'Submitted sponsor banner'} className="max-h-32 w-full rounded border object-contain"/><div><p className="text-sm font-semibold">{r.placement_name}</p><p className="text-xs text-muted-foreground">{r.width} × {r.height} px · {r.destination_url||'No destination'}</p><p className="mt-1 text-xs text-muted-foreground">Approve to replace the current image in this placement only.</p><div className="mt-3 flex gap-2"><Button size="sm" variant="outline" disabled={!!busy} onClick={()=>decide(r.id,false)}>Request changes</Button><Button size="sm" disabled={!!busy} onClick={()=>decide(r.id,true)}>Approve banner</Button></div></div></div>)}</div>;
}

function PaymentDialog({ campaign, onClose, onSaved }) {
  const [saving,setSaving]=useState(false);
  const [form,setForm]=useState({amount:"",method:"bank_transfer",reference:"",paid_at:new Date().toISOString().slice(0,16),notes:""});
  const {data:statement,isLoading}=useQuery({queryKey:["commercial-financial-statement",campaign.id],queryFn:async()=>{const {data,error}=await skor.supabase.rpc("get_commercial_financial_statement",{p_campaign_id:campaign.id});if(error)throw error;return data;}});
  const money=v=>`₦${(Number(v||0)/100).toLocaleString()}`;
  const save=async()=>{if(!form.amount||Number(form.amount)<=0)return toast.error("Enter a payment amount");setSaving(true);try{const {error}=await skor.supabase.rpc("record_commercial_payment",{p_campaign_id:campaign.id,p_amount_minor:Math.round(Number(form.amount)*100),p_payment_method:form.method,p_reference:clean(form.reference),p_paid_at:form.paid_at?new Date(form.paid_at).toISOString():new Date().toISOString(),p_notes:clean(form.notes)});if(error)throw error;toast.success("Payment recorded");onSaved();}catch(e){toast.error(e.message||"Payment could not be recorded");}finally{setSaving(false);}};
  return <Dialog open onOpenChange={onClose}><DialogContent className="max-w-lg"><DialogHeader><DialogTitle className="font-heading text-xl">Record sponsor payment</DialogTitle></DialogHeader>{isLoading?<p className="text-sm text-muted-foreground">Loading deal...</p>:<div className="space-y-4"><div className="grid grid-cols-3 gap-2">{[["Agreed",statement?.agreed_amount_minor??statement?.quoted_amount_minor],["Paid",statement?.amount_paid_minor],["Balance",statement?.balance_minor]].map(([l,v])=><div key={l} className="rounded-xl bg-secondary/50 p-3"><p className="text-[10px] uppercase text-muted-foreground">{l}</p><p className="font-heading text-lg">{money(v)}</p></div>)}</div><div className="grid gap-3 sm:grid-cols-2"><Field label="Amount (NGN)"><Input type="number" min="1" value={form.amount} onChange={e=>setForm({...form,amount:e.target.value})}/></Field><Field label="Method"><Select value={form.method} onValueChange={method=>setForm({...form,method})}><SelectTrigger><SelectValue/></SelectTrigger><SelectContent>{["bank_transfer","card","cash","cheque","other"].map(v=><SelectItem key={v} value={v}>{v.replaceAll("_"," ")}</SelectItem>)}</SelectContent></Select></Field></div><Field label="Reference"><Input value={form.reference} onChange={e=>setForm({...form,reference:e.target.value})} placeholder="Bank reference / receipt no."/></Field><Field label="Paid at"><Input type="datetime-local" value={form.paid_at} onChange={e=>setForm({...form,paid_at:e.target.value})}/></Field><Field label="Notes"><Input value={form.notes} onChange={e=>setForm({...form,notes:e.target.value})}/></Field>{statement?.payments?.length>0&&<div><p className="mb-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">Payment history</p><div className="max-h-40 space-y-2 overflow-y-auto">{statement.payments.map(x=><div key={x.id} className="flex items-center justify-between rounded-lg border p-2 text-xs"><span>{new Date(x.paid_at).toLocaleDateString()} · {String(x.payment_method||"payment").replaceAll("_"," ")}</span><span className="font-semibold">{money(x.amount_minor)}</span></div>)}</div></div>}<div className="flex gap-2"><Button variant="outline" className="flex-1" onClick={onClose}>Cancel</Button><Button className="flex-1 gap-1" disabled={saving} onClick={save}><Receipt className="h-4 w-4"/>{saving?"Recording...":"Record payment"}</Button></div></div>}</DialogContent></Dialog>;
}

function CampaignForm({ tournament, onClose, onSaved }) {
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [selectedPlacements, setSelectedPlacements] = useState([]);
  const [form, setForm] = useState({ brand_name: "", campaign_name: "", tier: "associate", starts_at: "", ends_at: "", destination_url: "", cta_label: "Learn more", creative_url: "", creative_name: "Main banner", sponsor_email: "", scope: tournament?.season_id ? "season" : "competition", quoted_amount: "", agreed_amount: "", payment_due_at: "", contract_status: "draft", invoice_number: "" });
  const competitionId = tournament?.competition_id;
  const seasonId = tournament?.season_id || null;
  const tournamentId = tournament?.id || null;
  const allowedScopes = useMemo(() => ["competition", ...(seasonId ? ["season"] : []), ...(tournamentId ? ["tournament"] : [])], [seasonId, tournamentId]);
  const { data: packages = [] } = useQuery({ queryKey: ["commercial-packages-organizer-v1"], queryFn: async () => { const { data, error } = await skor.supabase.from("commercial_packages").select("*").eq("is_active", true).eq("organizer_available", true); if (error) throw error; return data || []; } });
  const { data: inventory = [] } = useQuery({ queryKey: ["commercial-placement-inventory-v1"], queryFn: async () => { const { data, error } = await skor.supabase.from("commercial_placements").select("*").order("surface").order("name"); if (error) throw error; return data || []; } });
  const entitledInventory = useMemo(() => inventory.filter(p => (TIER_WEIGHT[form.tier] || 0) >= (TIER_WEIGHT[p.min_sponsorship_tier || "associate"] || 1) && p.inventory_class !== "platform_only" && p.organizer_sellable !== false), [inventory, form.tier]);
  const availabilityContext = useMemo(() => ({
    competition: competitionId || null,
    season: form.scope === "season" ? seasonId : null,
    tournament: form.scope === "tournament" ? tournamentId : null,
    starts: form.starts_at ? new Date(form.starts_at).toISOString() : null,
    ends: form.ends_at ? new Date(form.ends_at).toISOString() : null,
  }), [competitionId, seasonId, tournamentId, form.scope, form.starts_at, form.ends_at]);
  const { data: availability = [], isFetching: checkingAvailability } = useQuery({
    queryKey: ["commercial-inventory-availability-v1", availabilityContext],
    enabled: !!competitionId && !!availabilityContext.starts && !!availabilityContext.ends,
    queryFn: async () => {
      const { data, error } = await skor.supabase.rpc("get_commercial_inventory_availability", {
        p_competition_id: availabilityContext.competition, p_season_id: availabilityContext.season, p_tournament_id: availabilityContext.tournament,
        p_stage_id: null, p_match_id: null, p_starts_at: availabilityContext.starts, p_ends_at: availabilityContext.ends,
      });
      if (error) throw error; return data || [];
    },
  });
  const availabilityByPlacement = useMemo(() => Object.fromEntries((availability || []).map(a => [a.placement_id, a])), [availability]);

  const upload = async (e) => {
    const file = e.target.files?.[0]; if (!file) return;
    setUploading(true);
    try { const { file_url } = await skor.integrations.Core.UploadFile({ file }); setForm(f => ({ ...f, creative_url: file_url })); }
    catch (e) { toast.error(e.message || "Creative upload failed"); }
    finally { setUploading(false); }
  };

  const save = async () => {
    if (!form.brand_name.trim() || !form.campaign_name.trim()) return toast.error("Sponsor and campaign name are required");
    if (form.sponsor_email && !form.sponsor_email.includes("@")) return toast.error("Enter a valid sponsor portal email");
    if (form.destination_url && !form.destination_url.startsWith("https://")) return toast.error("Destination URL must start with https://");
    if (selectedPlacements.length && (!form.starts_at || !form.ends_at)) return toast.error("Start and end dates are required when booking sponsor inventory");
    if (form.starts_at && form.ends_at && new Date(form.ends_at) <= new Date(form.starts_at)) return toast.error("Campaign end must be after its start");
    const unavailable = selectedPlacements.find(id => availabilityByPlacement[id] && !availabilityByPlacement[id].is_available);
    if (unavailable) return toast.error("One of the selected sponsor slots is no longer available for these dates");
    setSaving(true);
    try {
      const { data: userData } = await skor.supabase.auth.getUser();
      const uid = userData?.user?.id || null;
      const slug = `${slugify(form.brand_name)}-${Date.now().toString(36)}`;
      const { data: sponsor, error: sponsorError } = await skor.supabase.from("commercial_sponsors").insert({ brand_name: form.brand_name.trim(), slug, website_url: clean(form.destination_url), status: "active", created_by: uid }).select().single();
      if (sponsorError) throw sponsorError;
      if (form.sponsor_email.trim()) {
        const { error: accessError } = await skor.supabase.from("commercial_sponsor_users").insert({ sponsor_id: sponsor.id, email: form.sponsor_email.trim().toLowerCase(), role: "manager", status: "invited", invited_by: uid });
        if (accessError) throw accessError;
      }
      const payload = { sponsor_id: sponsor.id, name: form.campaign_name.trim(), campaign_type: "sponsorship", sponsorship_tier: form.tier, starts_at: clean(form.starts_at ? new Date(form.starts_at).toISOString() : null), ends_at: clean(form.ends_at ? new Date(form.ends_at).toISOString() : null), status: "draft", approval_status: "draft", competition_id: competitionId, season_id: form.scope === "season" ? seasonId : null, tournament_id: form.scope === "tournament" ? tournamentId : null, created_by: uid };
      const { data: campaign, error: campaignError } = await skor.supabase.from("commercial_campaigns").insert(payload).select().single();
      if (campaignError) throw campaignError.code === '42501' || /permission|row.level.security/i.test(campaignError.message || '') ? new Error('This account does not have sponsorship management access for this competition. Ask the competition owner to grant access.') : campaignError;
      if (form.quoted_amount || form.agreed_amount || form.payment_due_at || form.invoice_number) {
        const { error: dealError } = await skor.supabase.from("commercial_deals").insert({ campaign_id: campaign.id, quoted_amount_minor: form.quoted_amount ? Math.round(Number(form.quoted_amount)*100) : null, agreed_amount_minor: form.agreed_amount ? Math.round(Number(form.agreed_amount)*100) : null, currency: "NGN", payment_due_at: form.payment_due_at ? new Date(form.payment_due_at).toISOString() : null, contract_status: form.contract_status, contract_start_date: form.starts_at ? form.starts_at.slice(0,10) : null, contract_end_date: form.ends_at ? form.ends_at.slice(0,10) : null, invoice_number: clean(form.invoice_number), invoice_issued_at: form.invoice_number ? new Date().toISOString() : null, created_by: uid });
        if (dealError) throw dealError;
      }
      const scopeId = form.scope === "competition" ? competitionId : form.scope === "season" ? seasonId : tournamentId;
      const { error: scopeError } = await skor.supabase.from("commercial_campaign_scopes").insert({ campaign_id: campaign.id, scope_type: form.scope, scope_id: scopeId });
      if (scopeError) throw scopeError;
      let creative = null;
      if (form.creative_url) {
        const { data: createdCreative, error: creativeError } = await skor.supabase.from("commercial_creatives").insert({ campaign_id: campaign.id, name: form.creative_name || "Main banner", creative_type: "image", destination_url: clean(form.destination_url), cta_label: clean(form.cta_label), status: "draft", metadata: { creative_url: form.creative_url } }).select().single();
        if (creativeError) throw creativeError; creative = createdCreative;
      }
      if (selectedPlacements.length) {
        const rows = selectedPlacements.map(placementId => { const placement = inventory.find(p => p.id === placementId); return ({ campaign_id: campaign.id, placement_id: placementId, creative_id: creative?.id||null, sponsorship_level: form.tier, status: "booked", booking_status: "confirmed", competition_id: competitionId, season_id: form.scope === "season" ? seasonId : null, tournament_id: form.scope === "tournament" ? tournamentId : null, starts_at: payload.starts_at, ends_at: payload.ends_at, booked_price_minor: placement?.guide_price_minor ?? placement?.base_price_minor ?? null }); });
        const { error: assignmentError } = await skor.supabase.from("commercial_campaign_placements").insert(rows);
        if (assignmentError) throw assignmentError;
      }
      toast.success("Competition-scoped campaign created"); onSaved();
    } catch (e) { toast.error(e.message || "Campaign could not be created"); }
    finally { setSaving(false); }
  };

  return <Dialog open onOpenChange={onClose}><DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto"><DialogHeader><DialogTitle className="font-heading text-xl">New sponsor campaign</DialogTitle></DialogHeader><div className="space-y-4">
    <div className="grid gap-3 sm:grid-cols-2"><Field label="Sponsor / brand"><Input value={form.brand_name} onChange={e=>setForm({...form,brand_name:e.target.value})} placeholder="Pepsi Nigeria"/></Field><Field label="Campaign name"><Input value={form.campaign_name} onChange={e=>setForm({...form,campaign_name:e.target.value})} placeholder="Season 6 partnership"/></Field></div>
    <Field label="Sponsor portal email"><Input type="email" value={form.sponsor_email} onChange={e=>setForm({...form,sponsor_email:e.target.value})} placeholder="marketing@brand.com"/><p className="mt-1 text-[11px] text-muted-foreground">This email can sign in to the Sponsor Portal and see only this brand's campaigns and verified delivery analytics.</p></Field>
    <div className="grid gap-3 sm:grid-cols-2"><Field label="Sponsorship tier">{packages.find(p=>p.sponsorship_tier===form.tier)?.price_minor!=null && <p className="text-xs text-muted-foreground">SKOR guide package price: ₦{(Number(packages.find(p=>p.sponsorship_tier===form.tier).price_minor)/100).toLocaleString()}</p>}<Select value={form.tier} onValueChange={tier=>setForm({...form,tier})}><SelectTrigger><SelectValue/></SelectTrigger><SelectContent>{TIERS.map(([v,l])=><SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent></Select></Field><Field label="Commercial scope"><Select value={form.scope} onValueChange={scope=>setForm({...form,scope})}><SelectTrigger><SelectValue/></SelectTrigger><SelectContent>{allowedScopes.map(v=><SelectItem key={v} value={v} className="capitalize">{v}</SelectItem>)}</SelectContent></Select></Field></div>
    <div className="rounded-xl bg-secondary/50 p-3 text-xs text-muted-foreground">This organizer campaign is locked to <span className="font-semibold text-foreground">{tournament?.competition_name || "this competition"}</span>. It cannot serve inside another competition or platform-wide inventory.</div>
    <div className="grid gap-3 sm:grid-cols-2"><Field label="Starts"><Input type="datetime-local" value={form.starts_at} onChange={e=>setForm({...form,starts_at:e.target.value})}/></Field><Field label="Ends"><Input type="datetime-local" value={form.ends_at} onChange={e=>setForm({...form,ends_at:e.target.value})}/></Field></div>
    <div className="rounded-xl border border-border p-3 space-y-3"><p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Commercial deal</p><div className="grid gap-3 sm:grid-cols-2"><Field label="Quoted amount (NGN)"><Input type="number" min="0" value={form.quoted_amount} onChange={e=>setForm({...form,quoted_amount:e.target.value})} placeholder="500000"/></Field><Field label="Agreed amount (NGN)"><Input type="number" min="0" value={form.agreed_amount} onChange={e=>setForm({...form,agreed_amount:e.target.value})} placeholder="450000"/></Field></div><div className="grid gap-3 sm:grid-cols-2"><Field label="Payment due"><Input type="datetime-local" value={form.payment_due_at} onChange={e=>setForm({...form,payment_due_at:e.target.value})}/></Field><Field label="Invoice number"><Input value={form.invoice_number} onChange={e=>setForm({...form,invoice_number:e.target.value})} placeholder="SKOR-INV-001"/></Field></div><Field label="Contract status"><Select value={form.contract_status} onValueChange={contract_status=>setForm({...form,contract_status})}><SelectTrigger><SelectValue/></SelectTrigger><SelectContent>{["draft","sent","signed","active"].map(v=><SelectItem key={v} value={v} className="capitalize">{v}</SelectItem>)}</SelectContent></Select></Field></div>
    <Field label="Destination URL"><Input value={form.destination_url} onChange={e=>setForm({...form,destination_url:e.target.value})} placeholder="https://brand.com/campaign"/></Field>
    <div className="grid gap-3 sm:grid-cols-2"><Field label="CTA"><Input value={form.cta_label} onChange={e=>setForm({...form,cta_label:e.target.value})}/></Field><Field label="Creative name"><Input value={form.creative_name} onChange={e=>setForm({...form,creative_name:e.target.value})}/></Field></div>
    <Field label="Campaign creative"><label className="block cursor-pointer rounded-xl border border-dashed border-border p-4 text-center text-xs text-muted-foreground hover:border-primary/50"><Upload className="mx-auto mb-2 h-4 w-4"/>{uploading ? "Uploading..." : form.creative_url ? "Creative uploaded. Click to replace." : "Upload image creative"}<input type="file" accept="image/*" className="hidden" onChange={upload}/></label></Field>
    <Field label="Sponsor inventory"><div className="mb-2 flex items-center justify-between text-[11px] text-muted-foreground"><span>{form.starts_at && form.ends_at ? "Availability is checked for the selected scope and dates." : "Choose campaign start and end dates to check availability."}</span>{checkingAvailability && <span>Checking...</span>}</div><div className="max-h-56 space-y-2 overflow-y-auto rounded-xl border border-border p-3">{entitledInventory.length ? entitledInventory.map(p => { const a=availabilityByPlacement[p.id]; const dateReady=!!form.starts_at&&!!form.ends_at; const unavailable=dateReady&&a&&!a.is_available; const capacity=a?.available_capacity; return <label key={p.id} className={`flex items-start gap-2 rounded-lg p-1.5 text-xs ${unavailable ? "cursor-not-allowed opacity-50" : "cursor-pointer"}`}><input type="checkbox" className="mt-0.5" disabled={unavailable} checked={selectedPlacements.includes(p.id)} onChange={e=>setSelectedPlacements(v=>e.target.checked?[...v,p.id]:v.filter(x=>x!==p.id))}/><span className="min-w-0 flex-1"><span className="flex flex-wrap items-center gap-2"><span className="font-semibold text-foreground">{p.name}</span>{dateReady&&a&&<Badge variant={a.is_available?"secondary":"destructive"} className="text-[9px]">{a.is_available ? (p.rotation_mode==="exclusive" ? "Available" : `${capacity} slot${Number(capacity)===1?"":"s"} left`) : "Booked"}</Badge>}</span><span className="block text-muted-foreground">{p.surface || p.scope_type} · desktop {p.desktop_width} × {p.desktop_height} px · mobile {p.mobile_width} × {p.mobile_height} px · minimum {String(p.min_sponsorship_tier || "associate").replaceAll("_"," ")} · {p.rotation_mode || "weighted"}{(p.guide_price_minor ?? p.base_price_minor) ? ` · guide ₦${(Number(p.guide_price_minor ?? p.base_price_minor)/100).toLocaleString()}` : ""}</span></span></label>}) : <p className="text-muted-foreground">No inventory is available for this tier.</p>}</div></Field>
    <div className="flex gap-2"><Button variant="outline" onClick={onClose} className="flex-1">Cancel</Button><Button onClick={save} disabled={saving||uploading} className="flex-1">{saving ? "Creating..." : "Create draft"}</Button></div>
  </div></DialogContent></Dialog>;
}

function Field({ label, children }) { return <div><label className="mb-1 block text-xs font-bold uppercase tracking-wider text-muted-foreground">{label}</label>{children}</div>; }
