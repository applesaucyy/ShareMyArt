/* Artwork controls and share links */
const ICON_DIR = 'assets/images/icons/';
const ICON = { like: ICON_DIR + 'heart.png', likeOn: ICON_DIR + 'heart-on.png', bell: ICON_DIR + 'bell.png',
  share: ICON_DIR + 'share.png', report: ICON_DIR + 'report.png', nComment: ICON_DIR + 'n-comment.png', nFollow: ICON_DIR + 'n-follow.png', nReply: ICON_DIR + 'n-reply.png', nLike: ICON_DIR + 'n-like.png', nOk: ICON_DIR + 'n-ok.png', nNo: ICON_DIR + 'n-no.png', nAdmin: ICON_DIR + 'n-admin.png' };
function icon(key, fallback) {
  return h('img', { class: 'ic-img', 'data-ic': key, src: ICON[key], alt: '', draggable: 'false', onerror: ev => ev.target.replaceWith(document.createTextNode(fallback)) });
}
/* ----- share ----- */
const BASE_TITLE = document.title;
function slugify(s, max) {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, max).replace(/-+$/, '');
}
/* identificador final: el número (columna works.num) o, si aún no existe esa columna, los 8 primeros caracteres del id */
function workSlug(w) {
  const tail = w.num != null ? String(w.num) : String(w.id).slice(0, 8);
  return [slugify(w.title, 30) || 'obra', slugify(w.author, 20), tail].filter(Boolean).join('-');
}
function workUrl(w) {
  const url = new URL(location.href);
  const slug = workSlug(w);
  if (url.hostname === 'sharemyart.app' || url.hostname === 'www.sharemyart.app') {
    return new URL('/w/' + slug + '/', url).href;
  }
  url.search = '';
  url.hash = 'w/' + slug;
  return url.href;
}
/* acepta el uuid viejo (#w/<uuid>) o el slug nuevo; devuelve el uuid, el número o el prefijo del id */
function parseWorkRef(s) {
  try { s = decodeURIComponent(s); } catch (e) {}
  s = s.replace(/\/+$/, '');
  if (UUID_RE.test(s)) return s;
  const m = s.match(/(?:^|-)([0-9a-f]{8}|\d+)$/i);
  return m ? m[1].toLowerCase() : null;
}
function findWorkByRef(ref) {
  if (UUID_RE.test(ref)) return works.find(x => x.id === ref);
  let w = /^\d+$/.test(ref) ? works.find(x => String(x.num) === ref) : null;
  if (!w && ref.length === 8) w = works.find(x => String(x.id).toLowerCase().startsWith(ref));
  return w || null;
}
async function fetchWorkByRef(ref) {
  try {
    let q = sb.from('works').select('*').eq('status', ST.APPROVED);
    if (UUID_RE.test(ref)) q = q.eq('id', ref);
    else if (/^\d+$/.test(ref)) q = q.eq('num', Number(ref));
    else return null;
    const { data, error } = await q.limit(1);
    return !error && data && data.length ? data[0] : null;
  } catch (e) { return null; }
}
function setPageTitle(w) {
  document.title = w && !w.nsfw ? (w.title || T('Sin título')) + (w.author ? ' — ' + w.author : '') + ' | Share My Art!' : BASE_TITLE;
}
async function shareWork(w) {
  const url = workUrl(w);
  const data = { title: w.title || 'Share My Art!', text: (w.title || '') + (w.author ? ' — ' + w.author : ''), url };
  if (matchMedia('(pointer:coarse)').matches && navigator.share) {
    try { await navigator.share(data); return; } catch (e) { if (e && e.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(url); toast(T('Enlace copiado.')); }
  catch (e) { prompt(T('Copia este enlace:'), url); }
}
function shareBtn(w, cls) {
  const b = h('button', { class: (cls || 'ic') + ' sh', type: 'button', title: T('Compartir'), onclick: ev => { ev.stopPropagation(); shareWork(w); } }, icon('share', '🔗'));
  if (cls) b.append(h('span', {}, T('Compartir')));
  return b;
}
async function openWorkByRef(ref) {
  let w = findWorkByRef(ref);
  if (!w) w = await fetchWorkByRef(ref); /* obras viejas que no entraron en las 300 del feed */
  if (!w) return toast(T('Obra no encontrada.'));
  if (!!w.nsfw !== nsfwOn) return toast(T('Esta obra es NSFW. Activa el modo NSFW para verla.'));
  if (!$('#v-feed').classList.contains('on')) go('feed');
  lbList = visible(); let k = lbList.findIndex(x => x.id === w.id);
  if (k < 0) { lbList = [w]; k = 0; }
  openLb(k);
}
const openWorkById = openWorkByRef;
function route() {
  const wm = location.hash.match(/^#w\/(.+)$/);
  const wref = wm && parseWorkRef(wm[1]);
  if (wref) { openWorkByRef(wref); return; }
  const m = location.hash.match(/^#u\/(.+)$/);
  if (m && UUID_RE.test(m[1])) showProfile(m[1]);
  else if ($('#v-profile').classList.contains('on')) go('feed');
}
