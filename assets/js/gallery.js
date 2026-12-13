const BANNER_TXT = document.querySelector('#banner').textContent;
/* Numbered banners stop at the first missing file. The first SFW banner also serves existing share previews. */
const BANNER_ROOT = 'assets/images/banners/';
const BANNER_EXT = ['png', 'jpg', 'jpeg', 'webp'];
const BANNER_DIRS = { sfw: BANNER_ROOT + 'sfw/', nsfw: BANNER_ROOT + 'nsfw/' };
const SHARE_BANNER = 'bannersSFW/1.png';
const BANNER_MAX = 50;
const bannerLists = {}, bannerPick = {};
const fileExists = src => fetch(src, { method: 'HEAD' }).then(r => r.ok).catch(() => false);
async function firstExisting(base) {
  for (const e of BANNER_EXT) if (await fileExists(base + '.' + e)) return base + '.' + e;
  return null;
}
function listBanners(key) {
  if (!bannerLists[key]) bannerLists[key] = (async () => {
    const out = [];
    for (let n = 1; n <= BANNER_MAX; n++) {
      const f = key === 'sfw' && n === 1 && await fileExists(SHARE_BANNER)
        ? SHARE_BANNER : await firstExisting(BANNER_DIRS[key] + n);
      if (!f) break;
      out.push(f);
    }
    if (!out.length) { const old = await firstExisting(BANNER_ROOT + key + 'banner'); if (old) out.push(old); }
    return out;
  })();
  return bannerLists[key];
}
async function pickBanner(key) {
  if (key in bannerPick) return bannerPick[key];            // already picked on this visit
  const list = await listBanners(key);
  let pick = null;
  if (list.length) {
    let last = null; try { last = localStorage.getItem('smaBn_' + key); } catch (e) {}
    const opts = list.length > 1 ? list.filter(x => x !== last) : list;   // never the same one as last time
    pick = opts[Math.floor(Math.random() * opts.length)];
    try { localStorage.setItem('smaBn_' + key, pick); } catch (e) {}
  }
  return (bannerPick[key] = pick);
}
let bannerVersion = 0;
async function setBanner(on) {
  const version = ++bannerVersion;
  const el = document.querySelector('#banner');
  el.textContent = on ? T('🔞 Modo NSFW +18 — solo contenido para adultos') : T(BANNER_TXT);
  const src = await pickBanner(on ? 'nsfw' : 'sfw');
  if (!src || version !== bannerVersion) return;
  const img = new Image();
  img.src = src;
  img.alt = on ? 'Share My Art! — NSFW +18' : 'Share My Art!';
  try { await img.decode(); } catch { return; }
  if (version === bannerVersion) el.replaceChildren(img);
}
setBanner(false);
/* ----- views ----- */
function go(view) {
  if (view === 'upload' && !user) { view = 'contact'; $('#contactNote').style.display = 'none'; }
  if (view === 'mod' && !isAdmin) return;
  if (view !== 'profile') applyProfileTheme(null);
  if (view !== 'profile' && location.hash.startsWith('#u/')) history.replaceState(null, '', location.pathname + location.search);
  document.querySelectorAll('.view').forEach(v => v.classList.toggle('on', v.id === 'v-' + view));
  if (view === 'mod') { loadMod(); loadBdAdmin(); }
  if (view === 'contact' && !$('#contactNote').textContent) $('#contactNote').style.display = 'none';
  window.scrollTo(0, 0);
}
document.addEventListener('click', e => {
  const a = e.target.closest('[data-go]'); if (a) { e.preventDefault(); go(a.dataset.go); }
});

