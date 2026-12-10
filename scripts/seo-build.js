#!/usr/bin/env node
/**
 * seo-build.js — bake SEO into index.html from content/*.json (single source of truth).
 *
 * Run after editing content or the design:   node scripts/seo-build.js
 *
 * Generates, from the same JSON the live site renders:
 *   - <head>: description, keywords, canonical, Open Graph, Twitter card, JSON-LD (Person + projects + publications)
 *   - <body>: nothing — the page itself is baked by build-home.js, so there is no crawler-only copy,
 *             removed at runtime once JS loads (so humans never see it).
 *   - llms.txt        — plain-language summary for AI crawlers
 *   - robots.txt      — allows all crawlers, points at the sitemap
 *   - sitemap.xml     — with today's lastmod
 *
 * The site itself stays data-driven; this only writes static mirrors of that data so
 * search engines and AI can read it without executing JavaScript. Injection is idempotent
 * (content sits between <!--SEO:*:START--> / <!--SEO:*:END--> markers), so re-running is safe.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const site = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'content', 'site.json'), 'utf8'));
const SITE = site.meta.canonical_url;            // change the domain here, in content/site.json, nowhere else
const OG_IMAGE = site.brand.og_image;

const read = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, 'content', f), 'utf8'));
const profile = read('profile.json');
const skills = read('skills.json');
const projects = read('projects.json');
const pubs = read('publications.json');
const exp = read('experience.json');
const services = read('services.json');
const awards = read('awards.json');
const education = read('education.json');

const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const abs = (p) => (p ? SITE + String(p).replace(/^\.?\//, '') : '');
const byOrder = (a) => [...a].sort((x, y) => (x.order ?? 999) - (y.order ?? 999));
const stripStars = (s) => String(s || '').replace(/\*/g, '');

const featured = byOrder((projects.projects || []).filter((p) => p.featured === true));
const allSkills = [...new Set((skills.categories || []).flatMap((c) => c.skills || []))];
const desc = profile.short_bio || profile.long_bio || '';
const role = profile.current_role?.title || profile.headline || 'Robotics Engineer';
const title = `${profile.name} — ${role}`;
const sameAs = (profile.social || []).map((s) => s.url).filter((u) => u && /^https?:/.test(u));

// ---------- asset versions (content hash per image) ----------
// Images keep stable filenames, so a changed image would otherwise be hidden behind a
// cached copy. Each file gets ?v=<hash of its bytes>: change one image, only that URL changes.
const crypto = require('crypto');
const IMG_DIR = path.join(ROOT, 'Images');
const assetV = {};
for (const file of fs.readdirSync(IMG_DIR)) {
  if (!/\.(webp|png|jpe?g|gif|svg)$/i.test(file)) continue;
  const hash = crypto.createHash('md5').update(fs.readFileSync(path.join(IMG_DIR, file))).digest('hex').slice(0, 8);
  assetV['Images/' + file] = hash;
}
const ver = (src) => (src && assetV[src] ? `${src}?v=${assetV[src]}` : src);

// ---------- JSON-LD (@graph: Person + WebSite + project ItemList + publications) ----------
const graph = [
  {
    '@type': 'Person', '@id': SITE + '#person', name: profile.name, jobTitle: role,
    description: desc, url: SITE, image: abs(profile.photo), email: profile.contact?.email || undefined,
    worksFor: profile.current_role?.company ? { '@id': SITE + '#org' } : undefined,
    address: {
      '@type': 'PostalAddress', addressLocality: profile.location?.city,
      addressRegion: profile.location?.state, addressCountry: profile.location?.country
    },
    sameAs, knowsAbout: allSkills,
    hasOccupation: { '@type': 'Occupation', name: role },
    alumniOf: byOrder(education.education || []).map((e) => ({ '@type': 'CollegeOrUniversity', name: e.institution })),
    award: byOrder((awards.awards || []).filter((a) => a.featured !== false)).map((a) => a.title),
    makesOffer: byOrder(services.services || []).map((s) => ({
      '@type': 'Offer',
      itemOffered: { '@type': 'Service', name: s.title, description: s.description || '', serviceType: s.title, provider: { '@id': SITE + '#person' }, areaServed: 'Worldwide' }
    }))
  },
  {
    '@type': 'Organization', '@id': SITE + '#org',
    name: profile.current_role?.company || undefined,
    alternateName: site.brand.org + ' Robotics',
    url: SITE,
    slogan: site.brand.descriptor,
    description: 'Independent robotics, automation and AI practice — simulation, motion planning, legged and humanoid control, and industrial automation.',
    founder: { '@id': SITE + '#person' },
    employee: { '@id': SITE + '#person' },
    areaServed: 'Worldwide',
    knowsAbout: allSkills.slice(0, 30),
    address: {
      '@type': 'PostalAddress', addressLocality: profile.location?.city,
      addressRegion: profile.location?.state, addressCountry: profile.location?.country
    }
  },
  { '@type': 'WebSite', '@id': SITE + '#website', url: SITE, name: title, description: desc, author: { '@id': SITE + '#person' } },
  {
    '@type': 'ItemList', name: 'Projects', itemListElement: featured.map((p, i) => ({
      '@type': 'ListItem', position: i + 1, item: {
        '@type': 'CreativeWork', name: p.title, description: p.description || p.subtitle || '',
        keywords: (p.tech || []).join(', ') || undefined,
        url: (p.links && p.links[0] && /^https?:/.test(p.links[0].url)) ? p.links[0].url : undefined
      }
    }))
  }
];
(pubs.publications || []).forEach((pb) => graph.push({
  '@type': 'ScholarlyArticle', headline: pb.title, name: pb.title, abstract: pb.abstract || undefined,
  publisher: pb.venue || undefined, url: pb.url || undefined, author: { '@id': SITE + '#person' }
}));
const ld = { '@context': 'https://schema.org', '@graph': graph };

