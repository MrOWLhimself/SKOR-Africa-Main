import React from "react";
import CompetitionProfileClaim from "@/components/operations/CompetitionProfileClaim";
import { skor } from "@/api/skorClient";
import { useAuth } from "@/lib/AuthContext";
import { Button } from "@/components/ui/button";
import { CheckCircle, XCircle, Clock, ShieldCheck, ShieldQuestion } from "lucide-react";

const statusConfig = {
  unclaimed: { label: "Unclaimed", icon: Clock, color: "text-yellow-400", bg: "bg-yellow-500/10 border-yellow-500/30" },
  pending: { label: "Pending", icon: Clock, color: "text-blue-400", bg: "bg-blue-500/10 border-blue-500/30" },
  claimed: { label: "Claimed", icon: CheckCircle, color: "text-green-400", bg: "bg-green-500/10 border-green-500/30" },
  rejected: { label: "Rejected", icon: XCircle, color: "text-red-400", bg: "bg-red-500/10 border-red-500/30" },
};

export default function ClaimProfile() {
  const competitionClaimToken = new URLSearchParams(window.location.search).get("token");
  return competitionClaimToken
    ? <CompetitionProfileClaim token={competitionClaimToken} />
    : <LegacyClaimProfile />;
}

function LegacyClaimProfile() {
  const { user } = useAuth();
  if (!user) return <div className="max-w-2xl mx-auto px-4 py-16 text-center"><ShieldCheck className="w-12 h-12 text-primary mx-auto mb-4"/><h2 className="font-heading text-3xl mb-2">CLAIM YOUR PROFILE</h2><p className="text-muted-foreground mb-6">Sign in to claim a verified SKOR profile.</p><Button onClick={()=>skor.auth.redirectToLogin()} className="bg-primary text-primary-foreground">Sign In</Button></div>;
  return <div className="max-w-2xl mx-auto px-4 py-16 text-center"><ShieldQuestion className="w-12 h-12 text-primary mx-auto mb-4"/><h1 className="font-heading text-3xl">SECURE PROFILE CLAIM</h1><p className="mt-3 text-muted-foreground">Legacy name and email based claiming has been disabled for security. Use the claim link issued by your competition, club or SKOR administrator. Existing profiles remain unchanged.</p></div>;
}
