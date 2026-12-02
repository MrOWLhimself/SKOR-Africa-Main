import { saveImageToDevice } from "@/lib/saveImage";
// Loaded on demand so the 170 KB document toolkit only downloads when an image is exported.
const html2canvas = async (...args) => (await import("@/lib/captureNode")).default(...args);

export const downloadCard = async (elementId, fileName = 'card.png') => {
  try {
    const element = document.getElementById(elementId);
    if (!element) {
      console.error('Element not found:', elementId);
      return;
    }

    const canvas = await html2canvas(element, {
      backgroundColor: '#000000',
      scale: 2,
      useCORS: true,
      allowTaint: true,
      logging: false,
    });

    await saveImageToDevice(canvas, fileName);
  } catch (error) {
    console.error('Download failed:', error);
    throw error;
  }
};

export const shareCard = async (title, text, imageUrl) => {
  try {
    if (navigator.share) {
      await navigator.share({
        title,
        text,
        url: window.location.href,
      });
    } else {
      // Fallback: copy link to clipboard
      navigator.clipboard.writeText(window.location.href);
      return { fallback: true };
    }
  } catch (error) {
    console.error('Share failed:', error);
  }
};