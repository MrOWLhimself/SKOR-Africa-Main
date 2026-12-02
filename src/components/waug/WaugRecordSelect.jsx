import {useAuth} from '@/lib/AuthContext';
import React,{createContext,useContext,useEffect,useId,useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {waugService as api} from '@/services/waugService';
import {waugName} from '@/lib/waugAdminForms';
export const WaugScopeContext=createContext(null);
export default function WaugRecordSelect({entity,title,value,onChange,required=false,options=[],scope}){
 const {user}=useAuth();
 const contextScope=useContext(WaugScopeContext),sport=scope===undefined?contextScope:scope;
 const id=useId(),[search,setSearch]=useState(''),[term,setTerm]=useState('');
 useEffect(()=>{const timer=setTimeout(()=>setTerm(search.trim()),300);return()=>clearTimeout(timer);},[search]);
 const query=useQuery({queryKey:['waug-select',user?.id,entity,sport,term],queryFn:()=>api.search(entity,sport,0,term),enabled:term.length>=(entity==='accounts'?3:2),staleTime:15000,retry:1});
 const selected=useQuery({queryKey:['waug-selected',user?.id,entity,sport,value],queryFn:()=>api.search(entity,sport,0,'',value),enabled:!!value&&!options.some(o=>o.id===value),staleTime:60000,retry:1});
 const found=term.length>=(entity==='accounts'?3:2)?query.data?.rows||[]:options;
 const selectedRow=options.find(o=>o.id===value)||selected.data?.rows?.find(o=>o.id===value);
 const rows=selectedRow&&!found.some(o=>o.id===value)?[selectedRow,...found]:found;
 return <fieldset className="space-y-2"><legend className="text-xs font-bold text-slate-600">{title}</legend><label htmlFor={id+'-search'} className="sr-only">Search {title}</label><input id={id+'-search'} value={search} onChange={e=>setSearch(e.target.value)} placeholder={entity==='accounts'?'Enter the exact SKOR account email or user ID':'Search all records by name or ID'} className="min-h-11 w-full rounded-xl border border-slate-300 px-3 py-2 text-base focus-visible:ring-2 focus-visible:ring-blue-800"/><label htmlFor={id+'-select'} className="sr-only">{title}</label><select id={id+'-select'} required={required} value={String(value||'')} onChange={e=>onChange(e.target.value)} className="min-h-11 w-full rounded-xl border border-slate-300 px-3 py-2 text-base focus-visible:ring-2 focus-visible:ring-blue-800"><option value="">Select</option>{value&&!selectedRow&&!rows.some(o=>o.id===value)&&<option value={value}>{value}</option>}{rows.map(o=><option key={o.id} value={o.id}>{waugName(o)}{o.email?` (${o.email})`:''}</option>)}</select>{query.isFetching&&<p role="status" className="text-xs text-slate-500">Searching...</p>}{query.isError||selected.isError?<p role="alert" className="text-xs text-red-800">Search could not be loaded. <button type="button" className="min-h-11 underline" onClick={()=>{query.refetch();selected.refetch();}}>Retry</button></p>:term.length>=2&&!query.isFetching&&query.data&&!found.length?<p className="text-xs text-slate-500">No matching records.</p>:null}{query.data?.total>100&&<p className="text-xs text-slate-500">Showing 100 matches. Add more of the name to narrow your search.</p>}</fieldset>;
}