/* ----- feed ----- */
const feedLoading = () => $('#feed').getAttribute('aria-busy') === 'true';
async function primeFeedImages() {
  const images = new Map();
  const pending = visible().slice(0, feedCols() * 2).map(w => new Promise(resolve => {
    const image = thumbImg(w.image_path, { loading: 'eager' }, relayoutSoon);
    images.set(w.id, image);
    image.addEventListener('load', resolve, { once: true });
    image.addEventListener('error', () => { if (image.dataset.retry) resolve(); });
  }));
  if (!pending.length) return images;
  let timer;
  await Promise.race([Promise.all(pending), new Promise(resolve => { timer = setTimeout(resolve, 900); })]);
  clearTimeout(timer);
  return images;
}
async function loadWorks() {
  try {
    if (!sb) throw new Error(T('Conexión no disponible.'));
    const { data, error } = await sb.from('works').select('*').eq('status', ST.APPROVED)
      .order('created_at', { ascending: false }).limit(300);
    if (error) throw error;
    works = data || [];
    $('#tagList').removeAttribute('aria-busy');
    renderTags();
    const images = feedLoading() && !location.hash ? await primeFeedImages() : null;
    $('#feed').removeAttribute('aria-busy');
    renderFeed(images);
  } catch (error) {
    works = [];
    if (feedLoading()) {
      $('#feed').removeAttribute('aria-busy');
      $('#feed').replaceChildren();
      $('#tagList').removeAttribute('aria-busy');
      renderTags();
    }
    showEmpty(T('No se pudo cargar el feed: ') + error.message);
  }
}
let allProfiles = [];
async function loadProfiles() {
  const { data } = await sb.from('profiles').select('user_id,name,avatar_v');
  allProfiles = data || [];
  paintDonors();
  if (query) renderFeed();
}
/* Donors: links each frame to their profile (by name) and shows their real photo */
function donorProfile(name) {
  const n = (name || '').trim().toLowerCase();
  const p = allProfiles.find(x => (x.name || '').trim().toLowerCase() === n);
  if (p) return p;
  const w = works.find(x => x.user_id && (x.author || '').trim().toLowerCase() === n);
  return w ? { user_id: w.user_id } : null;
}
function paintDonors() {
  document.querySelectorAll('.fr[data-donor]').forEach(el => {
    const p = donorProfile(el.dataset.donor);
    if (!p || !p.avatar_v) return;
    const box = el.querySelector('.fr-a'), letter = box.textContent;
    const src = sb.storage.from('avatars').getPublicUrl(p.user_id + '.webp').data.publicUrl + '?v=' + p.avatar_v;
    box.replaceChildren(h('img', { src, alt: '', decoding: 'async', onerror: ev => { ev.target.replaceWith(document.createTextNode(letter)); } }));
  });
}
function openDonor(el) {
  const p = donorProfile(el.dataset.donor);
  if (p) openProfile(p.user_id); else toast('Este donador aún no tiene perfil.');
}
document.addEventListener('click', e => { const el = e.target.closest('.fr[data-donor]'); if (el) openDonor(el); });
document.addEventListener('keydown', e => { if (e.key !== 'Enter' && e.key !== ' ') return; const el = e.target.closest && e.target.closest('.fr[data-donor]'); if (el) { e.preventDefault(); openDonor(el); } });
/* profiles whose name (or the author of some work) matches the search */
function matchProfiles(q) {
  if (!q) return [];
  const found = new Map();
  allProfiles.forEach(p => {
    const nm = p.name || (works.find(w => w.user_id === p.user_id) || {}).author || '';
    if (nm.toLowerCase().includes(q)) found.set(p.user_id, { uid: p.user_id, name: nm, p });
  });
  works.forEach(w => {
    if (w.user_id && !found.has(w.user_id) && (w.author || '').toLowerCase().includes(q))
      found.set(w.user_id, { uid: w.user_id, name: w.author, p: allProfiles.find(x => x.user_id === w.user_id) || null });
  });
  return [...found.values()].slice(0, 12);
}
function renderProfRes(list) {
  const box = $('#profRes'); box.replaceChildren();
  box.style.display = list.length ? '' : 'none';
  if (!list.length) return;
  box.append(h('div', { class: 'lbl' }, T('Artistas')));
  list.forEach(r => {
    const n = works.filter(w => w.user_id === r.uid).length;
    box.append(h('a', { class: 'pres', onclick: () => openProfile(r.uid) }, avEl(r.p || { user_id: r.uid }, r.name),
      h('div', { class: 'nm' }, h('b', {}, r.name), h('span', {}, n + T(' obra(s)')))));
  });
}
const visible = () => works.filter(w => !!w.nsfw === nsfwOn);
function showEmpty(msg) { const e = $('#empty'); e.textContent = msg || ''; e.style.display = msg ? 'block' : 'none'; }
function renderTags() {
  const list = $('#tagList');
  if (list.hasAttribute('aria-busy')) return;
  const count = {};
  visible().forEach(w => (w.tags || []).forEach(t => { t = t.trim().toLowerCase(); if (t) count[t] = (count[t] || 0) + 1; }));
  const top = Object.entries(count).sort((a, b) => b[1] - a[1]).slice(0, 14).map(x => x[0]);
  list.replaceChildren(...top.map(t => h('button', {
    class: 'tag-pill', type: 'button', onclick: () => setTagFilter(t === tagFilter ? '' : t)
  }, t)));
  updateTagControls();
}
function updateTagControls() {
  $('#clearTagFilter').disabled = !tagFilter;
  $('#tagList').querySelectorAll('button').forEach(button => button.setAttribute('aria-pressed', button.textContent === tagFilter));
}
const tagExits = $('#tagExits');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
window.addEventListener('scroll', () => tagExits.replaceChildren(), { passive: true });
function visibleTagCards() {
  const positions = new Map();
  $('#feed').querySelectorAll('.card').forEach(card => {
    const bounds = card.getBoundingClientRect();
    if (bounds.bottom > 0 && bounds.top < window.innerHeight) {
      positions.set(card.dataset.workId, {
        card, bounds, left: card.offsetLeft, top: card.offsetTop, opacity: Number(getComputedStyle(card).opacity)
      });
    }
  });
  return positions;
}
function animateTagCards(previous) {
  const incoming = [];
  for (const [id, { card, bounds, left, top }] of visibleTagCards()) {
    const old = previous.get(id);
    if (!old || old.left !== left || old.top !== top) {
      incoming.push(card);
      continue;
    }
    previous.delete(id);
    const y = old.bounds.top - bounds.top;
    if (y || old.opacity < 1) {
      card.animate([
        { transform: `translateY(${y}px)`, opacity: old.opacity },
        { transform: 'translateY(0)', opacity: 1 }
      ], { duration: 140, easing: 'ease-out' });
    }
  }
  const outgoing = [...previous.values()].filter(({ opacity }) => opacity > 0);
  const exitDuration = 110;
  for (const { card, bounds, opacity } of outgoing) {
    card.getAnimations().forEach(animation => animation.cancel());
    Object.assign(card.style, { left: `${bounds.left}px`, top: `${bounds.top}px`, width: `${bounds.width}px`, height: `${bounds.height}px` });
    tagExits.append(card);
    card.animate([
      { transform: 'translateY(0)', opacity },
      { transform: 'translateY(-5px)', opacity: 0 }
    ], { duration: exitDuration, easing: 'ease-out', fill: 'forwards' }).onfinish = () => card.remove();
  }
  for (const card of incoming) {
    card.inert = true;
    card.animate([
      { transform: 'translateY(7px)', opacity: 0 },
      { transform: 'translateY(-2px)', opacity: 1, offset: .75 },
      { transform: 'translateY(0)', opacity: 1 }
    ], { delay: outgoing.length ? exitDuration : 0, duration: 210, easing: 'ease-out', fill: 'backwards' }).onfinish = () => { card.inert = false; };
  }
}
function setTagFilter(tag) {
  const previous = !reduceMotion.matches && Element.prototype.animate ? visibleTagCards() : null;
  tagFilter = tag;
  updateTagControls();
  renderFeed();
  if (previous) animateTagCards(previous);
}
$('#clearTagFilter').onclick = ev => {
  const target = ev.currentTarget.matches(':focus-visible') && ($('#tagList [aria-pressed="true"]') || $('#tagList button'));
  setTagFilter('');
  if (target) target.focus();
};
function revealFeedCard(feed, card, startHeight) {
  const image = card.querySelector('.art');
  const mask = h('span', { class: 'card-reveal-mask', 'aria-hidden': 'true' });
  card.style.height = `${startHeight}px`;
  card.classList.add('card-revealing', 'card-waiting');
  card.inert = true;
  card.append(mask);
  const finish = () => {
    if (!feed.contains(card)) return;
    mask.remove();
    card.classList.remove('card-revealing', 'card-waiting');
    card.inert = false;
  };
  const reveal = () => {
    if (!feed.contains(card)) return;
    card.classList.remove('card-waiting');
    card.style.removeProperty('height');
    if (reduceMotion.matches) { finish(); return; }
    const endHeight = card.getBoundingClientRect().height;
    const timing = { duration: 280, easing: 'cubic-bezier(.22, .75, .35, 1)' };
    card.animate([{ height: `${startHeight}px` }, { height: `${endHeight}px` }], timing);
    mask.animate([{ opacity: 1 }, { opacity: 1, offset: .4 }, { opacity: 0 }], timing).onfinish = finish;
  };
  if ((image.complete && image.naturalWidth) || image.dataset.failed) reveal();
  else {
    image.addEventListener('load', reveal, { once: true });
    image.addEventListener('error', () => { if (image.dataset.failed) reveal(); });
  }
}
function renderFeed(images) {
  if (feedLoading()) return;
  tagExits.replaceChildren();
  const feed = $('#feed');
  const startHeight = images && !reduceMotion.matches && Element.prototype.animate
    ? feed.querySelector('.skeleton-tile')?.getBoundingClientRect().height : 0;
  const q = query.toLowerCase();
  const list = visible().filter(w => {
    if (tagFilter && !(w.tags || []).map(t => t.toLowerCase()).includes(tagFilter)) return false;
    if (!q) return true;
    return (w.title || '').toLowerCase().includes(q) || (w.author || '').toLowerCase().includes(q) ||
      (w.tags || []).some(t => t.toLowerCase().includes(q));
  });
  const profs = matchProfiles(q); renderProfRes(profs);
  showEmpty(list.length || profs.length ? '' : (visible().length ? T('No hay resultados para esa búsqueda.') : (nsfwOn ? T('Aún no hay obras NSFW publicadas.') : T('Aún no hay obras publicadas.'))));
  shown = list;
  feed._cards = list.map((w, i) => card(w, i, list, images?.get(w.id)));
  layoutFeed(feed);
  if (startHeight) {
    for (const column of feed.children) {
      [...column.children].slice(0, 2).forEach(card => revealFeedCard(feed, card, startHeight));
    }
  }
}
/* masonry in columns: each card goes to the lowest column, no gaps on the right */
let lastCols = 0, layoutT = 0;
const feedCols = f => Math.max(1, parseInt(getComputedStyle(f || $('#feed')).getPropertyValue('--cols')) || 1);
function layoutFeed(feed) {
  feed = feed instanceof Element ? feed : $('#feed');
  if (feed.getAttribute('aria-busy') === 'true') return;
  const cards = feed._cards || [], n = feedCols(feed);
  lastCols = n;
  const cols = Array.from({ length: n }, () => h('div', { class: 'fcol' }));
  const hts = new Array(n).fill(0);
  const cw = Math.max(80, (feed.clientWidth || window.innerWidth) / n);
  cards.forEach(c => {
    const im = c.querySelector('.art');
    const width = im.naturalWidth || im.getAttribute('width');
    const height = im.naturalHeight || im.getAttribute('height');
    const ratio = width ? height / width : 4 / 3;
    let k = 0; for (let j = 1; j < n; j++) if (hts[j] < hts[k]) k = j;
    cols[k].append(c); hts[k] += cw * ratio + 70;
  });
  feed.replaceChildren(...cols);
}
let pressing = false;
['pointerdown'].forEach(ev => document.addEventListener(ev, () => { pressing = true; }, true));
['pointerup', 'pointercancel', 'click'].forEach(ev => document.addEventListener(ev, () => { setTimeout(() => { pressing = false; }, 0); }, true));
function relayoutSoon() { clearTimeout(layoutT); layoutT = setTimeout(() => {
    if (pressing || $('#feed .card-revealing:not(.card-waiting)')) return relayoutSoon();
    layoutFeed($('#feed')); layoutFeed($('#pfFeed')); }, 120); }