// ---------- <head> block ----------
const head = [
  `<meta name="google-site-verification" content="${site.meta.google_site_verification}">`,
  `<meta name="msvalidate.01" content="${site.meta.bing_site_verification}">`,
  `<meta name="description" content="${esc(desc)}">`,
  `<meta name="keywords" content="${esc(allSkills.slice(0, 25).join(', '))}">`,
  `<meta name="author" content="${esc(profile.name)}">`,
  `<meta name="robots" content="index,follow,max-image-preview:large,max-snippet:-1">`,
  `<link rel="canonical" href="${SITE}">`,
  `<meta name="theme-color" content="#0E0F12">`,
  `<meta property="og:type" content="website">`,
  `<meta property="og:site_name" content="${esc(profile.name)}">`,
  `<meta property="og:title" content="${esc(title)}">`,
  `<meta property="og:description" content="${esc(desc)}">`,
  `<meta property="og:url" content="${SITE}">`,
  `<meta property="og:image" content="${abs(ver(OG_IMAGE))}">`,
  `<meta name="twitter:card" content="summary_large_image">`,
  `<meta name="twitter:title" content="${esc(title)}">`,
  `<meta name="twitter:description" content="${esc(desc)}">`,
  `<meta name="twitter:image" content="${abs(ver(OG_IMAGE))}">`,
  `<script>window.__av=${JSON.stringify(assetV)}</script>`,
  `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`
].join('\n');


// ---------- inject into index.html (idempotent, between markers) ----------
// bake the page content first; everything below only adds <head> meta on top of it
require('child_process').execSync('node ' + path.join(__dirname, 'build-home.js'), { stdio: 'inherit' });
const indexPath = path.join(ROOT, 'index.html');
let html = fs.readFileSync(indexPath, 'utf8');
if (!html.includes('<!--SEO:HEAD:START-->')) {
  console.error('ERROR: index.html is missing its <!--SEO:HEAD:START--> marker. Restore it before building.');
  process.exit(1);
}
html = html.replace(/<!--SEO:HEAD:START-->[\s\S]*?<!--SEO:HEAD:END-->/, () => `<!--SEO:HEAD:START-->\n${head}\n<!--SEO:HEAD:END-->`);
// title is content, not markup — it comes from content/site.json
html = html.replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(site.meta.title)}</title>`);
fs.writeFileSync(indexPath, html);

// ---------- llms.txt ----------
const llms = `# ${profile.name}
> ${stripStars(profile.headline || role)} — ${desc}

${profile.long_bio || ''}

## Skills
${(skills.categories || []).map((c) => `- **${c.label}:** ${(c.skills || []).join(', ')}`).join('\n')}

## Featured Projects
${featured.map((p) => `- **${p.title}**${p.subtitle ? ` (${p.subtitle})` : ''}: ${p.description || ''}${p.links && p.links[0] ? ` — ${p.links[0].url}` : ''}`).join('\n')}

## Experience
${byOrder(exp.experience || []).map((x) => `- **${x.role}** @ ${x.company}: ${x.summary || ''}`).join('\n')}

## Publications
${(pubs.publications || []).map((pb) => `- **${pb.title}** (${pb.venue || ''})${pb.url ? ` — ${pb.url}` : ''}`).join('\n')}

## Services
${(services.services || []).map((s) => `- **${s.title}:** ${s.description || ''}`).join('\n')}

## Contact
- Email: ${profile.contact?.email || ''}
${(profile.social || []).map((s) => `- ${s.label}: ${s.url}`).join('\n')}
`;
fs.writeFileSync(path.join(ROOT, 'llms.txt'), llms);

// ---------- robots.txt (all crawlers allowed) ----------
const robots = `User-agent: *
Allow: /

Sitemap: ${SITE}sitemap.xml
`;
fs.writeFileSync(path.join(ROOT, 'robots.txt'), robots);

// ---------- project pages (generated from the same JSON) ----------
require('child_process').execSync('node ' + path.join(__dirname, 'build-pages.js'), { stdio: 'inherit' });

// ---------- IndexNow ownership key (served at the site root) ----------
for (const old of fs.readdirSync(ROOT)) {
  if (/^[0-9a-f]{32}\.txt$/.test(old) && old !== site.meta.indexnow_key + '.txt') fs.unlinkSync(path.join(ROOT, old));
}
if (site.meta.indexnow_key) fs.writeFileSync(path.join(ROOT, site.meta.indexnow_key + '.txt'), site.meta.indexnow_key);

// ---------- sitemap.xml ----------
const today = new Date().toISOString().slice(0, 10);
const projectUrls = featured.map((p) =>
  `  <url><loc>${SITE}p/${p.id}.html</loc><lastmod>${today}</lastmod><changefreq>monthly</changefreq><priority>0.8</priority></url>`
).join('\n');
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>${SITE}</loc><lastmod>${today}</lastmod><changefreq>monthly</changefreq><priority>1.0</priority></url>
${projectUrls}
</urlset>
`;
fs.writeFileSync(path.join(ROOT, 'sitemap.xml'), sitemap);

console.log(`SEO baked:
  index.html   head meta + Open Graph + Twitter + JSON-LD (${graph.length} nodes)
  llms.txt     ${llms.length} bytes
  robots.txt   all crawlers allowed
  sitemap.xml  lastmod ${today}`);
