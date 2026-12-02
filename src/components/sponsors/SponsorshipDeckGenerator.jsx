import React, { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FileText, Download, MessageCircle } from "lucide-react";
import { toast } from "sonner";

const TIERS = [
  { value: "associate", label: "Associate", color: [107, 114, 128] },
  { value: "official_partner", label: "Official Partner", color: [59, 130, 246] },
  { value: "official_sponsor", label: "Official Sponsor", color: [139, 92, 246] },
  { value: "title", label: "Title Sponsor", color: [191, 254, 0] },
];

const TIER_DESC = {
  associate: [
    "Logo on tournament footer across all pages",
    "Logo watermark on auto-generated match graphics",
    "Listed as Associate Sponsor on Info tab",
    "Brand name in tournament share text",
    "Basic impressions report",
  ],
  official_partner: [
    "All Associate benefits",
    "Sponsor banner card on tournament home tab",
    "Logo in tournament banner header",
    "Logo on all PDF reports and scoresheets",
    "Logo on all matchday graphics",
    "Sponsor spotlight section with tagline + contact",
  ],
  official_sponsor: [
    "All Official Partner benefits",
    "Branded section headers (e.g. 'MTN Top Scorers')",
    "Branded standings and player leaderboards",
    "Sponsor-named Player of the Match award",
    "Premium placement across entire tournament",
  ],
  title: [
    "All Official Sponsor benefits",
    "Tournament renamed to include brand (e.g. Pepsi Lagos Cup)",
    "3-second splash screen when anyone opens tournament page",
    "Brand logo displayed live between team scores",
    "Brand name in every goal notification to followers",
    "Maximum visibility across all 15+ touchpoints",
  ],
};

