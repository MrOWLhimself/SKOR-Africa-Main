import React,{useState} from 'react';
import {useAuth} from '@/lib/AuthContext';
export default function WaugOfflineDraft({event,value,onRestore}){
 const {user}=useAuth(),[message,setMessage]=useState('');
 const key=user?.id?`waug-result-draft:${user.id}:${event.id}`:null;
 const save=()=>{try{const raw=JSON.stringify({version:1,revision:event.result_revision,saved_at:new Date().toISOString(),value});if(raw.length>500000)throw new Error('Draft too large');sessionStorage.setItem(key,raw);setMessage('Draft saved in this browser tab. It has not been submitted or published.');}catch{setMessage('This browser could not keep the draft. Keep the page open and retry when connected.');}};
 const restore=()=>{try{const raw=JSON.parse(sessionStorage.getItem(key)||'null');if(!raw){setMessage('No saved draft in this tab.');return;}if(raw.version!==1||raw.revision!==event.result_revision){setMessage('The event changed since this draft was saved. Compare the latest official sheet and re-enter the correction.');return;}onRestore(raw.value);setMessage('Draft restored for review. Save to the server when connected.');}catch{setMessage('The saved draft could not be restored.');}};
 const clear=()=>{try{sessionStorage.removeItem(key);setMessage('Tab draft removed.');}catch{setMessage('The browser draft could not be removed.');}};
 if(!key)return null;
 return <section className="mt-4 rounded-xl border p-4"><h3 className="font-bold">Connection fallback</h3><p className="mt-2 text-xs leading-5">Keep a draft in this tab while the connection is unreliable. It is cleared at sign-out and never submitted automatically. Review the latest event revision before saving.</p><div className="mt-3 flex flex-wrap gap-4"><button type="button" className="min-h-11 text-sm underline" onClick={save}>Keep tab draft</button><button type="button" className="min-h-11 text-sm underline" onClick={restore}>Restore tab draft</button><button type="button" className="min-h-11 text-sm underline" onClick={clear}>Remove tab draft</button></div>{message&&<p role="status" className="mt-2 text-xs">{message}</p>}</section>;
}
