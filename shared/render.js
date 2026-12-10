/**
 * render.js — the site's only renderer: content JSON in, HTML strings out.
 *
 * Pure by design (no document, no fetch) so the build can call it in Node and
 * bake the result into index.html. The browser then only wires interactivity,
 * which is why the page has no loading state and no crawler-only copy.
 */
import { byOrder, onlyFeatured, formatDateRange, escapeHTML as esc, resolveContactMethods } from './content-loader.js';

const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : '');
const pad2 = (n) => String(n).padStart(2, '0');

export const SOCIAL_SVG = {
  github:'<svg viewBox="0 0 24 24"><path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0024 12c0-6.63-5.37-12-12-12z"/></svg>',
  linkedin:'<svg viewBox="0 0 24 24"><path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 11.001-4.125 2.062 2.062 0 01-.001 4.125zM7.119 20.452H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0z"/></svg>',
  email:'<svg viewBox="0 0 24 24"><path d="M24 5.457v13.909c0 .904-.732 1.636-1.636 1.636h-3.819V11.73L12 16.64l-6.545-4.91v9.273H1.636A1.636 1.636 0 010 19.366V5.457c0-2.023 2.309-3.178 3.927-1.964L5.455 4.64 12 9.548l6.545-4.91 1.528-1.145C21.69 2.28 24 3.434 24 5.457z"/></svg>',
  fiverr:'<svg viewBox="0 0 24 24"><rect x="2" y="2" width="20" height="20" rx="5" fill="currentColor"/><text x="12" y="16.6" text-anchor="middle" font-family="Geist,Arial,sans-serif" font-weight="700" font-size="12.5" fill="#0E0F12">fi</text></svg>',
  website:'<svg viewBox="0 0 24 24"><path d="M12 0a12 12 0 100 24 12 12 0 000-24zm0 2c1.6 0 3.7 2.6 4.3 7H7.7C8.3 6.6 10.4 4 12 4zm-2.9.6C7.9 6 7.1 8.4 6.9 11H2.5A10 10 0 019.1 2.6zM2.5 13h4.4c.2 2.6 1 5 2.2 6.4A10 10 0 012.5 13zm5.2 0h8.6c-.6 4.4-2.7 7-4.3 7s-3.7-2.6-4.3-7zm7.2 6.4c1.2-1.4 2-3.8 2.2-6.4h4.4a10 10 0 01-6.6 6.4zM17.1 11c-.2-2.6-1-5-2.2-6.4A10 10 0 0121.5 11h-4.4z"/></svg>'
};

export function skillsPanel(c, i) {
  return `<div class="ph">${pad2(i + 1)} · Stack</div><h3>${esc(c.label)}</h3>`
    + `<div class="sub">${(c.skills || []).length} tools &amp; techniques</div>`
    + `<div class="tags">${(c.skills || []).map((s, j) => `<span class="tag" style="animation-delay:${Math.min(j, 12) * 28}ms">${esc(s)}</span>`).join('')}</div>`;
}

/**
 * @param {object} data   merged content/*.json
 * @param {object} opts   { base, av }  av = image path -> content hash
 * @returns {Object<string,string>}  container id -> inner HTML
 */
