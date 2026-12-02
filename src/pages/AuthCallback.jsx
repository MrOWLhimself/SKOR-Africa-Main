import {safeAuthReturnPath} from '@/lib/authReturnPath';
import React, { useEffect, useState } from "react";
import { skor } from "@/api/skorClient";
import { supabase } from "@/lib/supabase";
import { Loader2 } from "lucide-react";

export default function AuthCallback() {
  const [message, setMessage] = useState("Finishing your sign in...");
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        
        const requestedNext=new URLSearchParams(window.location.search).get('next');
        const next = safeAuthReturnPath(requestedNext, safeAuthReturnPath(localStorage.getItem("skor_auth_next")));
        const joinFlow=next.startsWith('/join/team?');
        const role = joinFlow ? null : localStorage.getItem("skor_signup_role");
        const me = await skor.auth.me();
        if (!me) throw new Error("Your sign-in session could not be completed.");
        // Form-first joins (club to competition, player to team/club): finish them now that the email is verified.
        let joinedPath = null;
        if (new URLSearchParams(window.location.search).get('join') === '1') {
          setMessage('Finishing your registration...');
          const { data: claimed } = await supabase.rpc('claim_my_join_intakes');
          joinedPath = safeAuthReturnPath(claimed?.return_path || null, null);
        }
        if (joinFlow) {
          setMessage('Returning to your player registration...');
        } else if (role) {
          setMessage("Setting up your SKOR account...");
          await skor.functions.invoke("completeUserOnboarding", { role, full_name: me.full_name || me.user_metadata?.full_name || me.user_metadata?.name || "" });
        } else {
          await skor.functions.invoke("syncUserProfile", {});
        }
        localStorage.removeItem("skor_signup_role");
        localStorage.removeItem("skor_auth_next");
        if (active) window.location.replace(joinedPath || next);
      } catch (err) {
        if (active) {
          setMessage(err?.message || "Sign in could not be completed.");
          setTimeout(() => window.location.replace("/login"), 1800);
        }
      }
    })();
    return () => { active = false; };
  }, []);

  return <div className="min-h-screen bg-[#080B10] text-white flex items-center justify-center px-6"><div className="text-center"><div className="font-heading text-4xl tracking-[0.16em] text-[#BFFE00] mb-8">SKÔR</div><Loader2 className="w-6 h-6 animate-spin mx-auto text-[#BFFE00] mb-4" /><p className="text-sm text-white/55">{message}</p></div></div>;
}
