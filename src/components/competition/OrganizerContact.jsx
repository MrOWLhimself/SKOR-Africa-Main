import React from 'react';
import {Phone, Mail, MessageCircle} from 'lucide-react';
import {organizerContact} from '@/lib/organizerContact';
export default function OrganizerContact({data, brand}) {
 const c = organizerContact(data);
 const actions = [[c.whatsappHref,'WhatsApp organizer',MessageCircle,c.whatsapp],[c.phoneHref,'Call organizer',Phone,c.phone],[c.emailHref,'Email organizer',Mail,c.email]].filter(a=>a[0]);
 return <div className="space-y-4">
  {data.organizer_name && <p className="font-bold">{data.organizer_name}</p>}
  {data.venue_name && <p>Venue: {data.venue_name}</p>}
  {(data.location_city || data.location_state) && <p>Location: {[data.location_city,data.location_state].filter(Boolean).join(', ')}</p>}
  <div className="grid gap-3 sm:grid-cols-2">{actions.map(([href,label,Icon,value])=><a key={label} href={href} target={href.startsWith('https:')?'_blank':undefined} rel={href.startsWith('https:')?'noopener noreferrer':undefined} className="rounded-xl border border-current/20 p-4 flex items-start gap-3" style={{color:brand}}><Icon className="h-5 w-5 shrink-0"/><span className="min-w-0"><span className="block font-bold">{label}</span><span className="block text-xs mt-1 break-all">{value}</span></span></a>)}</div>
  {c.notes && <p className="whitespace-pre-line">{c.notes}</p>}
  {!actions.length && <p>Organizer contact details have not been published.</p>}
 </div>;
}
