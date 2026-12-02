import React, { useRef } from "react";
// Loaded on demand so the 170 KB document toolkit only downloads when an image is exported.
const html2canvas = async (...args) => (await import("@/lib/captureNode")).default(...args);
import { Button } from "@/components/ui/button";
import { Download } from "lucide-react";
import { toast } from "sonner";

export default function AthleticsCertificate({ athlete, achievement, meet }) {
  const certRef = useRef(null);

  const generatePDF = async () => {
    try {
      const canvas = await html2canvas(certRef.current, { scale: 2 });
      const { jsPDF } = await (await import("@/lib/pdfAssets")).loadJsPDF();
      const pdf = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
      const imgData = canvas.toDataURL("image/png");
      pdf.addImage(imgData, "PNG", 0, 0, 297, 210);
      pdf.save(`${athlete.name}-Certificate.pdf`);
      toast.success("Certificate downloaded!");
    } catch (err) {
      toast.error("Failed to generate certificate");
    }
  };

  return (
    <div className="space-y-4">
      <div
        ref={certRef}
        className="aspect-[11.7/8.27] bg-white p-16 mx-auto max-w-4xl"
        style={{
          backgroundImage: "url('data:image/svg+xml,%3Csvg width=%22100%25%22 height=%22100%25%22 xmlns=%22http://www.w3.org/2000/svg%22%3E%3Cpattern id=%22dots%22 patternUnits=%22userSpaceOnUse%22 width=%22100%22 height=%22100%22%3E%3Ccircle cx=%2250%22 cy=%2250%22 r=%221%22 fill=%22%23ddd%22/%3E%3C/pattern%3E%3Crect width=%22100%25%22 height=%22100%25%22 fill=%22url(%23dots)%22/%3E%3C/svg%3E')",
        }}
      >
        <div className="h-full flex flex-col items-center justify-center text-center space-y-8">
          <p className="text-6xl font-bold text-yellow-600">🏅</p>
          <h1 className="text-5xl font-bold text-gray-800">Certificate of Achievement</h1>
          <p className="text-gray-600 text-lg">This certifies that</p>
          <p className="text-4xl font-bold text-blue-900">{athlete?.name}</p>
          <p className="text-gray-600 text-lg max-w-2xl">
            Has successfully completed the {meet?.name} and achieved outstanding performance in{" "}
            <span className="font-bold">{achievement}</span>
          </p>
          <div className="flex gap-32 mt-12">
            <div className="text-center">
              <p className="border-t-2 border-gray-400 pt-2 text-sm text-gray-600">Organizer</p>
            </div>
            <div className="text-center">
              <p className="border-t-2 border-gray-400 pt-2 text-sm text-gray-600">Date: {new Date().toLocaleDateString()}</p>
            </div>
          </div>
        </div>
      </div>

      <Button onClick={generatePDF} className="w-full gap-2 bg-primary text-primary-foreground">
        <Download className="w-4 h-4" /> Download Certificate
      </Button>
    </div>
  );
}