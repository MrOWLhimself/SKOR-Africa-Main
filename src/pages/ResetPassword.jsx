import React,{useEffect,useState}from'react';
import{Link,useNavigate,useSearchParams}from'react-router-dom';
import{skor}from'@/api/skorClient';
import{Button}from'@/components/ui/button';
import{Input}from'@/components/ui/input';
import{Label}from'@/components/ui/label';
import{Lock,Loader2,AlertTriangle,CheckCircle2,Eye,EyeOff}from'lucide-react';
import AuthLayout from'@/components/AuthLayout';

export default function ResetPassword(){
 const[searchParams]=useSearchParams();const navigate=useNavigate();
 const[ready,setReady]=useState(false),[invalid,setInvalid]=useState(false),[newPassword,setNewPassword]=useState(''),[confirmPassword,setConfirmPassword]=useState(''),[error,setError]=useState(''),[loading,setLoading]=useState(false),[done,setDone]=useState(false),[show,setShow]=useState(false);
 useEffect(()=>{let mounted=true;const boot=async()=>{try{
   const code=searchParams.get('code');const tokenHash=searchParams.get('token_hash');const type=searchParams.get('type')||'recovery';
   if(code){const{error}=await skor.supabase.auth.exchangeCodeForSession(code);if(error)throw error;}
   else if(tokenHash){const{error}=await skor.supabase.auth.verifyOtp({token_hash:tokenHash,type});if(error)throw error;}
   const{data}=await skor.supabase.auth.getSession();if(!data?.session)throw new Error('No recovery session');
   if(mounted)setReady(true);
 }catch(e){console.error('Password recovery session failed:',e);if(mounted)setInvalid(true)}};boot();return()=>{mounted=false}},[searchParams]);
 const submit=async e=>{e.preventDefault();setError('');if(newPassword.length<8){setError('Use at least 8 characters.');return}if(newPassword!==confirmPassword){setError('Passwords do not match.');return}setLoading(true);try{await skor.auth.resetPassword(newPassword);await skor.supabase.auth.signOut();setDone(true);setTimeout(()=>navigate('/login?password_reset=1',{replace:true}),900)}catch(err){setError(err.message||'Failed to reset password')}finally{setLoading(false)}};
 if(invalid)return <AuthLayout eyebrow="This link has reached full time" storyTitle="The door is still open. You only need a fresh link." storyText="Request another recovery email and return to the account that carries your sporting story." icon={AlertTriangle} title="Invalid or expired link" subtitle="Request a fresh password reset email" footer={<Link to="/forgot-password" className="text-primary font-medium hover:underline">Request a new link</Link>}><p className="text-sm text-foreground text-center">This recovery link cannot be used. It may have expired or already been completed.</p></AuthLayout>;
 if(!ready)return <AuthLayout eyebrow="Protecting your return" storyTitle="We are checking the path before letting you back in." storyText="This short security check protects your account, records and community." icon={Lock} title="Secure password reset" subtitle="Validating your recovery link"><div className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground"><Loader2 className="w-4 h-4 animate-spin"/>Checking link...</div></AuthLayout>;
 return <AuthLayout eyebrow="A clean restart" storyTitle="Set a new key. Keep every part of your journey." storyText="Choose a password you trust, then return to the clubs, competitions and people connected to your account." icon={done?CheckCircle2:Lock} title={done?'Password changed':'Create new password'} subtitle={done?'Sign in with your new password':'Choose at least 8 characters you can remember'}>
  {done?<div className="rounded-xl border border-primary/30 bg-primary/10 p-4 text-sm text-center">Password updated. Redirecting you to sign in...</div>:<>
  {error&&<div className="mb-4 p-3 rounded-lg bg-destructive/10 text-destructive text-sm">{error}</div>}
  <form onSubmit={submit} className="space-y-4"><div className="space-y-2"><Label htmlFor="password">New password</Label><div className="relative"><Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground"/><Input id="password" type={show?'text':'password'} autoComplete="new-password" value={newPassword} onChange={e=>setNewPassword(e.target.value)} className="pl-10 pr-10 h-12" required/><button type="button" onClick={()=>setShow(!show)} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground">{show?<EyeOff className="w-4 h-4"/>:<Eye className="w-4 h-4"/>}</button></div></div><div className="space-y-2"><Label htmlFor="confirm">Confirm password</Label><Input id="confirm" type={show?'text':'password'} autoComplete="new-password" value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)} className="h-12" required/></div><Button type="submit" className="w-full h-12 font-medium" disabled={loading}>{loading?<><Loader2 className="w-4 h-4 mr-2 animate-spin"/>Updating...</>:'Reset password'}</Button></form></>}
 </AuthLayout>
}
