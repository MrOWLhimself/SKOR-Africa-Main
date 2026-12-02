import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { SectionHeader, SettingsCard } from "./SettingsSection";
import { Bell, Link2, Send, Users, Radio, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { applyTelegramPremiumUI } from "@/lib/telegramUIV41";

export default function SettingsTelegram({ tournamentId, tournament }) {
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [applyingUI, setApplyingUI] = useState(false);

  const statusQuery = useQuery({
    queryKey: ["telegram-status", tournamentId],
    enabled: Boolean(tournamentId),
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke("telegram-status", { body: { tournament_id: tournamentId } });
      if (error) throw error;
      if (!data?.success) throw new Error(data?.error || "Could not load Telegram status");
      return data;
    },
  });

  const connect = async () => {
    setConnecting(true);
    try {
      const { data, error } = await supabase.functions.invoke("telegram-link-token", { body: { tournament_id: tournamentId } });
      if (error) throw error;
      if (!data?.deep_link) throw new Error(data?.error || "Could not create Telegram link");
      window.open(data.deep_link, "_blank", "noopener,noreferrer");
      toast.success("Telegram opened. Tap Start in the bot to finish connecting.");
      setTimeout(() => statusQuery.refetch(), 5000);
    } catch (e) {
      toast.error(e?.message || "Could not connect Telegram");
    } finally { setConnecting(false); }
  };

  const broadcast = async () => {
    if (!message.trim()) return toast.error("Write an update first");
    setSending(true);
    try {
      const { data, error } = await supabase.functions.invoke("telegram-broadcast", {
        body: { tournament_id: tournamentId, text: message.trim(), notification_type: "general" },
      });
      if (error) throw error;
      if (!data?.success) throw new Error(data?.error || "Broadcast failed");
      toast.success(`Telegram update sent to ${data.notified ?? data.sent ?? 0} follower(s)`);
      setMessage("");
    } catch (e) {
      toast.error(e?.message || "Could not send Telegram update");
    } finally { setSending(false); }
  };

  const s = statusQuery.data;
  return (
    <div>
      <SectionHeader label="Telegram Distribution" />
      <SettingsCard>
        <div className="p-4 space-y-4">
          <div className="rounded-2xl p-4 border border-[#BFFE00]/20 bg-[#BFFE00]/[0.05]">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#BFFE00]/10 text-[#BFFE00] flex items-center justify-center"><Radio className="w-5 h-5" /></div>
              <div className="flex-1"><p className="font-bold text-sm">Premium Telegram interface</p><p className="text-xs text-muted-foreground mt-1">Sets the bot command menu, switches the webhook to the V41 card UI, and adds a persistent Open SKOR Mini App button inside Telegram.</p></div>
            </div>
            <div className="grid grid-cols-3 gap-2 mt-4 text-center text-[10px] text-muted-foreground">
              <div className="rounded-xl bg-black/10 p-3">Card navigation</div><div className="rounded-xl bg-black/10 p-3">Mini App</div><div className="rounded-xl bg-black/10 p-3">Organizer preserved</div>
            </div>
            <Button variant="outline" disabled={applyingUI} onClick={async()=>{setApplyingUI(true);try{const r=await applyTelegramPremiumUI();toast.success(`Telegram premium UI applied. ${r.commands||0} commands configured.`)}catch(e){toast.error(e?.message||"Could not apply Telegram UI")}finally{setApplyingUI(false)}}} className="mt-4 w-full border-[#BFFE00]/30 text-[#BFFE00] hover:bg-[#BFFE00]/10">{applyingUI?"Applying...":"Apply Premium Telegram UI"}</Button>
          </div>

          <div className="rounded-2xl p-4 border border-sky-500/20 bg-sky-500/[0.07]">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-[#229ED9] flex items-center justify-center text-white"><Send className="w-5 h-5" /></div>
                <div><p className="font-bold text-sm">SKOR Telegram Bot</p><p className="text-xs text-muted-foreground mt-0.5">Competition alerts, team/club/player follows and organizer distribution.</p></div>
              </div>
              <span className={`text-[10px] px-2 py-1 rounded-full font-bold ${s?.linked ? "bg-green-500/15 text-green-400" : "bg-white/5 text-muted-foreground"}`}>{s?.linked ? "CONNECTED" : "NOT CONNECTED"}</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-4">
              <div className="rounded-xl bg-black/10 p-3"><Users className="w-4 h-4 text-sky-400 mb-2" /><strong className="block text-lg">{s?.followers ?? 0}</strong><span className="text-[10px] text-muted-foreground">Followers</span></div>
              <div className="rounded-xl bg-black/10 p-3"><Bell className="w-4 h-4 text-sky-400 mb-2" /><strong className="block text-lg">{s?.team_followers ?? 0}</strong><span className="text-[10px] text-muted-foreground">Team follows</span></div>
              <div className="rounded-xl bg-black/10 p-3"><Radio className="w-4 h-4 text-sky-400 mb-2" /><strong className="block text-lg">{s?.club_followers ?? 0}</strong><span className="text-[10px] text-muted-foreground">Club follows</span></div>
              <div className="rounded-xl bg-black/10 p-3"><Link2 className="w-4 h-4 text-sky-400 mb-2" /><strong className="block text-lg">{s?.player_followers ?? 0}</strong><span className="text-[10px] text-muted-foreground">Player follows</span></div>
            </div>
            <div className="flex gap-2 mt-4">
              <Button onClick={connect} disabled={connecting} className="bg-[#229ED9] hover:bg-[#198fc7] text-white flex-1"><Send className="w-4 h-4 mr-2" />{connecting ? "Opening..." : s?.linked ? "Open / Reconnect Telegram" : "Connect Telegram"}</Button>
              <Button variant="outline" size="icon" onClick={() => statusQuery.refetch()} title="Refresh Telegram status"><RefreshCw className="w-4 h-4" /></Button>
            </div>
          </div>

          <div className="rounded-2xl border border-border p-4">
            <p className="font-semibold text-sm">Broadcast to followers</p>
            <p className="text-xs text-muted-foreground mt-1 mb-3">Send a tournament update from the same backend used for automatic goal, kickoff, full-time and standings alerts.</p>
            <Input value={message} onChange={(e) => setMessage(e.target.value)} placeholder={`Update from ${tournament?.name || "this competition"}...`} className="bg-secondary border-border" />
            <Button onClick={broadcast} disabled={sending || !message.trim()} className="w-full mt-3 bg-[#229ED9] hover:bg-[#198fc7] text-white"><Send className="w-4 h-4 mr-2" />{sending ? "Sending..." : "Send Telegram Update"}</Button>
          </div>
        </div>
      </SettingsCard>
    </div>
  );
}
