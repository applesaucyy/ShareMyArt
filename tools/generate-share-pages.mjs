/* Genera, para cada obra aprobada, una página estática en  w/<slug>/index.html  con las metaetiquetas
   (Open Graph / Twitter) y una miniatura JPG en  og/<numero>.jpg.  Los bots de Discord, WhatsApp, X, Telegram...
   no ejecutan JavaScript, por eso la web (que se arma con JS) no les sirve para mostrar la vista previa.
   Las personas que abren el enlace son redirigidas a la web normal (#w/<slug>).
   Lo ejecuta el workflow .github/workflows/share-pages.yml; también puedes correrlo a mano:  node tools/generate-share-pages.mjs */
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const SUPABASE_URL = (process.env.SUPABASE_URL || 'https://rlukylftywvungehsskj.supabase.co').replace(/\/$/, '');
const SUPABASE_KEY = process.env.SUPABASE_KEY || 'sb_publishable_b9V8bbWS2rnOTlq21lqy5Q_8Tq0LdxE'; // clave pública
const BUCKET = 'art';
const SITE = (process.env.SITE_URL || 'https://itsbynyko.github.io/share-my-art').replace(/\/$/, '');
const DEFAULT_IMAGE = SITE + '/bannersSFW/1.png'; // imagen para obras NSFW y por si falla una miniatura (cámbiala por una de 1200×630 si quieres)
const OUT = process.env.OUT_DIR || '.';
const SITE_NAME = 'Share My Art!';

/* ---- mismo slug que en index.html (workSlug) ---- */
const slugify = (s, max) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, max).replace(/-+$/, '');
const refOf = w => (w.num != null ? String(w.num) : String(w.id).slice(0, 8));
const workSlug = w => [slugify(w.title, 30) || 'obra', slugify(w.author, 20), refOf(w)].filter(Boolean).join('-');
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const publicUrl = p => `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${p.split('/').map(encodeURIComponent).join('/')}`;

async function fetchWorks() {
  const all = [];
  for (let from = 0; ; from += 1000) {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/works?select=*&status=eq.approved&order=created_at.asc`, {
      headers: { apikey: SUPABASE_KEY, Range: `${from}-${from + 999}`, 'Range-Unit': 'items' } });
    if (!r.ok) throw new Error(`Supabase respondió ${r.status}: ${await r.text()}`);
    const rows = await r.json();
    all.push(...rows);
    if (rows.length < 1000) break;
  }
  return all;
}

async function makeThumb(w, file) {
  const r = await fetch(publicUrl(w.image_path));
  if (!r.ok) throw new Error(`imagen ${r.status}`);
  const input = Buffer.from(await r.arrayBuffer());
  let out;
  for (const q of [82, 72, 62, 50]) { // WhatsApp ignora imágenes muy pesadas: intentamos quedar por debajo de ~300 KB
    out = await sharp(input).rotate().resize({ width: 1200, height: 1200, fit: 'inside', withoutEnlargement: true })
      .flatten({ background: '#ffffff' }).jpeg({ quality: q, mozjpeg: true }).toBuffer({ resolveWithObject: true });
    if (out.data.length <= 300 * 1024) break;
  }
  await fs.writeFile(file, out.data);
  return { width: out.info.width, height: out.info.height };
}

function page({ title, desc, image, imgW, imgH, url, appUrl, noindex }) {
  return `<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${esc(url)}">
${noindex ? '<meta name="robots" content="noindex">\n' : ''}<meta name="theme-color" content="#7a5cb0">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${SITE_NAME}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(url)}">
<meta property="og:image" content="${esc(image)}">
${imgW ? `<meta property="og:image:width" content="${imgW}">\n<meta property="og:image:height" content="${imgH}">\n` : ''}<meta property="og:image:alt" content="${esc(title)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(desc)}">
<meta name="twitter:image" content="${esc(image)}">
<noscript><meta http-equiv="refresh" content="0;url=${esc(appUrl)}"></noscript>
<script>location.replace(${JSON.stringify(appUrl)});</script>
</head><body style="font-family:sans-serif;background:#7a5cb0;color:#fff;text-align:center;padding:40px">
<p><a style="color:#fff" href="${esc(appUrl)}">${esc(title)}</a></p>
</body></html>
`;
}

async function listDir(dir) { try { return await fs.readdir(dir); } catch { return []; } }

const works = await fetchWorks();
const wDir = path.join(OUT, 'w'), ogDir = path.join(OUT, 'og');
await fs.mkdir(wDir, { recursive: true }); await fs.mkdir(ogDir, { recursive: true });

const keepPages = new Set(), keepThumbs = new Set();
let made = 0, failed = 0;
for (const w of works) {
  const slug = workSlug(w), ref = refOf(w);
  keepPages.add(slug);
  const url = `${SITE}/w/${slug}/`, appUrl = `${SITE}/#w/${slug}`;
  const author = (w.author || '').trim();
  let meta;
  if (w.nsfw) { // las obras NSFW nunca muestran su imagen ni su título en la vista previa
    meta = { title: `Obra NSFW +18${author ? ' de ' + author : ''} — ${SITE_NAME}`, desc: 'Contenido para adultos. Entra a la web y activa el modo NSFW para verla.',
      image: DEFAULT_IMAGE, noindex: true };
  } else {
    const thumb = path.join(ogDir, ref + '.jpg');
    let dims = null;
    try {
      if (await fs.stat(thumb).then(() => true, () => false)) dims = (await sharp(thumb).metadata());
      else dims = await makeThumb(w, thumb);
      keepThumbs.add(ref + '.jpg'); if (dims) made++;
    } catch (e) { console.warn(`Miniatura de "${w.title}" (${ref}): ${e.message}`); failed++; dims = null; }
    const tags = (w.tags || []).slice(0, 5).map(t => '#' + t).join(' ');
    meta = { title: `${w.title || 'Sin título'}${author ? ' — ' + author : ''} | ${SITE_NAME}`,
      desc: `Obra de ${author || 'un artista'} en ${SITE_NAME}${tags ? ' · ' + tags : ''}`,
      image: dims ? `${SITE}/og/${ref}.jpg` : DEFAULT_IMAGE, imgW: dims && dims.width, imgH: dims && dims.height };
  }
  const dir = path.join(wDir, slug); await fs.mkdir(dir, { recursive: true });
  const html = page({ ...meta, url, appUrl });
  const file = path.join(dir, 'index.html');
  if ((await fs.readFile(file, 'utf8').catch(() => null)) !== html) await fs.writeFile(file, html);
}

/* limpia lo que ya no existe (obra borrada, rechazada o con otro título) */
for (const d of await listDir(wDir)) if (!keepPages.has(d)) await fs.rm(path.join(wDir, d), { recursive: true, force: true });
for (const f of await listDir(ogDir)) if (!keepThumbs.has(f)) await fs.rm(path.join(ogDir, f), { force: true });

console.log(`Listo: ${works.length} obras, ${made} miniaturas nuevas, ${failed} con error.`);
