import EditCompetitionPlayer from '@/components/team/EditCompetitionPlayer';
import React, { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { skor } from '@/api/skorClient';
import { useAuth } from '@/lib/AuthContext';
import { POSITIONS } from '@/lib/constants';
import { Button } from '@/components/ui/button';
import { Upload, CheckCircle2 } from 'lucide-react';
import GuardianConsentFields from '@/components/team/GuardianConsentFields';
import { EMPTY_GUARDIAN } from '@/lib/guardianConsent';
import { completePlayerRegistration, saveRegistrationDraft, loadRegistrationDraft, clearRegistrationDraft, registrationIsOpen, validatePlayerRegistration, validateRegistrationPhoto, normalizeRegistrationEmail } from '@/lib/playerRegistration';

const EMPTY = { display_name:'',email:'',nickname:'',position:'',jersey_number:'',whatsapp:'',photo_url:'',...EMPTY_GUARDIAN,age_required:true };
export default function JoinTeam() {
  const params=new URLSearchParams(window.location.search);
  const teamId=params.get('team');
  const requestedTournament=params.get('tournament');
  const draftKey=`team:${teamId}`;
  const {user,isLoadingAuth}=useAuth();
  const qc=useQueryClient();
  const [form,setForm]=useState(EMPTY);
  const [photo,setPhoto]=useState(null);
  const [preview,setPreview]=useState('');
  const [step,setStep]=useState('form');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [result,setResult]=useState(null);
  const [draft,setDraft]=useState(null);
  const [draftReady,setDraftReady]=useState(false);
  const [code,setCode]=useState('');
  const [resendAt,setResendAt]=useState(0);
  const finishing=useRef(false);
  const fileRef=useRef();
  const update=(key,value)=>{setForm(previous=>({...previous,[key]:value}));setError('');};
  const {data:team,isLoading:teamLoading,error:teamError}=useQuery({queryKey:['join-team',teamId],queryFn:()=>skor.entities.Team.filter({id:teamId}).then(rows=>rows[0]),enabled:!!teamId});
  const {data:tournament,isLoading:tournamentLoading,error:tournamentError}=useQuery({queryKey:['join-tournament-t',team?.tournament_id],queryFn:()=>skor.entities.Tournament.filter({id:team.tournament_id}).then(rows=>rows[0]),enabled:!!team?.tournament_id});
  const {data:profiles=[],isLoading:profileLoading,error:profileError}=useQuery({queryKey:['join-own-profile',user?.id],queryFn:()=>skor.entities.PlayerProfile.filter({user_id:user.id}),enabled:!!user?.id});
  const profile=profiles[0];
  const {data: ownEntries=[]}=useQuery({queryKey:['own-competition-entry',teamId,user?.id],queryFn:()=>skor.entities.TournamentPlayer.filter({team_id:teamId,claimed_by_user_id:user.id}),enabled:!!teamId&&!!user?.id});
  const ownEntry=ownEntries[0];
  const open=registrationIsOpen(team,tournament);

  useEffect(()=>{let active=true;setDraftReady(false);loadRegistrationDraft(draftKey).then(saved=>{if(!active)return;if(saved){setDraft(saved);setForm({...EMPTY,...saved.form});setPhoto(saved.photo||null);if(saved.submitted&&!user)setStep('verify');}setDraftReady(true);}).catch(()=>{if(active)setDraftReady(true);});return()=>{active=false;};},[draftKey]);
  useEffect(()=>{if(!photo){setPreview('');return;}const url=URL.createObjectURL(photo);setPreview(url);return()=>URL.revokeObjectURL(url);},[photo]);
  useEffect(()=>{
    if(!user||!draftReady)return;
    setForm(previous=>({...previous,email:previous.email||user.email||'',display_name:previous.display_name||profile?.full_name||user.full_name||'',position:previous.position||profile?.primary_position||'',whatsapp:previous.whatsapp||profile?.whatsapp||profile?.phone_e164||'',photo_url:previous.photo_url||profile?.photo_url||''}));
  },[user?.id,profile?.id,draftReady]);

  async function finish(values=form,selectedPhoto=photo) {
    if(finishing.current)return;
    if(!user||normalizeRegistrationEmail(values.email)!==normalizeRegistrationEmail(user.email)){setError('Sign in with the email on this form to finish registration.');return;}
    finishing.current=true;setBusy(true);setError('');
    try {
      const data=await completePlayerRegistration({db:skor.supabase,team,form:values,photo:selectedPhoto,upload:file=>skor.integrations.Core.UploadFile({file})});
      setResult(data);setStep('success');setPhoto(null);
      await clearRegistrationDraft(draftKey).catch(()=>{});
      if(localStorage.getItem('skor_auth_next')?.startsWith('/join/team?'))localStorage.removeItem('skor_auth_next');
      await qc.invalidateQueries({predicate:query=>/player|profile|registration/i.test(String(query.queryKey[0]))});
    }catch(err){setError(err.message||'Registration could not be completed. Please try again.');setStep('form');}
    finally{finishing.current=false;setBusy(false);}
  }
  // Continue from the same saved form after email verification, including its photo.
  useEffect(()=>{
    if(!draftReady||!draft?.submitted||!user||!team||!tournament||profileLoading||profileError||finishing.current||step==='success')return;
    if(normalizeRegistrationEmail(draft.form.email)!==normalizeRegistrationEmail(user.email)){setError('This form belongs to another email. Sign in with that email, or start a new form.');setStep('form');return;}
    const newAccount=Date.parse(user.created_at||'')>=draft.createdAt-10000;
    if(!profile&&!newAccount){setStep('form');return;}
    void finish(draft.form,draft.photo);
  },[draftReady,draft?.submitted,user?.id,team?.id,tournament?.id,profileLoading,profile?.id]);

  async function requestAccess() {
    if(!open)throw new Error('Player registration is closed for this team.');
    validatePlayerRegistration(form);validateRegistrationPhoto(photo);
    const saved={form:{...form,email:normalizeRegistrationEmail(form.email)},photo,submitted:false,createdAt:draft?.createdAt||Date.now()};
    await saveRegistrationDraft(draftKey,saved);setDraft(saved);
    const next=`/join/team?${new URLSearchParams({team:team.id,tournament:team.tournament_id,resume:'1'})}`;
    // The supported callback URL also works when email redirect allowlists are narrow.
    const redirect=`${window.location.origin}/auth/callback`;
    localStorage.setItem('skor_auth_next',next);
    const {error:authError}=await skor.supabase.auth.signInWithOtp({email:saved.form.email,options:{shouldCreateUser:true,emailRedirectTo:redirect,data:{full_name:form.display_name.trim()}}});
    if(authError)throw authError;
    const pending={...saved,submitted:true};await saveRegistrationDraft(draftKey,pending);setDraft(pending);
    setStep('verify');setResendAt(Date.now()+60000);
  }
  async function submit(event) {
    event.preventDefault();setError('');
    if(profileError){setError('Your player profile could not load. Please retry before continuing.');return;}
    if(user){await finish();return;}
    setBusy(true);try{await requestAccess();}catch(err){setError(err.message||'Could not send your sign-in email. Your form is still here.');}finally{setBusy(false);}
  }
  async function verifyCode(event) {
    event.preventDefault();setBusy(true);setError('');
    try{const {error:verifyError}=await skor.supabase.auth.verifyOtp({email:normalizeRegistrationEmail(form.email),token:code.trim(),type:'email'});if(verifyError)throw verifyError;}catch(err){setError(err.message||'That code could not be verified.');}finally{setBusy(false);}
  }
  function choosePhoto(event) {
    const file=event.target.files?.[0];if(!file)return;
    try{validateRegistrationPhoto(file);setPhoto(file);setError('');}catch(err){setError(err.message);event.target.value='';}
  }

  if(!teamId||teamError||(!teamLoading&&!team))return <Page><p role="alert">This team link is invalid or unavailable.</p></Page>;
  if(teamLoading||tournamentLoading||isLoadingAuth||!draftReady)return <Page><p role="status">Loading player registration...</p></Page>;
  if(tournamentError||!tournament)return <Page><p role="alert">The tournament could not be loaded. Please refresh and try again.</p></Page>;
  if(requestedTournament&&requestedTournament!==team?.tournament_id)return <Page><p role="alert">This team does not belong to the tournament in this link.</p></Page>;
  if(ownEntry && step!=='success')return <Page><h1 className="font-heading text-3xl">Your competition entry</h1><p className="my-4">{ownEntry.display_name} · {team.name}</p><p className="mb-4 text-sm text-muted-foreground">You can edit your entry before the organiser approves the squad. Approved squads are locked.</p><EditCompetitionPlayer player={ownEntry} onChanged={()=>qc.invalidateQueries({queryKey:['own-competition-entry',teamId,user?.id]})}/></Page>;
  if(step==='success')return <Page><CheckCircle2 className="mb-4 h-10 w-10 text-primary"/><h1 className="font-heading text-3xl">{result?.already_registered?'You are already registered':'Player registration complete'}</h1><p className="mt-3 text-sm text-muted-foreground">Your player profile is linked to {team.name} in {tournament?.name}. The organizer can review your squad entry.</p>{result?.consent_error&&<p role="alert" className="mt-4 rounded-xl border border-amber-500/40 p-4 text-sm">Your registration is saved, but the date of birth / parent consent was not: {result.consent_error} Ask your team manager or the organiser to add it.</p>}{result?.age_consent?.minor&&<p className="mt-4 rounded-xl border border-primary/25 bg-primary/5 p-4 text-sm">Parent or guardian consent recorded. The organiser may call them to confirm.</p>}<div className="mt-6 flex flex-wrap gap-3"><Button asChild><a href={`/player?id=${encodeURIComponent(result.profile_id)}`}>Open player profile</a></Button><Button asChild variant="outline"><a href={`/tournament?id=${encodeURIComponent(team.tournament_id)}`}>View tournament</a></Button></div></Page>;
  if(!open){const pending=String(team.registration_status||'').toLowerCase()==='pending';return <Page><h1 className="font-heading text-3xl">{pending?'Not open yet':'Player registration closed'}</h1><p className="mt-3 text-sm text-muted-foreground">{pending?`${team.name} is waiting for the organizer to approve the team. This link will work once the organizer opens player registration. Keep it and try again later.`:`The organizer has closed player registration for ${team.name}. Contact your team manager.`}</p></Page>;}

  return <Page>
    <p className="text-xs font-bold uppercase tracking-widest text-primary">Player registration</p><h1 className="mt-2 break-words font-heading text-3xl">{team.name}</h1><p className="mb-6 mt-1 text-sm text-muted-foreground">{tournament?.name}</p>
    {profileError&&<p role="alert" className="mb-4 rounded-xl border border-border p-4 text-sm">Your player profile could not load. <button type="button" className="underline" onClick={()=>qc.refetchQueries({queryKey:['join-own-profile',user?.id]})}>Retry</button></p>}
    {error&&<p role="alert" className="mb-4 rounded-xl border border-red-500/40 p-4 text-sm">{error}</p>}
    {user&&form.email&&normalizeRegistrationEmail(form.email)!==normalizeRegistrationEmail(user.email)&&<Button className="mb-4" variant="outline" onClick={async()=>{await clearRegistrationDraft(draftKey).catch(()=>{});setDraft(null);setPhoto(null);setForm({...EMPTY,email:user.email||'',display_name:profile?.full_name||user.full_name||'',position:profile?.primary_position||'',whatsapp:profile?.whatsapp||'',photo_url:profile?.photo_url||''});setStep('form');setError('');}}>Start a new form for this account</Button>}
    {step==='verify'&&!user ? <section className="space-y-4 rounded-2xl border border-border bg-card p-5"><h2 className="font-heading text-2xl">Check your email</h2><p className="break-words text-sm text-muted-foreground">Open the sign-in link sent to {form.email}. Your details and photo are saved in this browser. A new account is created automatically, and an existing account signs in with the same email.</p><p className="text-sm text-muted-foreground">If your email includes a verification code, enter it here.</p><form onSubmit={verifyCode} className="space-y-3"><Field label="Verification code" value={code} onChange={setCode} autoComplete="one-time-code"/><Button type="submit" disabled={busy||code.trim().length<6}>{busy?'Verifying...':'Verify and continue'}</Button></form><div className="flex flex-wrap gap-3"><Button variant="outline" disabled={busy} onClick={async()=>{if(Date.now()<resendAt){setError('Please wait one minute before requesting another email.');return;}setBusy(true);try{await requestAccess();}catch(err){setError(err.message);}finally{setBusy(false);}}}>Resend email</Button><Button variant="ghost" disabled={busy} onClick={()=>setStep('form')}>Edit form</Button></div></section> : <form onSubmit={submit} className="space-y-5">
      <div className="rounded-xl border border-primary/25 bg-primary/5 p-4 text-sm">{user ? profile ? 'Your existing player profile will be linked to this team.' : 'You do not have a player profile yet. Complete these details to create it and join the team.' : 'Complete your details first. Your email lets you create your SKOR account or sign in, and your player profile is created as part of this registration.'}</div>
      <section className="space-y-4 rounded-2xl border border-border bg-card p-5">
        <Field label="Email" type="email" value={form.email} onChange={value=>update('email',value)} required readOnly={!!user} autoComplete="email"/>
        {user&&<p className="break-all text-xs text-muted-foreground">Signed in as {user.email}</p>}
        <div className="flex items-center gap-4"><button type="button" aria-label="Upload player photo" onClick={()=>fileRef.current?.click()} disabled={busy} className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-full border border-dashed border-border">{preview||form.photo_url?<img src={preview||form.photo_url} alt="Player photo preview" className="h-full w-full object-cover"/>:<Upload className="h-5 w-5 text-muted-foreground"/>}</button><div><p className="text-sm font-medium">Player photo</p><p className="mt-1 text-xs text-muted-foreground">JPG, PNG or WEBP, up to 5 MB. The same photo is used for your player profile and squad entry.</p></div><input ref={fileRef} aria-label="Player photo file" type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={choosePhoto}/></div>
        <Field label="Full name" value={form.display_name} onChange={value=>update('display_name',value)} required autoComplete="name"/>
        <Field label="Nickname" value={form.nickname} onChange={value=>update('nickname',value)}/>
        <label className="block text-sm">Position<select aria-label="Position" value={form.position} onChange={event=>update('position',event.target.value)} required className="mt-2 min-h-11 w-full rounded-xl border border-border bg-background px-3"><option value="">Choose position</option>{[...new Set([...POSITIONS,form.position].filter(Boolean))].map(position=><option key={position}>{position}</option>)}</select></label>
        <Field label="Shirt number (optional)" value={form.jersey_number} onChange={value=>update('jersey_number',value)} inputMode="numeric"/>
        <Field label="WhatsApp number" value={form.whatsapp} onChange={value=>update('whatsapp',value)} type="tel" required autoComplete="tel"/>
        <GuardianConsentFields value={form} onChange={next=>{setForm(previous=>({...previous,...next}));setError('');}}/>
      </section><Button type="submit" disabled={busy||profileLoading||!!profileError} className="min-h-12 w-full">{busy?'Completing registration...':!user?'Continue with email':profile?'Join team with my profile':'Create player profile & join team'}</Button>
    </form>}
  </Page>;
}
function Page({children}) { return <main className="mx-auto min-h-[70vh] max-w-lg px-4 py-8 pb-28">{children}</main>; }
function Field({label,value,onChange,...props}) { return <label className="block text-sm">{label}<input {...props} value={value} onChange={event=>onChange(event.target.value)} className="mt-2 min-h-11 w-full rounded-xl border border-border bg-background px-3 read-only:text-muted-foreground"/></label>; }
