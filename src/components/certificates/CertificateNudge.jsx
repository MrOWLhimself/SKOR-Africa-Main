import React from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Gift, Lock } from "lucide-react";
import { useAuth } from "@/lib/AuthContext";
import { myChecklist, myStaffCertificates } from "@/lib/certificates";

/** Shows when someone has a certificate to open, or one waiting for their profile. Renders nothing otherwise. */
export default function CertificateNudge() {
  const { user } = useAuth();
  const { data: profiles = [] } = useQuery({ queryKey: ["my-cert-checklist"], queryFn: myChecklist, enabled: !!user, staleTime: 120000 });
  const { data: staff = [] } = useQuery({ queryKey: ["my-staff-certs"], queryFn: myStaffCertificates, enabled: !!user, staleTime: 120000 });
  const all = [...profiles.flatMap((p) => p.certificates || []), ...staff];
  const unopened = all.filter((c) => c.status === "issued" && !c.opened);
  const held = all.filter((c) => c.status === "awaiting_profile");
  if (unopened.length) return (
    <Link to={unopened.length === 1 ? `/certificates/${unopened[0].id}` : "/certificates"} className="flex items-center gap-3 rounded-2xl border border-[#d6ba78]/50 bg-[#d6ba78]/10 p-4 text-sm font-bold text-white">
      <Gift className="h-6 w-6 shrink-0 text-[#d6ba78]" /><span className="flex-1">{unopened.length === 1 ? `Your ${unopened[0].competition} certificate has arrived.` : `${unopened.length} certificates have arrived.`} Open your gift →</span>
    </Link>);
  if (held.length) return (
    <Link to="/profile/complete" className="flex items-center gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm font-bold text-white">
      <Lock className="h-5 w-5 shrink-0 text-amber-400" /><span className="flex-1">A certificate is waiting for you. Complete your profile to unlock it →</span>
    </Link>);
  return null;
}