export function renderAll(data, opts = {}) {
  const base = opts.base || './';
  const av = opts.av || {};
  const asset = (s) => { if (!s) return ''; const k = String(s).replace(/^\.?\//, ''); return esc(base + k + (av[k] ? '?v=' + av[k] : '')); };

  const p = data.profile || {};
  const out = {};

  // ---- hero ----
  out['hero-badge'] = '<span class="dot"></span> Available for '
    + ((p.availability?.for || ['Freelance', 'Consulting']).slice(0, 2).map((x) => esc(cap(x))).join(' & '));

  const fv = (p.social || []).find((s) => s.platform === 'fiverr');
  out['hero-rating-slot'] = (fv && fv.rating)
    ? `<a class="badge badge--rating reveal" id="hero-rating" href="${esc(fv.url)}" target="_blank" rel="noopener"><span class="stars">★★★★★</span> <b>${esc(fv.rating)}</b> on Fiverr</a>`
    : '';

  out['hero-thesis'] = esc(p.tagline || '').replace(/\*(.+?)\*/g, '<span class="o">$1</span>');
  out['hero-name'] = esc(p.name || 'Jiten Topiwala');
  out['tw'] = esc(((p.roles && p.roles[0]) || 'Robotics Engineer'));
  out['hero-desc'] = esc(p.short_bio || p.long_bio || '');

  const cr = p.current_role || {};
  out['hero-now'] = cr.title
    ? `<span class="d"></span><span>Currently <b>${esc(cr.title)}</b>${cr.company ? ` @ <span class="co">${esc(cr.company)}</span>` : ''}</span>`
    : '';

  out['hero-socials'] = (p.social || []).map((s) => {
    const inner = SOCIAL_SVG[s.platform] || `<span style="font-family:var(--fmono);font-size:0.6875rem">${esc(s.label || s.platform)}</span>`;
    return `<a href="${esc(s.url)}" aria-label="${esc(s.label || s.platform)}"${s.platform !== 'email' ? ' target="_blank"' : ''}>${inner}</a>`;
  }).join('');

  out['hero-stats'] = (p.stats || []).map((s) => {
    const num = /^\d+$/.test(String(s.value));
    const val = num
      ? `<span class="cnt" data-target="${esc(String(s.value))}">0</span><span class="s">${esc(s.suffix || '')}</span>`
      : esc(String(s.value)).replace(/ · /g, ' <span class="d">·</span> ');
    return `<div class="stat"><div class="v${num ? '' : ' txt'}">${val}</div><div class="l">${esc(s.label)}</div></div>`;
  }).join('');

  // ---- skills console ----
  const cats = byOrder(data.skills?.categories || []);
  out['xp-list'] = cats.map((c, i) =>
    `<button class="xp-cat${i === 0 ? ' active' : ''}" data-i="${i}"><span class="n">${pad2(i + 1)}</span><span class="lbl">${esc(c.label)}</span><span class="cnt">${(c.skills || []).length}</span></button>`).join('');
  // every panel is in the HTML so all skills stay indexable; tabbed UI, not hidden text
  out['xp-panel'] = cats.map((c, i) => `<div class="xp-p${i === 0 ? ' on' : ''}" data-p="${i}">${skillsPanel(c, i)}</div>`).join('');

  // ---- services ----
  out['services-grid'] = byOrder(data.services?.services || []).map((s, i) =>
    `<div class="svc reveal"><div class="n">${pad2(i + 1)}</div><h3>${esc(s.title)}</h3><p>${esc(s.description || '')}</p><ul>${(s.deliverables || []).map((d) => `<li>${esc(d)}</li>`).join('')}</ul></div>`).join('');
  out['services-cta'] = (data.services?.cta || []).map((c) =>
    `<a class="btn ${c.primary ? 'solid' : 'ghost'}" href="${esc(c.url)}"${c.external ? ' target="_blank"' : ''}>${esc(c.label)} →</a>`).join('');
  out['process-grid'] = (data.services?.process || []).map((s) =>
    `<div class="proc reveal"><div class="num">${esc(pad2(s.step))}</div><h3>${esc(s.title)}</h3><p>${esc(s.description || '')}</p></div>`).join('');

  // ---- projects ----
  const all = data.projects?.projects || [];
  const shownCats = (data.projects?.categories || []).filter((c) =>
    c.id === 'all' || onlyFeatured(all).some((x) => x.category === c.id));   // never offer a filter with nothing behind it
  out['project-filters'] = shownCats.map((c, i) =>
    `<button class="fbtn ${i === 0 ? 'active' : ''}" data-filter="${esc(c.id)}">${esc(c.label)}</button>`).join('');

  const projs = onlyFeatured(byOrder(all)).sort((a, b) => (b.feature_large === true) - (a.feature_large === true));
  out['projects-grid'] = projs.map((pr) => {
    const m = (pr.media || [])[0];
    const fit = m && m.fit ? ` style="object-fit:${esc(m.fit)}"` : '';
    const img = m
      ? `<img src="${asset(m.thumb || m.src)}" alt="${esc(m.alt || pr.title)}" loading="lazy"${fit}>`
      : `<div class="noimg">// ${esc((pr.title || '').toUpperCase())}</div>`;
    const badge = pr.badge ? `<span class="pbadge">${esc(pr.badge)}</span>` : '';
    const tech = (pr.tech || []).slice(0, 4).map((t) => `<span>${esc(t)}</span>`).join('');
    return `<a class="proj reveal${pr.feature_large ? ' proj--lg' : ''}" data-category="${esc(pr.category || '')}" href="${base}p/${esc(pr.id)}.html">`
      + `<div class="ph">${badge}<span class="pcat">${esc(pr.category || '')}</span>${img}<span class="view">View project →</span></div>`
      + `<div class="b"><h3>${esc(pr.title)}</h3>${pr.subtitle ? `<div class="sub">${esc(pr.subtitle)}</div>` : ''}${pr.impact ? `<div class="imp">${esc(pr.impact)}</div>` : ''}<div class="ptech">${tech}</div></div></a>`;
  }).join('');

  // ---- publications / experience / awards ----
  out['pub-grid'] = byOrder(data.publications?.publications || []).map((pb) =>
    `<article class="pub reveal"><span class="venue">${esc(pb.venue || pb.type || '')}</span><h3>${esc(pb.title)}</h3><p>${esc(pb.abstract || '')}</p>${pb.url ? `<a class="plink" href="${esc(pb.url)}" target="_blank">Read paper →</a>` : ''}</article>`).join('');

  out['timeline'] = byOrder(data.experience?.experience || []).map((x) => {
    const date = formatDateRange(x.start_date, x.end_date, x.current);
    const initial = esc((x.company || '?').trim().charAt(0).toUpperCase());
    const coName = esc(x.company || '');
    const co = x.company_url ? `<a href="${esc(x.company_url)}" target="_blank" rel="noopener">${coName}<span class="ext">↗</span></a>` : coName;
    const curTag = x.current ? '<div class="cur-tag"><span class="d"></span>Currently here</div>' : '';
    const meta = [date, x.location, x.type ? cap(x.type) : null].filter(Boolean).map(esc).join('  ·  ');
    const tech = (x.tech || []).slice(0, 6).map((t) => `<span>${esc(t)}</span>`).join('');
    const ladder = (x.title_progression || []).length
      ? `<div class="ladder">${x.title_progression.map((t) => esc(t)).join(' <span class="ar">→</span> ')}</div>` : '';
    const media = x.image ? `<div class="tl-media"><img src="${asset(x.image)}" alt="${esc(x.company || '')}" loading="lazy"></div>` : '';
    return `<div class="tl reveal${x.current ? ' current' : ''}"><div class="card"><div class="tl-main"><div class="top"><div class="mono-chip">${initial}</div><div><div class="co">${co}</div><div class="role">${esc(x.role || '')}</div>${ladder}${curTag}</div></div><div class="meta">${meta}</div><p class="summ">${esc(x.summary || '')}</p><div class="tb">${tech}</div></div>${media}</div></div>`;
  }).join('');

  out['awards-grid'] = onlyFeatured(byOrder(data.awards?.awards || [])).map((a) =>
    `<div class="award reveal"><span class="rank">${esc(a.rank || 'Awarded')}</span><h3>${esc(a.title)}</h3><div class="ameta">${esc([a.issuer, a.year].filter(Boolean).join(' · '))}</div>${a.description ? `<p>${esc(a.description)}</p>` : ''}</div>`).join('');

  // ---- contact ----
  out['contact-cards'] = resolveContactMethods(data.contact || {}, p).map((m) => {
    const rating = (m.show_rating && m.rating) ? `<div class="cc-rating"><span class="stars">★★★★★</span> <b>${esc(m.rating)}</b></div>` : '';
    return `<div class="cc${rating ? ' cc--rated' : ''}"><h3>${esc(m.label)}</h3><a href="${esc(m.url || '#')}"${/^https?:/.test(m.url || '') ? ' target="_blank"' : ''}>${esc(m.card_subtext || m.handle || m.url || '')}</a>${rating}</div>`;
  }).join('');

  out['avail'] = '<span class="d">●</span> '
    + esc(data.contact?.section?.availability_line || p.availability?.response_time || 'Open to new projects');

  const f = data.contact?.form;
  if (f && f.enabled !== false) {
    const hidden = (f.hidden_fields || []).map((h) => `<input type="hidden" name="${esc(h.name)}" value="${esc(h.value)}">`).join('');
    const fields = (f.fields || []).map((fl) => {
      const inp = fl.type === 'textarea'
        ? `<textarea id="${esc(fl.name)}" name="${esc(fl.name)}" rows="${esc(fl.rows || 5)}"${fl.required ? ' required' : ''}></textarea>`
        : `<input type="${esc(fl.type || 'text')}" id="${esc(fl.name)}" name="${esc(fl.name)}"${fl.required ? ' required' : ''}${fl.autocomplete ? ` autocomplete="${esc(fl.autocomplete)}"` : ''}>`;
      return `<div class="fg"><label for="${esc(fl.name)}">${esc(fl.label)}</label>${inp}</div>`;
    }).join('');
    const label = esc((f.submit_button && f.submit_button.label) || f.submit_button || 'Send message');
    out['contact-form-slot'] = `<form id="cform" action="${esc(f.action_url || '')}" method="${esc(f.method || 'POST')}">${hidden}${fields}<button type="submit" class="btn solid" style="justify-content:center">${label} →</button><p class="form-status" id="form-status" role="status" aria-live="polite"></p></form>`;
  } else {
    out['contact-form-slot'] = '';
  }

  // ---- footer ----
  out['foot-tag'] = esc((p.tagline || '').replace(/\*/g, ''));
  out['foot-loc'] = esc([p.location?.city, p.location?.country].filter(Boolean).join(', '))
    + ' <span class="d">·</span> ' + new Date().getFullYear();

  return out;
}

/** The only data the browser still needs once the HTML is baked. */
export function interactiveData(data) {
  const p = data.profile || {};
  return {
    roles: (p.roles && p.roles.length) ? p.roles : ['Robotics Engineer'],
    skills: byOrder(data.skills?.categories || []).map((c) => ({ label: c.label, skills: c.skills || [] })),
    form: { action_url: data.contact?.form?.action_url || '', messages: data.contact?.messages || {} }
  };
}
