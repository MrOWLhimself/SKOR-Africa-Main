import React, { useState } from "react";
import { Link } from "react-router-dom";
import { skor } from "@/api/skorClient";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Eye, EyeOff, Loader2, Lock, Mail } from "lucide-react";
import AuthLayout from "@/components/AuthLayout";

function GoogleMark() {
  return <span className="font-semibold text-[17px] leading-none text-white">G</span>;
}

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const params = new URLSearchParams(window.location.search);
  const passwordReset = params.get("password_reset") === "1";

  const getNext = () => {
    const next = params.get("next") || params.get("redirect");
    if (!next) return "/dashboard";
    if (next.startsWith("/") && !next.startsWith("//")) return next;
    try {
      const url = new URL(next);
      return url.origin === window.location.origin ? `${url.pathname}${url.search}${url.hash}` : "/dashboard";
    } catch { return "/dashboard"; }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await skor.auth.loginViaEmailPassword(email.trim().toLowerCase(), password);
      window.location.href = getNext();
    } catch (err) {
      setError(err.message || "We could not sign you in. Check your email and password.");
    } finally { setLoading(false); }
  };

  const handleGoogle = async () => {
    setError("");
    setGoogleLoading(true);
    try {
      localStorage.setItem("skor_auth_next", getNext());
      localStorage.removeItem("skor_signup_role");
      await skor.auth.loginWithGoogle(`${window.location.origin}/auth/callback`);
    } catch (err) {
      setError(err.message || "Google sign in could not start.");
      setGoogleLoading(false);
    }
  };

  return (
    <AuthLayout eyebrow="The game kept your place" storyTitle="Welcome back to everything you are building." storyText="The scores moved, the stories grew and your community stayed here. Sign in and pick up where you left off." title="Welcome back" subtitle="Your club, competition, profile and people are waiting." footer={<>New to SKOR? <Link to="/register" className="text-[#BFFE00] font-medium hover:underline">Create an account</Link></>}>
      {passwordReset && <div className="mb-4 p-3 rounded-xl border border-[#BFFE00]/20 bg-[#BFFE00]/10 text-sm text-[#D9FF75]">Password updated. Sign in with your new password.</div>}
      {error && <div className="mb-4 p-3 rounded-xl border border-red-500/20 bg-red-500/10 text-red-300 text-sm">{error}</div>}

      <button type="button" onClick={handleGoogle} disabled={googleLoading || loading} className="w-full h-12 rounded-xl border border-white/12 bg-white/[0.035] hover:bg-white/[0.07] transition-colors flex items-center justify-center gap-3 text-sm font-medium disabled:opacity-60">
        {googleLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <GoogleMark />}
        Continue with Google
      </button>

      <div className="flex items-center gap-3 my-5"><div className="h-px bg-white/10 flex-1" /><span className="text-[11px] uppercase tracking-[0.18em] text-white/28">or use email</span><div className="h-px bg-white/10 flex-1" /></div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="email" className="text-white/72">Email address</Label>
          <div className="relative"><Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-white/30" /><Input id="email" type="email" autoComplete="email" autoFocus placeholder="name@example.com" value={email} onChange={e=>setEmail(e.target.value)} className="pl-10 h-12 rounded-xl bg-[#0A0D12] border-white/10 text-white placeholder:text-white/25 focus-visible:ring-[#BFFE00]/30" required /></div>
        </div>
        <div className="space-y-2">
          <div className="flex items-center justify-between"><Label htmlFor="password" className="text-white/72">Password</Label><Link to="/forgot-password" className="text-xs text-[#BFFE00] hover:underline">Forgot password?</Link></div>
          <div className="relative"><Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-white/30" /><Input id="password" type={showPassword ? "text" : "password"} autoComplete="current-password" placeholder="Enter your password" value={password} onChange={e=>setPassword(e.target.value)} className="pl-10 pr-11 h-12 rounded-xl bg-[#0A0D12] border-white/10 text-white placeholder:text-white/25 focus-visible:ring-[#BFFE00]/30" required /><button type="button" onClick={()=>setShowPassword(v=>!v)} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-white/30 hover:text-white/60" aria-label={showPassword ? "Hide password" : "Show password"}>{showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}</button></div>
        </div>
        <button type="submit" disabled={loading || googleLoading} className="w-full h-12 rounded-xl bg-[#BFFE00] text-[#090C10] font-semibold hover:bg-[#D0FF42] transition-colors flex items-center justify-center disabled:opacity-60">
          {loading ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Signing in...</> : "Sign in"}
        </button>
      </form>
    </AuthLayout>
  );
}
