import React, { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { getConsentPreferences, saveConsentPreferences } from "@/lib/growthMeasurement";

export default function CookieConsent() {
  const [visible, setVisible] = useState(false);
  const [customizing, setCustomizing] = useState(false);
  const [preferences, setPreferences] = useState({ necessary: true, analytics: false, marketing: false });

  useEffect(() => {
    // Widgets framed on partner sites never show the banner (they set no analytics or marketing storage).
    if (/^\/(embed|club-embed)\//.test(window.location.pathname)) return undefined;
    const saved = getConsentPreferences();
    if (!saved) setVisible(true);
    else setPreferences(saved);
    const open = () => { setPreferences(getConsentPreferences() || { necessary: true, analytics: false, marketing: false }); setCustomizing(true); setVisible(true); };
    window.addEventListener("skor:open-cookie-settings", open);
    return () => window.removeEventListener("skor:open-cookie-settings", open);
  }, []);

  const save = (next) => {
    saveConsentPreferences(next);
    setVisible(false);
    setCustomizing(false);
  };

  if (!visible) return null;

  return (
    <div className="fixed inset-x-3 bottom-3 z-[9999] md:left-auto md:right-5 md:max-w-lg rounded-2xl bg-[#101411] text-white border border-white/15 shadow-2xl p-5">
      <h3 className="font-heading text-xl mb-1">Your privacy choices</h3>
      <p className="text-sm text-white/55 leading-6">
        SKOR uses necessary storage for sign-in and security. With your permission, analytics measures platform use, while marketing cookies measure adverts and campaigns.
      </p>
      {customizing && <div className="mt-4 divide-y divide-white/10 rounded-xl border border-white/10 px-4">
        <Choice label="Necessary" description="Required for sign-in, security and saved preferences." checked disabled />
        <Choice label="Analytics" description="SKOR Analytics and Google Analytics measurement." checked={preferences.analytics} onChange={v=>setPreferences(p=>({...p,analytics:v}))}/>
        <Choice label="Marketing" description="Google Ads, Meta Pixel, TikTok Pixel and remarketing." checked={preferences.marketing} onChange={v=>setPreferences(p=>({...p,marketing:v}))}/>
      </div>}
      <div className="mt-5 flex flex-wrap gap-2 justify-end">
        {!customizing && <Button variant="ghost" size="sm" onClick={()=>setCustomizing(true)}>Manage choices</Button>}
        <Button variant="outline" size="sm" onClick={()=>save({analytics:false,marketing:false})}>Reject optional</Button>
        {customizing && <Button variant="outline" size="sm" onClick={()=>save(preferences)}>Save choices</Button>}
        <Button size="sm" onClick={()=>save({analytics:true,marketing:true})}>Accept all</Button>
      </div>
      <p className="mt-3 text-[11px] text-white/60">You can reopen these settings from the website footer.</p>
    </div>
  );
}

function Choice({label,description,checked,onChange,disabled=false}){
  return <div className="flex items-center justify-between gap-4 py-3"><div><p className="text-sm font-semibold">{label}</p><p className="text-xs text-white/40">{description}</p></div><Switch checked={checked} onCheckedChange={onChange} disabled={disabled}/></div>;
}