window.addEventListener('resize', () => { if (feedCols() !== lastCols) { layoutFeed($('#feed')); layoutFeed($('#pfFeed')); } });
async function report(id) {
  if (user && !confirm(T('¿Reportar esta obra a moderación?'))) return;
  if (!user) {
    const w = works.find(x => x.id === id);
    closeLb();
    const n = $('#contactNote'); n.textContent = T('Para reportar la obra «') + ((w && w.title) || T('sin título')) + T('», escríbeme por X o Discord indicando el motivo.'); n.style.display = 'block';
    return go('contact');
  }
  const { error } = await sb.rpc('report_work', { p_id: id });
  if (error) toast(T('No se pudo reportar: ') + error.message);
  else toast(T(T('Gracias, la obra fue reportada.')));
}

/* ----- contact ----- */
$('#copyDiscord').onclick = async () => {
  try { await navigator.clipboard.writeText('onlynyko'); toast(T('Usuario de Discord copiado: onlynyko')); }
  catch (e) { toast(T('Mi usuario de Discord es: onlynyko')); }
};

/* ----- search and NSFW ----- */
$('#search').addEventListener('input', e => {
  query = e.target.value.trim();
  if ($('#v-profile').classList.contains('on')) go('feed');
  renderFeed();
});
$('#nsfwSw').addEventListener('change', e => {
  if (e.target.checked) { e.target.checked = false; if (load('age18') === '1') setNsfw(true); else $('#ageModal').classList.add('on'); }
  else setNsfw(false);
});
function setNsfw(on) {
  nsfwOn = on; $('#nsfwSw').checked = on; tagFilter = '';
  document.body.classList.toggle('nsfwmode', on);
  setBanner(on);
  renderTags(); renderFeed();
  if ($('#v-profile').classList.contains('on')) showProfile(curUid);
}
$('#ageYes').onclick = () => { store('age18', '1'); $('#ageModal').classList.remove('on'); setNsfw(true); };
$('#ageNo').onclick = () => { $('#ageModal').classList.remove('on'); setNsfw(false); };
