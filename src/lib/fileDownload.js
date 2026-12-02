/* global document, window, URL, Blob, navigator */
import { saveImageToDevice } from "@/lib/saveImage";
// Saves a file in the browser. The link is attached to the page before clicking (some mobile browsers
// ignore detached links) and the object URL is kept long enough for slow devices to start the download.
export function saveBlob(blob, filename) {
  if (String(blob?.type || '').startsWith('image/')) { saveImageToDevice(blob, filename); return; }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.rel = 'noopener'; a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 60000);
}

const csvCell = (v) => {
  const s = v == null ? '' : String(v);
  return /[",\n\r]/.test(s) || /^[=+\-@]/.test(s) ? `"${(/^[=+\-@]/.test(s) ? "'" : '') + s.replace(/"/g, '""')}"` : s;
};

/** rows: array of arrays (first row = headers). Adds a BOM so Excel opens UTF-8 names correctly. */
export function saveCsv(rows, filename) {
  const body = rows.map((r) => r.map(csvCell).join(',')).join('\r\n');
  saveBlob(new Blob(['﻿' + body], { type: 'text/csv;charset=utf-8' }), filename);
}

export const fileSlug = (v, fallback = 'download') => String(v || fallback).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || fallback;
