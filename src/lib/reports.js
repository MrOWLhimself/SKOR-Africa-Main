/* global sessionStorage, document, File */
// Reports library: PDF reports published by competition organisers (technical reports, season reviews, awards).
// Files live in the public "competition-reports" bucket under <competition_id>/; rows in public.report_documents.
import { supabase } from '@/lib/supabase';

export const REPORT_BUCKET = 'competition-reports';
export const REPORT_TYPES = [
  ['technical', 'Technical report'],
  ['season_review', 'Season review'],
  ['awards', 'Awards report'],
  ['statistics', 'Statistics report'],
  ['financial', 'Financial report'],
  ['other', 'Report'],
];
export const reportTypeLabel = (t) => (REPORT_TYPES.find(([k]) => k === t) || REPORT_TYPES[REPORT_TYPES.length - 1])[1];
export const MAX_REPORT_MB = 30;

const COLUMNS = 'id,competition_id,tournament_id,slug,title,summary,report_type,season_label,file_path,file_size,page_count,cover_path,status,published_at,view_count,download_count,created_at,updated_at,competition:competitions(id,name,slug,logo_url,sport)';

export const reportFileUrl = (path) => (path ? supabase.storage.from(REPORT_BUCKET).getPublicUrl(path).data.publicUrl : null);
// Supabase sends the file as an attachment with this name (the download attribute is ignored across origins).
export const reportDownloadUrl = (path, name = 'report.pdf') => (path ? supabase.storage.from(REPORT_BUCKET).getPublicUrl(path, { download: name }).data.publicUrl : null);

export async function listPublishedReports({ competitionId = null, limit = 60 } = {}) {
  let q = supabase.from('report_documents').select(COLUMNS).eq('status', 'published').order('published_at', { ascending: false }).limit(limit);
  if (competitionId) q = q.eq('competition_id', competitionId);
  const { data, error } = await q;
  if (error) throw error;
  return data || [];
}

export async function getReport(slug) {
  const { data, error } = await supabase.from('report_documents').select(COLUMNS).eq('slug', slug).maybeSingle();
  if (error) throw error;
  return data;
}

export async function getReportById(id) {
  if (!id) return null;
  const { data, error } = await supabase.from('report_documents').select(COLUMNS).eq('id', id).eq('status', 'published').maybeSingle();
  if (error) throw error;
  return data;
}

// Organiser view: every report (drafts too) for the competitions they manage. RLS limits drafts to managers.
export async function listManagedReports(competitionIds = []) {
  if (!competitionIds.length) return [];
  const { data, error } = await supabase.from('report_documents').select(COLUMNS).in('competition_id', competitionIds).order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

const safeName = (name) => String(name || 'report').toLowerCase().replace(/\.[a-z0-9]+$/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'report';

export async function uploadReportFile(competitionId, file, kind = 'pdf') {
  const isPdf = kind === 'pdf';
  if (isPdf && file.type !== 'application/pdf' && !/\.pdf$/i.test(file.name)) throw new Error('Choose a PDF file');
  if (!isPdf && !/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error('Choose a JPG, PNG or WebP image for the cover');
  if (file.size > MAX_REPORT_MB * 1024 * 1024) throw new Error(`The file is larger than ${MAX_REPORT_MB} MB`);
  const ext = isPdf ? 'pdf' : (file.type.split('/')[1] === 'jpeg' ? 'jpg' : file.type.split('/')[1]);
  const path = `${competitionId}/${Date.now().toString(36)}-${safeName(file.name)}.${ext}`;
  const { error } = await supabase.storage.from(REPORT_BUCKET).upload(path, file, {
    contentType: isPdf ? 'application/pdf' : file.type, cacheControl: '31536000', upsert: false,
  });
  if (error) throw error;
  return path;
}

export async function saveReport(data) {
  const { data: row, error } = await supabase.rpc('skor_report_save', { p_data: data });
  if (error) throw error;
  return row;
}

export async function deleteReport(id) {
  const { data, error } = await supabase.rpc('skor_report_delete', { p_id: id });
  if (error) throw error;
  const paths = [data?.file_path, data?.cover_path].filter(Boolean);
  if (paths.length) await supabase.storage.from(REPORT_BUCKET).remove(paths).catch(() => {});
  return data;
}

// One view per report per browser session; downloads always count.
export function trackReport(id, kind) {
  if (!id) return;
  try {
    if (kind === 'view') {
      const key = `skor-report-view-${id}`;
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, '1');
    }
  } catch { /* storage blocked: count anyway */ }
  supabase.rpc('skor_report_track', { p_id: id, p_kind: kind }).then(() => {}, () => {});
}

export const formatBytes = (n) => {
  const v = Number(n) || 0;
  if (!v) return '';
  return v >= 1048576 ? `${(v / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(v / 1024))} KB`;
};

// Reads the page count (and renders page 1 to an image for a cover) in the browser, before upload.
export async function inspectPdf(file) {
  const pdfjs = await import('./pdfjs');
  const lib = await pdfjs.loadPdfJs();
  const doc = await lib.getDocument({ data: await file.arrayBuffer(), isEvalSupported: false }).promise;
  let cover = null;
  try {
    const page = await doc.getPage(1);
    const vp = page.getViewport({ scale: 1 });
    const scale = Math.min(2, 900 / vp.width);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width); canvas.height = Math.round(viewport.height);
    await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
    const blob = await new Promise((res) => canvas.toBlob(res, 'image/webp', 0.86));
    if (blob) cover = new File([blob], 'cover.webp', { type: 'image/webp' });
  } catch { /* cover is optional */ }
  const pages = doc.numPages;
  doc.destroy();
  return { pages, cover };
}
