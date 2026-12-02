/* global Deno */
import { createClientFromRequest } from 'npm:@skor/sdk@0.8.25';

export default async function handler(req) {
  try {
    const skor = createClientFromRequest(req);
    const user = await skor.auth.me();

    if (!user || user.email !== 'toyosolaamuludun@gmail.com') {
      return Response.json({ error: 'Unauthorized' }, { status: 403 });
    }

    // Generate sitemap URLs
    const baseUrl = 'https://skor.africa';
    
    const sitemapUrls = [
      { loc: baseUrl, changefreq: 'daily', priority: '1.0' },
      { loc: `${baseUrl}/discover`, changefreq: 'daily', priority: '0.9' },
      { loc: `${baseUrl}/scout`, changefreq: 'daily', priority: '0.8' },
      { loc: `${baseUrl}/pricing`, changefreq: 'weekly', priority: '0.7' },
      { loc: `${baseUrl}/blog`, changefreq: 'weekly', priority: '0.7' },
      { loc: `${baseUrl}/terms`, changefreq: 'monthly', priority: '0.5' },
      { loc: `${baseUrl}/privacy`, changefreq: 'monthly', priority: '0.5' },
    ];

    // Fetch tournaments and add them
    const tournaments = await skor.asServiceRole.entities.Tournament.filter({ is_public: true }, '-created_date', 100);
    tournaments.forEach(t => {
      sitemapUrls.push({
        loc: `${baseUrl}/tournament?id=${t.id}`,
        lastmod: new Date(t.updated_date).toISOString().split('T')[0],
        changefreq: 'daily',
        priority: '0.8'
      });
    });

    // Build XML
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${sitemapUrls.map(url => `  <url>
    <loc>${url.loc}</loc>
    ${url.lastmod ? `<lastmod>${url.lastmod}</lastmod>` : ''}
    <changefreq>${url.changefreq}</changefreq>
    <priority>${url.priority}</priority>
  </url>`).join('\n')}
</urlset>`;

    // Submit to Google Search Console
    const searchConsoleUrl = 'https://www.google.com/ping?sitemap=https://skor.africa/sitemap.xml';
    
    const response = await fetch(searchConsoleUrl, {
      method: 'GET',
      headers: { 'User-Agent': 'legacy SDK-Sitemap-Submitter' }
    });

    return Response.json({
      success: true,
      status: response.status,
      urlsSubmitted: sitemapUrls.length,
      message: 'Sitemap submitted successfully'
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}

// deno-lint-ignore no-undef
Deno.serve(async (req) => {
  return handler(req);
});