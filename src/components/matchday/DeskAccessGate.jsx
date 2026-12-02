import React from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { useAuth } from "@/lib/AuthContext";
import { isSuperAdmin } from "@/lib/permissionEngine";
import { getDeskAccess } from "@/lib/deskAccess";

/** Lets SKOR admins and Match Desk analysts into the admin Match Desk; everyone else sees the fallback (page not found). */
export default function DeskAccessGate({ children, fallback = null }) {
  const { user } = useAuth();
  const admin = isSuperAdmin(user);
  const { data, isLoading } = useQuery({ queryKey: ["desk-access", user?.id], queryFn: getDeskAccess, enabled: !!user?.id && !admin, staleTime: 300000 });
  if (admin) return children;
  if (!user?.id) return fallback;
  if (isLoading) return <div className="grid min-h-[60vh] place-items-center"><Loader2 className="h-7 w-7 animate-spin text-[#BFFE00]" /></div>;
  return data?.analyst || data?.admin ? children : fallback;
}
