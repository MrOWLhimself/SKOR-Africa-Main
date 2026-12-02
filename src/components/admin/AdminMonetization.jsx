import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";
import { DollarSign, BarChart2, Shield, FileText, CheckCircle2 } from "lucide-react";
import AdminRevenueControl from "@/components/admin/AdminRevenueControl";
import AdminGrowthMeasurement from "@/components/admin/AdminGrowthMeasurement";

const DEFAULTS = {
  adsense_publisher_id: "",
  adsense_enabled: "false",
  adsense_auto_ads: "false",
  gtm_id: "",
  ga_measurement_id: "",
  meta_pixel_id: "",
  tiktok_pixel_id: "",
  google_ads_conversion_id: "",
  google_ads_conversion_label_subscription: "",
  google_ads_conversion_label_registration: "",
  google_ads_remarketing_enabled: "false",
  google_sc_verification: "",
  meta_verification: "",
  bing_verification: "",
  pinterest_verification: "",
  ads_txt_content: "google.com, pub-XXXXXXXXXXXXXXXX, DIRECT, f08c47fec0942fa0",
};

function useSetting(key) {
  const qc = useQueryClient();
  const { data: records = [] } = useQuery({
    queryKey: ["site-setting", key],
    queryFn: () => skor.entities.SiteSetting.filter({ key }),
  });
  const record = records[0];
  const save = async (value) => {
    try {
      if (record) {
        await skor.entities.SiteSetting.update(record.id, { value: String(value) });
      } else {
        await skor.entities.SiteSetting.create({ key, value: String(value) });
      }
      await qc.invalidateQueries({ queryKey: ["site-setting", key] });
      await qc.invalidateQueries({ queryKey: ["tracking-site-settings"] });
      toast.success("Saved and applied");
    } catch (error) {
      toast.error(error?.message || "This setting could not be saved");
    }
  };
  return [record?.value ?? DEFAULTS[key] ?? "", save];
}

function ToggleRow({ label, description, settingKey }) {
  const [val, save] = useSetting(settingKey);
  return (
    <div className="flex items-center justify-between py-3 border-b border-border/30">
      <div>
        <p className="text-sm font-medium">{label}</p>
        {description && <p className="text-xs text-muted-foreground">{description}</p>}
      </div>
      <Switch checked={val === "true"} onCheckedChange={v => save(v)} />
    </div>
  );
}

function InputRow({ label, description, settingKey, placeholder }) {
  const [val, save] = useSetting(settingKey);
  const [local, setLocal] = useState(null);
  return (
    <div className="py-3 border-b border-border/30">
      <Label className="text-sm font-medium">{label}</Label>
      {description && <p className="text-xs text-muted-foreground mb-1">{description}</p>}
      <div className="flex gap-2 mt-1">
        <Input value={local ?? val} onChange={e => setLocal(e.target.value)} className="bg-secondary font-mono text-sm" placeholder={placeholder} />
        <Button size="sm" onClick={() => { save(local ?? val); setLocal(null); }} className="bg-primary text-primary-foreground shrink-0">Save</Button>
      </div>
    </div>
  );
}

function TextareaRow({ label, description, settingKey, placeholder }) {
  const [val, save] = useSetting(settingKey);
  const [local, setLocal] = useState(null);
  return (
    <div className="py-3 border-b border-border/30">
      <Label className="text-sm font-medium">{label}</Label>
      {description && <p className="text-xs text-muted-foreground mb-2">{description}</p>}
      <Textarea value={local ?? val} onChange={e => setLocal(e.target.value)} className="bg-secondary resize-none h-32 font-mono text-xs mt-1" placeholder={placeholder} />
      <Button size="sm" onClick={() => { save(local ?? val); setLocal(null); }} className="mt-2 bg-primary text-primary-foreground">Save</Button>
    </div>
  );
}

