import React,{useState}from"react";
import{Instagram,Mail,MessageCircle,Send,Trophy,UserRound,Wrench}from"lucide-react";
import{SportStaticPage}from"@/components/static/SportStaticPage";
import{submitContactForm}from"@/lib/contactV44";
import{AfricaCountrySelect}from"@/components/africa/AfricaInputs";
import{usePageMeta}from"@/hooks/usePageMeta";

const items=[
 {icon:Trophy,title:"Competition & organiser support",text:"Competition setup, sport engines, fixtures, results, registration, accreditation and event operations."},
 {icon:UserRound,title:"Player & club support",text:"SKOR ID, player claims, club and academy data, external records, websites, trials and profile corrections."},
 {icon:Wrench,title:"Technical support",text:"Account access, broken pages, integrations, media storage or anything that is not working as expected."},
];
const SUBJECTS=["Competition partnership","Club or academy onboarding","Media and newsroom","Sponsorship or commercial partnership","Technical support","API and data access","Widgets for my website","Ballers Stars","Ballers Elite"];
const initial={name:"",email:"",phone:"",country_code:"",organisation:"",subject:"General enquiry",message:"",website:""};

export default function Contact(){
 usePageMeta({title:"Contact SKOR Africa | Support & Partnerships",description:"Contact SKOR Africa for competition technology, clubs, athletes, partnerships, media or technical support.",url:"https://skor.africa/contact"});
 const[form,setForm]=useState(()=>{const q=typeof window!=="undefined"?new URLSearchParams(window.location.search).get("subject"):"";return SUBJECTS.includes(q)?{...initial,subject:q}:initial;}),[busy,setBusy]=useState(false),[status,setStatus]=useState("");
 const set=(k,v)=>setForm(f=>({...f,[k]:v}));
 const submit=async e=>{e.preventDefault();setStatus("");if(form.website)return;setBusy(true);try{await submitContactForm(form);setForm(initial);setStatus("Your message has been received. The SKOR Africa team has been notified.")}catch(err){setStatus(err?.message||"Your message could not be sent. Please try again.")}finally{setBusy(false)}};
 const field="w-full rounded-xl border border-white/10 bg-white/[.035] px-4 py-3 text-sm text-white outline-none placeholder:text-white/25 focus:border-[#BFFE00]/35";
 return <SportStaticPage eyebrow="CONTACT SKOR AFRICA" title="Talk to the team." intro="Support, partnerships, club onboarding, competition infrastructure and media enquiries can all start here.">
  <div className="space-y-12">
   <div className="grid gap-4 md:grid-cols-3">{items.map(({icon:Icon,title,text})=><div key={title} className="rounded-2xl border border-white/10 bg-white/[.02] p-6"><Icon className="mb-5 h-6 w-6 text-[#BFFE00]"/><h2 className="font-heading text-2xl uppercase tracking-wide">{title}</h2><p className="mt-3 text-sm leading-6 text-white/55">{text}</p></div>)}</div>
   <div className="grid gap-10 border-t border-white/8 pt-12 lg:grid-cols-[.72fr_1.28fr]">
    <div><p className="text-[11px] font-black uppercase tracking-[0.2em] text-[#BFFE00]">DIRECT CONTACT</p><h2 className="mt-3 font-heading text-4xl uppercase">@skor.africa</h2><p className="mt-5 text-sm leading-7 text-white/55">Complete the form and the enquiry is delivered to the SKOR Africa contact and support inboxes. A copy is also retained in the platform support record for follow-up.</p><div className="mt-6 space-y-3 text-sm text-white/45"><div className="flex items-center gap-3"><Mail className="h-4 w-4 text-[#BFFE00]"/><span>skorafrica.app@gmail.com</span></div></div><div className="mt-6 rounded-xl border border-white/10 p-4 text-sm leading-6 text-white/55"><p className="font-bold text-white">Newsroom: story tips and corrections</p><p className="mt-1">Email skorafrica.app@gmail.com with the story link, or use <a href="/report-error" className="text-[#BFFE00]">Report an Error</a>. Read our <a href="/editorial-policy" className="text-[#BFFE00]">editorial standards</a>.</p></div><div className="mt-7 flex flex-wrap gap-3"><a href="https://instagram.com/skor.africa" target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-full border border-white/12 px-4 py-2.5 text-xs font-bold hover:border-[#BFFE00]/40"><Instagram className="h-4 w-4"/> Instagram</a><a href="https://whatsapp.com/channel/0029Vb8dT5O7T8be1i1YDk2I" target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-full bg-[#25D366] px-4 py-2.5 text-xs font-black text-black"><MessageCircle className="h-4 w-4"/> WhatsApp Channel</a></div></div>
    <form onSubmit={submit} className="rounded-[1.7rem] border border-white/10 bg-white/[.025] p-6 sm:p-7">
     <div className="grid gap-4 sm:grid-cols-2"><label className="text-xs text-white/45">Name *<input required value={form.name} onChange={e=>set("name",e.target.value)} className={`mt-1 ${field}`} placeholder="Your name"/></label><label className="text-xs text-white/45">Email *<input required type="email" value={form.email} onChange={e=>set("email",e.target.value)} className={`mt-1 ${field}`} placeholder="you@example.com"/></label><label className="text-xs text-white/45">Phone / WhatsApp<input value={form.phone} onChange={e=>set("phone",e.target.value)} className={`mt-1 ${field}`} placeholder="+country code + number"/></label><AfricaCountrySelect value={form.country_code} onChange={code=>set("country_code",code)} className="border-white/10 bg-[#101611] text-white"/></div>
     <label className="mt-4 block text-xs text-white/45">Organisation<input value={form.organisation} onChange={e=>set("organisation",e.target.value)} className={`mt-1 ${field}`} placeholder="Club, academy, league, federation, company or institution"/></label>
     <label className="mt-4 block text-xs text-white/45">What can we help with?<select value={form.subject} onChange={e=>set("subject",e.target.value)} className={`mt-1 ${field} bg-[#101611]`}><option>General enquiry</option><option>Competition partnership</option><option>Club or academy onboarding</option><option>Player or SKOR ID support</option><option>Media and newsroom</option><option>Sponsorship or commercial partnership</option><option>Technical support</option><option>API and data access</option><option>Widgets for my website</option><option>Ballers Stars</option><option>Ballers Elite</option><option>Data correction</option><option>Other</option></select></label>
     <label className="mt-4 block text-xs text-white/45">Message *<textarea required minLength={10} maxLength={5000} rows={7} value={form.message} onChange={e=>set("message",e.target.value)} className={`mt-1 resize-y ${field}`} placeholder="Tell us what you need..."/></label>
     <input tabIndex="-1" autoComplete="off" aria-hidden="true" value={form.website} onChange={e=>set("website",e.target.value)} className="hidden"/>
     {status&&<div className="mt-4 rounded-xl border border-white/10 bg-white/[.035] p-4 text-sm text-white/65">{status}</div>}
     <button disabled={busy} className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#BFFE00] px-5 py-3.5 text-sm font-black text-black disabled:opacity-50"><Send className="h-4 w-4"/>{busy?"Sending...":"Send message"}</button>
     <p className="mt-3 text-[10px] leading-5 text-white/30">Do not include passwords, card details or sensitive identity documents in this form.</p>
    </form>
   </div>
  </div>
 </SportStaticPage>
}
