/* ====== SETTINGS ====== */
const SUPABASE_URL = 'https://rlukylftywvungehsskj.supabase.co';
const SUPABASE_KEY = 'sb_publishable_b9V8bbWS2rnOTlq21lqy5Q_8Tq0LdxE'; // public key, it's safe to have it here
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BUCKET = 'art';
// Values of the works.status column. If you used other ones in your SQL, change them here.
const ST = { PENDING: 'pending', APPROVED: 'approved', REJECTED: 'rejected' };
// Limits (must match the ones in the security SQL)
const MAX_TITLE = 60, MAX_AUTHOR = 30, MAX_TAGS = 8, MAX_FILE_MB = 15, MIN_SIDE = 500;
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const TAG_RE = /^[a-z0-9áéíóúüñ_-]{2,20}$/;
const SOCIALS = [['x.com', 'X'], ['twitter.com', 'X'], ['instagram.com', 'Instagram'], ['tiktok.com', 'TikTok']];
/* =========================== */

const sb = window.supabase?.createClient(SUPABASE_URL, SUPABASE_KEY);
const $ = s => document.querySelector(s);
let user = null, isAdmin = false, works = [];
let nsfwOn = false, query = '', tagFilter = '', signUp = false, shown = [], lbList = [];

function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v);
  }
  for (const c of kids.flat()) if (c != null) e.append(c);
  return e;
}
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.style.display = 'block';
  clearTimeout(toast.t); toast.t = setTimeout(() => t.style.display = 'none', 4500);
}
function imgUrl(path) { return sb.storage.from(BUCKET).getPublicUrl(path).data.publicUrl; }
/* light thumbnail for the feed; if it doesn't exist (old works) it falls back to the full image */
const thumbPath = path => path.replace(/\.\w+$/, '_t.webp');
/* remembers which works have no thumbnail so it doesn't ask for it again (404s don't get cached) */
const noThumb = new Set();
const thumbSizes = new Map();
function thumbImg(path, attrs, onSizeChange) {
  const im = h('img', Object.assign({ loading: 'lazy', decoding: 'async',
    onerror: ev => { const im = ev.target;
      if (!im.dataset.full) { noThumb.add(path); im.dataset.full = 1; im.src = imgUrl(path); }
      else if (!im.dataset.retry) { im.dataset.retry = 1; setTimeout(() => { im.src = imgUrl(path) + '?r=' + Date.now(); }, 1500); }
      else im.dataset.failed = 1; } }, thumbSizes.get(path), attrs));
  im.addEventListener('load', () => {
    const { naturalWidth: width, naturalHeight: height } = im;
    if (!width || !height) return;
    thumbSizes.set(path, { width, height });
    if (Number(im.getAttribute('width')) === width && Number(im.getAttribute('height')) === height) return;
    im.width = width; im.height = height;
    if (im.isConnected && !im.closest('.card-revealing')) onSizeChange?.();
  });
  im.src = imgUrl(noThumb.has(path) ? path : thumbPath(path));
  return im;
}
function store(k, v) { try { v === undefined ? localStorage.getItem(k) : localStorage.setItem(k, v); } catch (e) {} }
function load(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