export default function AdminMonetization() {
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-3 mb-6">
        <div className="p-2 rounded-xl bg-primary/10 border border-primary/30">
          <DollarSign className="w-5 h-5 text-primary" />
        </div>
        <div>
          <h2 className="font-heading text-2xl">Monetization &amp; Verification</h2>
          <p className="text-xs text-muted-foreground">Google AdSense, Analytics, Site Verification, ads.txt</p>
        </div>
      </div>

      <Tabs defaultValue="revenue">
        <TabsList className="bg-secondary mb-4">
          <TabsTrigger value="revenue" className="gap-1.5"><DollarSign className="w-3.5 h-3.5" /> Revenue control</TabsTrigger>
          <TabsTrigger value="growth" className="gap-1.5"><BarChart2 className="w-3.5 h-3.5" /> Growth</TabsTrigger>
          <TabsTrigger value="adsense" className="gap-1.5"><DollarSign className="w-3.5 h-3.5" /> AdSense</TabsTrigger>
          <TabsTrigger value="analytics" className="gap-1.5"><BarChart2 className="w-3.5 h-3.5" /> Analytics</TabsTrigger>
          <TabsTrigger value="verification" className="gap-1.5"><Shield className="w-3.5 h-3.5" /> Verification</TabsTrigger>
          <TabsTrigger value="adstxt" className="gap-1.5"><FileText className="w-3.5 h-3.5" /> ads.txt</TabsTrigger>
        </TabsList>

        <TabsContent value="revenue"><AdminRevenueControl /></TabsContent>
        <TabsContent value="growth"><AdminGrowthMeasurement /></TabsContent>

        <TabsContent value="adsense">
          <div className="p-5 rounded-xl bg-card border border-border/50">
            <ToggleRow settingKey="adsense_enabled" label="Enable Google AdSense" description="Show Google Ads across the platform" />
            <ToggleRow settingKey="adsense_auto_ads" label="Auto Ads" description="Let Google automatically place ads" />
            <InputRow settingKey="adsense_publisher_id" label="Publisher ID" description="Your AdSense publisher ID" placeholder="ca-pub-XXXXXXXXXXXXXXXX" />
            <div className="py-3">
              <p className="text-xs text-muted-foreground">
                Add the Publisher ID, then enable individual placements under Growth → Ad placements. No advert appears in operational dashboards or payment pages.
              </p>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="analytics">
          <div className="p-5 rounded-xl bg-card border border-border/50">
            <InputRow settingKey="ga_measurement_id" label="Google Analytics Measurement ID" placeholder="G-XXXXXXXXXX" />
            <InputRow settingKey="gtm_id" label="Google Tag Manager ID" placeholder="GTM-XXXXXXX" />
            <InputRow settingKey="meta_pixel_id" label="Meta (Facebook) Pixel ID" placeholder="XXXXXXXXXXXXXXXXXX" />
            <InputRow settingKey="tiktok_pixel_id" label="TikTok Pixel ID" placeholder="XXXXXXXXXXXXXXXXXX" />
            <InputRow settingKey="google_ads_conversion_id" label="Google Ads ID" placeholder="AW-XXXXXXXXXX" />
            <InputRow settingKey="google_ads_conversion_label_subscription" label="Subscription conversion label" placeholder="Google Ads conversion label" />
            <InputRow settingKey="google_ads_conversion_label_registration" label="Registration conversion label" placeholder="Google Ads conversion label" />
            <ToggleRow settingKey="google_ads_remarketing_enabled" label="Google Ads remarketing" description="Load remarketing only after the visitor accepts marketing cookies" />
            <div className="pt-3 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-primary shrink-0 mt-0.5" />
              <p className="text-xs text-muted-foreground">Saved tracking IDs are loaded automatically across the public website.</p>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="verification">
          <div className="p-5 rounded-xl bg-card border border-border/50">
            <p className="text-xs text-muted-foreground mb-4">Paste only the content value from the meta verification tag — not the full tag.</p>
            <InputRow settingKey="google_sc_verification" label="Google Search Console" placeholder="Google verification content value" />
            <InputRow settingKey="meta_verification" label="Meta / Facebook Domain Verification" placeholder="Facebook domain verification content" />
            <InputRow settingKey="bing_verification" label="Bing Webmaster" placeholder="Bing verification content" />
            <InputRow settingKey="pinterest_verification" label="Pinterest" placeholder="Pinterest verification content" />
          </div>
        </TabsContent>

        <TabsContent value="adstxt">
          <div className="p-5 rounded-xl bg-card border border-border/50">
            <TextareaRow
              settingKey="ads_txt_content"
              label="ads.txt Content"
              description="Paste your full ads.txt here. One entry per line. This should be served at /ads.txt on your domain."
              placeholder={"google.com, pub-XXXXXXXXXXXXXXXX, DIRECT, f08c47fec0942fa0"}
            />
            <div className="p-3 rounded-lg bg-secondary/50 mt-2">
              <p className="text-xs text-muted-foreground">Saved content is served automatically at <code>/ads.txt</code>. Replace the sample publisher value with the exact line supplied by Google AdSense.</p>
            </div>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