export default function SponsorshipDeckGenerator({ tournament, sponsors, teams, players, onClose }) {
  const [contactName, setContactName] = useState(tournament?.organizer_name || "");
  const [contactWhatsApp, setContactWhatsApp] = useState("");
  const [prices, setPrices] = useState({ associate: "75,000", official_partner: "200,000", official_sponsor: "500,000", title: "1,500,000" });
  const [generating, setGenerating] = useState(false);

  const estimatedReach = Math.max(
    (teams.length * 20) + (players.length * 3) + 200,
    500
  );

  const generatePDF = async () => {
    setGenerating(true);
    try {
      const { jsPDF } = await (await import("@/lib/pdfAssets")).loadJsPDF();
      const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
      const W = 210;
      const H = 297;

      // === PAGE 1: COVER ===
      // Dark background
      doc.setFillColor(10, 10, 10);
      doc.rect(0, 0, W, H, "F");

      // Accent bar top
      doc.setFillColor(191, 254, 0);
      doc.rect(0, 0, W, 3, "F");

      // Grid pattern (subtle)
      doc.setDrawColor(191, 254, 0);
      doc.setLineWidth(0.1);
      for (let x = 0; x < W; x += 20) {
        for (let y = 0; y < H; y += 20) {
          doc.setFillColor(191, 254, 0);
          doc.circle(x, y, 0.3, "F");
        }
      }

      // SKÔR AFRICA branding
      doc.setTextColor(191, 254, 0);
      doc.setFontSize(11);
      doc.setFont("helvetica", "bold");
      doc.text("SKÔR AFRICA", 20, 22);

      // Divider
      doc.setDrawColor(191, 254, 0);
      doc.setLineWidth(0.3);
      doc.setLineDashPattern([2, 2], 0);
      doc.line(20, 26, 190, 26);
      doc.setLineDashPattern([], 0);

      // Tournament name
      doc.setTextColor(255, 255, 255);
      doc.setFontSize(28);
      doc.setFont("helvetica", "bold");
      const tName = tournament?.name || "Tournament";
      const nameLines = doc.splitTextToSize(tName.toUpperCase(), 170);
      doc.text(nameLines, 20, 60);

      // Subtitle
      doc.setTextColor(191, 254, 0);
      doc.setFontSize(14);
      doc.setFont("helvetica", "bold");
      doc.text("SPONSORSHIP OPPORTUNITIES", 20, 60 + nameLines.length * 12 + 8);

      // Tag line
      doc.setTextColor(180, 180, 180);
      doc.setFontSize(9);
      doc.setFont("helvetica", "normal");
      doc.text("Making Grassroots Sport Commercially Measurable.", 20, 60 + nameLines.length * 12 + 18);

      // Info box
      const infoY = 130;
      doc.setFillColor(22, 27, 34);
      doc.roundedRect(20, infoY, 170, 60, 4, 4, "F");

      const infoItems = [
        ["Sport", tournament?.sport || "Football"],
        ["Location", [tournament?.location_city, tournament?.location_state].filter(Boolean).join(", ") || "Nigeria"],
        ["Format", tournament?.tournament_type || "—"],
        ["Teams", `${teams.length} registered`],
        ["Players", `${players.length} registered`],
        ["Est. Digital Reach", `${estimatedReach.toLocaleString()}+ people`],
      ];

      doc.setFontSize(8);
      infoItems.forEach((item, i) => {
        const col = i % 2;
        const row = Math.floor(i / 2);
        const x = 30 + col * 85;
        const y = infoY + 12 + row * 18;
        doc.setTextColor(130, 130, 130);
        doc.setFont("helvetica", "normal");
        doc.text(item[0].toUpperCase(), x, y);
        doc.setTextColor(255, 255, 255);
        doc.setFont("helvetica", "bold");
        doc.setFontSize(9);
        doc.text(item[1], x, y + 5);
        doc.setFontSize(8);
      });

      // Why sponsor Skôr Africa
      const whyY = 205;
      doc.setTextColor(191, 254, 0);
      doc.setFontSize(10);
      doc.setFont("helvetica", "bold");
      doc.text("WHY SPONSOR ON SKÔR AFRICA", 20, whyY);

      const whyPoints = [
        "Your brand lives inside the entire tournament ecosystem — not just a banner",
        "Every match, goal, and highlight carries your brand to fans in real time",
        "Digital reach: fixtures, standings, player cards, graphics, notifications",
        "Post-tournament report with full reach and engagement proof",
        "Skôr Africa is the infrastructure for grassroots sport in Africa",
      ];

      doc.setFont("helvetica", "normal");
      doc.setTextColor(200, 200, 200);
      doc.setFontSize(8);
      whyPoints.forEach((p, i) => {
        doc.setFillColor(191, 254, 0);
        doc.circle(23, whyY + 8 + i * 9, 1, "F");
        doc.text(p, 27, whyY + 9 + i * 9);
      });

      // Contact footer
      doc.setFillColor(191, 254, 0);
      doc.rect(0, H - 20, W, 20, "F");
      doc.setTextColor(10, 10, 10);
      doc.setFontSize(9);
      doc.setFont("helvetica", "bold");
      if (contactName) doc.text(contactName, 20, H - 9);
      if (contactWhatsApp) doc.text(`WhatsApp: ${contactWhatsApp}`, W / 2, H - 9, { align: "center" });
      doc.text("skor.africa", W - 20, H - 9, { align: "right" });

      // === PAGE 2: PACKAGES ===
      doc.addPage();

      doc.setFillColor(10, 10, 10);
      doc.rect(0, 0, W, H, "F");
      doc.setFillColor(191, 254, 0);
      doc.rect(0, 0, W, 3, "F");

      doc.setTextColor(191, 254, 0);
      doc.setFontSize(11);
      doc.setFont("helvetica", "bold");
      doc.text("SKÔR AFRICA", 20, 18);

      doc.setTextColor(255, 255, 255);
      doc.setFontSize(22);
      doc.text("SPONSORSHIP PACKAGES", 20, 35);

      doc.setTextColor(150, 150, 150);
      doc.setFontSize(8);
      doc.setFont("helvetica", "normal");
      doc.text(`${tournament?.name || "Tournament"} · ${tournament?.sport || "Football"} · ${tournament?.location_city || "Nigeria"}`, 20, 43);

      let cardY = 52;
      TIERS.forEach((tier, ti) => {
        const price = prices[tier.value];
        const descs = TIER_DESC[tier.value];
        const cardH = 18 + descs.length * 7 + 8;

        // Card background
        doc.setFillColor(22, 27, 34);
        doc.roundedRect(20, cardY, 170, cardH, 3, 3, "F");

        // Left accent bar
        doc.setFillColor(...tier.color);
        doc.roundedRect(20, cardY, 3, cardH, 1.5, 1.5, "F");

        // Tier name
        doc.setTextColor(...tier.color);
        doc.setFontSize(11);
        doc.setFont("helvetica", "bold");
        doc.text(tier.label.toUpperCase(), 28, cardY + 10);

        // Price
        doc.setTextColor(255, 255, 255);
        doc.setFontSize(14);
        doc.setFont("helvetica", "bold");
        doc.text(`₦${price}`, 155, cardY + 10, { align: "right" });

        // Divider
        doc.setDrawColor(255, 255, 255);
        doc.setLineWidth(0.1);
        doc.setLineDashPattern([1.5, 1.5], 0);
        doc.line(28, cardY + 13, 182, cardY + 13);
        doc.setLineDashPattern([], 0);

        // Benefits
        doc.setFont("helvetica", "normal");
        doc.setFontSize(7.5);
        descs.forEach((d, di) => {
          doc.setTextColor(...tier.color);
          doc.circle(30, cardY + 19 + di * 7, 0.8, "F");
          doc.setTextColor(200, 200, 200);
          doc.text(d, 33, cardY + 20 + di * 7);
        });

        cardY += cardH + 5;
      });

      // Custom price note
      doc.setTextColor(130, 130, 130);
      doc.setFontSize(7);
      doc.setFont("helvetica", "italic");
      doc.text("* Prices are negotiable. Contact organizer to discuss custom packages.", 20, cardY + 5);

      // Contact footer
      doc.setFillColor(191, 254, 0);
      doc.rect(0, H - 20, W, 20, "F");
      doc.setTextColor(10, 10, 10);
      doc.setFontSize(9);
      doc.setFont("helvetica", "bold");
      if (contactName) doc.text(contactName, 20, H - 9);
      if (contactWhatsApp) doc.text(`WhatsApp: ${contactWhatsApp}`, W / 2, H - 9, { align: "center" });
      doc.text("skor.africa", W - 20, H - 9, { align: "right" });

      // Save
      const filename = `${(tournament?.name || "Tournament").replace(/\s+/g, "-")}-Sponsorship-Deck.pdf`;
      doc.save(filename);
      toast.success("Sponsorship deck generated!");
    } catch (err) {
      toast.error("Failed to generate PDF: " + err.message);
    } finally {
      setGenerating(false);
    }
  };

  const shareViaWhatsApp = () => {
    const msg = `Hi! I'm the organiser of *${tournament?.name}* — a ${tournament?.sport} tournament on Skôr Africa.\n\nWe have sponsorship opportunities available starting from ₦${prices.associate}.\n\nReach ${estimatedReach.toLocaleString()}+ people across our digital tournament ecosystem.\n\nInterested? Let's talk! 👇`;
    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, "_blank");
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="bg-card border-border max-w-md w-full max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-heading text-xl flex items-center gap-2">
            <FileText className="w-5 h-5 text-primary" /> Sponsorship Pitch Deck
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 mt-2">
          <p className="text-sm text-muted-foreground">
            Generate a professional PDF to pitch brands. Customize the package prices and your contact details below.
          </p>

          {/* Stats preview */}
          <div className="grid grid-cols-3 gap-2">
            {[
              { label: "Teams", value: teams.length },
              { label: "Players", value: players.length },
              { label: "Est. Reach", value: `${estimatedReach.toLocaleString()}+` },
            ].map(s => (
              <div key={s.label} className="text-center p-3 rounded-xl bg-secondary">
                <p className="font-heading text-xl text-primary">{s.value}</p>
                <p className="text-xs text-muted-foreground">{s.label}</p>
              </div>
            ))}
          </div>

          {/* Package prices */}
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-2">Package Prices (₦)</p>
            <div className="space-y-2">
              {TIERS.map(tier => (
                <div key={tier.value} className="flex items-center gap-3">
                  <span className="text-xs font-semibold w-36" style={{ color: `rgb(${tier.color.join(",")})` }}>
                    {tier.label}
                  </span>
                  <Input
                    value={prices[tier.value]}
                    onChange={e => setPrices(p => ({ ...p, [tier.value]: e.target.value }))}
                    className="bg-secondary h-8 text-sm"
                    placeholder="e.g. 150,000"
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Contact */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground block mb-1">Your Name</label>
              <Input value={contactName} onChange={e => setContactName(e.target.value)} placeholder="Contact name" className="bg-secondary" />
            </div>
            <div>
              <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground block mb-1">WhatsApp</label>
              <Input value={contactWhatsApp} onChange={e => setContactWhatsApp(e.target.value)} placeholder="+country code + number" className="bg-secondary" />
            </div>
          </div>

          <div className="flex gap-3 pt-1">
            <Button onClick={shareViaWhatsApp} variant="outline" className="flex-1 gap-2 border-green-600/40 text-green-400 hover:bg-green-500/10">
              <MessageCircle className="w-4 h-4" /> Share via WhatsApp
            </Button>
            <Button onClick={generatePDF} disabled={generating} className="flex-1 gap-2 bg-primary text-primary-foreground font-bold">
              <Download className="w-4 h-4" />
              {generating ? "Generating..." : "Download PDF"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}