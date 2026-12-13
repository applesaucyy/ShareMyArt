/* ----- profiles ----- */
const PCOL = ['#5b3f94', '#2f6f8f', '#2e7d5b', '#b0507a', '#a8742a', '#4a4a5a'];
const AV_MAX_KB = 90;
let curUid = null;
const profCache = {};
function authorEl(w) {
  const name = w.author || T('anónimo');
  return w.user_id ? h('a', { onclick: () => openProfile(w.user_id) }, name) : name;
}
function avEl(p, name) {
  const letter = () => h('div', { class: 'av' }, (name || '?').trim().charAt(0).toUpperCase());
  if (!p || !p.avatar_v) return letter();
  const src = sb.storage.from('avatars').getPublicUrl(p.user_id + '.webp').data.publicUrl + '?v=' + p.avatar_v;
  return h('img', { class: 'av', src, alt: '', decoding: 'async', onerror: ev => ev.target.replaceWith(letter()) });
}
function openProfile(uid) {
  closeLb();
  if (location.hash === '#u/' + uid) showProfile(uid); else location.hash = 'u/' + uid;
}
let folCount = 0, amFollowing = false;
function paintFollow() {
  const c = $('#pfFol'); if (c) c.textContent = String(folCount);
  const b = $('#pfFollow'); if (b) { b.textContent = amFollowing ? T('Siguiendo') : T('Seguir'); b.classList.toggle('primary', !amFollowing); }
}
async function loadFollowInfo(uid) {
  const cnt = sb.from('follows').select('*', { count: 'exact', head: true }).eq('followed_id', uid);
  const mine = user && user.id !== uid ? sb.from('follows').select('followed_id').eq('follower_id', user.id).eq('followed_id', uid).maybeSingle() : Promise.resolve(null);
  const [c, m] = await Promise.all([cnt, mine]);
  if (curUid !== uid) return;
  folCount = c.count || 0; amFollowing = !!(m && m.data); paintFollow();
}
async function toggleFollow() {
  const uid = curUid; if (!user || !uid || user.id === uid) return;
  const had = amFollowing, b = $('#pfFollow'); b.disabled = true;
  amFollowing = !had; folCount = Math.max(0, folCount + (had ? -1 : 1)); paintFollow();
  const r = had ? await sb.from('follows').delete().eq('follower_id', user.id).eq('followed_id', uid) : await sb.from('follows').insert({ followed_id: uid });
  if (r.error && !/duplicate/i.test(r.error.message)) { amFollowing = had; folCount = Math.max(0, folCount + (had ? 1 : -1)); toast('Error: ' + r.error.message); }
  b.disabled = false; paintFollow();
}
async function showProfile(uid) {
  const first = curUid !== uid; curUid = uid;
  document.querySelectorAll('.view').forEach(v => v.classList.toggle('on', v.id === 'v-profile'));
  if (!(uid in profCache)) {
    const { data } = await sb.from('profiles').select('*').eq('user_id', uid).maybeSingle();
    profCache[uid] = data || null;
  }
  await loadBadges();
  if (curUid !== uid) return;
  applyProfileTheme(profCache[uid]);
  const p = profCache[uid], all = works.filter(w => w.user_id === uid);
  const name = (p && p.name) || (all[0] && all[0].author) || 'Artista';
  const so = p && socialOf(p.social_url);
  $('#pf').replaceChildren(
    h('div', { class: 'pf-top', style: 'background-color:' + PCOL[(p && p.color) || 0] + (p && p.banner_v ? ";background-image:url('" + bnUrl(p) + "')" : '') }),
    h('div', { class: 'pf-main' }, avEl(p, name),
      user && user.id === uid ? h('button', { class: 'btn primary', onclick: openEdit }, T('Editar perfil'))
        : user ? h('button', { class: 'btn primary', id: 'pfFollow', onclick: toggleFollow }, '…') : null),
    h('div', { class: 'pf-info' }, h('h2', {}, name), p && p.bio ? h('p', { class: 'bio' }, p.bio) : null,
      h('div', { class: 'pf-stats' },
        h('div', {}, h('b', {}, String(all.length)), T('Obras')),
        h('div', {}, h('b', {}, String(all.reduce((a, w) => a + (w.like_count || 0), 0))), T('Likes recibidos')),
        h('div', {}, h('b', { id: 'pfFol' }, '–'), T('Seguidores'))),
      so ? h('div', { style: 'margin-top:10px' }, socialLink(so)) : null),
    ...[badgeRow(p, uid)].filter(Boolean));
  loadFollowInfo(uid);
  const list = all.filter(w => !!w.nsfw === nsfwOn), feed = $('#pfFeed');
  shown = list; feed._cards = list.map((w, i) => card(w, i, list)); layoutFeed(feed);
  const e = $('#pfEmpty');
  e.textContent = list.length ? '' : (all.length ? 'No hay obras ' + (nsfwOn ? 'NSFW' : 'SFW') + ' de este artista.' : T('Este artista aún no tiene obras publicadas.'));
  e.style.display = list.length ? 'none' : 'block';
  if (first) window.scrollTo(0, 0);
}
/* ----- profile images ----- */
const BN_W = 1500, BN_H = 500, BN_MAX_KB = 350, AV_PX = 256, BIO_MAX = 160;
const avUrl = p => sb.storage.from('avatars').getPublicUrl(p.user_id + '.webp').data.publicUrl + '?v=' + p.avatar_v;
const bnUrl = p => sb.storage.from('banners').getPublicUrl(p.user_id + '.webp').data.publicUrl + '?v=' + p.banner_v;
const cleanBio = v => v.replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '').replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();

async function encodeWebp(canvas, maxKB) {
  for (let q = 0.88; q >= 0.3; q -= 0.08) {
    const blob = await new Promise(r => canvas.toBlob(r, 'image/webp', q));
    if (blob && blob.type === 'image/webp' && blob.size <= maxKB * 1024) return blob;
  }
  return null;
}
function checkImgFile(f) {
  if (!ALLOWED_TYPES.includes(f.type)) throw new Error(T('Formato no permitido. Usa JPG, PNG, WebP o GIF.'));
  if (f.size > MAX_FILE_MB * 1024 * 1024) throw new Error('El archivo pesa más de ' + MAX_FILE_MB + ' MB.');
}
/* Cropper: drag to move, wheel or bar to zoom. Returns a WebP Blob, or null if cancelled. */
async function cropImage(src, o) {
  let bmp;
  try { bmp = await createImageBitmap(src); } catch (e) { toast(T('No se pudo leer la imagen.')); return null; }
  return new Promise(resolve => {
    const vw = Math.max(200, Math.min(o.aspect > 1 ? 520 : 340, window.innerWidth - 70)), vh = Math.round(vw / o.aspect);
    const minS = Math.max(vw / bmp.width, vh / bmp.height);
    let z = 1, cx = bmp.width / 2, cy = bmp.height / 2;
    const cv = h('canvas', { width: vw * 2, height: vh * 2 }); cv.style.width = vw + 'px'; cv.style.height = vh + 'px';
    const wrap = h('div', { class: 'cr-wrap' }, cv, o.round ? h('div', { class: 'cr-round' }) : null);
    wrap.style.width = vw + 'px'; wrap.style.height = vh + 'px';
    const zoom = h('input', { type: 'range', min: '1', max: '4', step: '0.01', value: '1' });
    const clamp = () => {
      const s = minS * z, hw = vw / (2 * s), hh = vh / (2 * s);
      cx = Math.min(Math.max(cx, hw), bmp.width - hw); cy = Math.min(Math.max(cy, hh), bmp.height - hh);
    };
    const paint = (c, W, H) => {
      const s = minS * z, sw = vw / s, sh = vh / s, g = c.getContext('2d');
      g.imageSmoothingQuality = 'high'; g.clearRect(0, 0, W, H);
      g.drawImage(bmp, cx - sw / 2, cy - sh / 2, sw, sh, 0, 0, W, H);
    };
    const redraw = () => { clamp(); paint(cv, cv.width, cv.height); };
    let drag = null;
    wrap.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY }; wrap.setPointerCapture(e.pointerId); });
    wrap.addEventListener('pointermove', e => {
      if (!drag) return; const s = minS * z;
      cx -= (e.clientX - drag.x) / s; cy -= (e.clientY - drag.y) / s; drag = { x: e.clientX, y: e.clientY }; redraw();
    });
    const end = () => { drag = null; };
    wrap.addEventListener('pointerup', end); wrap.addEventListener('pointercancel', end);
    wrap.addEventListener('wheel', e => { e.preventDefault(); z = Math.min(4, Math.max(1, z - e.deltaY * 0.002)); zoom.value = z; redraw(); }, { passive: false });
    zoom.addEventListener('input', () => { z = +zoom.value; redraw(); });

    const close = v => { m.remove(); bmp.close && bmp.close(); resolve(v); };
    const ok = h('button', { type: 'button', class: 'btn primary', onclick: async () => {
      ok.disabled = true;
      const out = document.createElement('canvas'); out.width = o.outW; out.height = o.outH; paint(out, o.outW, o.outH);
      const blob = await encodeWebp(out, o.maxKB);
      if (!blob) { ok.disabled = false; return toast('La imagen no se pudo reducir al límite de ' + o.maxKB + ' KB. Prueba con otra.'); }
      close(blob);
    } }, 'Aplicar');
    const m = h('div', { class: 'modal on' }, h('div', { class: 'panel', style: 'max-width:' + (vw + 60) + 'px' },
      h('h2', {}, o.title), wrap,
      h('div', { class: 'cr-z' }, h('span', {}, '🔍−'), zoom, h('span', {}, '🔍+')),
      h('small', { class: 'hint' }, T('Arrastra para mover la imagen. ') + (o.hint || '')),
      h('div', { class: 'btns' }, h('button', { type: 'button', class: 'btn', onclick: () => close(null) }, T('Cancelar')), ok)));
    document.body.append(m); redraw();
  });
}

PCOL.forEach((c, i) => $('#pfCols').append(h('label', {}, h('input', { type: 'radio', name: 'pfColor', value: String(i) }), h('span', { class: 'cdot', style: 'background:' + c }))));
$('#navMe').onclick = () => { if (user) openProfile(user.id); };

/* editor state: undefined = no changes, null = remove, {blob,url,src} = new */
let ed = {};
const colorSel = () => +(document.querySelector('input[name=pfColor]:checked') || { value: 0 }).value;
function paintEd() {
  const old = profCache[user.id] || {}, bnEl = $('#edBn');
  let bn = null;
  if (ed.bn) bn = ed.bn.url; else if (ed.bn === undefined && old.banner_v) bn = bnUrl({ user_id: user.id, banner_v: old.banner_v });
  bnEl.style.backgroundColor = PCOL[colorSel()];
  bnEl.style.backgroundImage = bn ? "url('" + bn + "')" : 'none';
  $('#edBnDel').style.display = bn ? '' : 'none';
  $('#edBnAdj').style.display = ed.bn || (ed.bn === undefined && old.banner_v) ? '' : 'none';
  let av = null;
  if (ed.av) av = ed.av.url; else if (ed.av === undefined && old.avatar_v) av = avUrl({ user_id: user.id, avatar_v: old.avatar_v });
  const nm = $('#pfName').value;
  const letter = () => h('div', { class: 'av' }, (nm || '?').trim().charAt(0).toUpperCase());
  $('#edAvImg').replaceChildren(av ? h('img', { class: 'av', src: av, alt: '', onerror: ev => ev.target.replaceWith(letter()) }) : letter());
  $('#edAvDel').style.display = av ? '' : 'none';
}
function freeEd() { [ed.av, ed.bn].forEach(x => x && URL.revokeObjectURL(x.url)); ed = {}; }
function closeEdit() { freeEd(); $('#pfModal').classList.remove('on'); if (user) applyProfileTheme(profCache[user.id]); }
function openEdit() {
  const p = profCache[user.id] || {};
  freeEd();
  $('#pfName').value = p.name || (works.find(w => w.user_id === user.id) || {}).author || '';
  $('#pfBio').value = p.bio || ''; $('#pfSocial').value = p.social_url || '';
  $('#pfBioCnt').textContent = $('#pfBio').value.length + '/' + BIO_MAX;
  document.querySelector('input[name=pfColor][value="' + (p.color || 0) + '"]').checked = true;
  edTheme = { bg: HEX_RE.test(p.bg_color || '') ? p.bg_color : null, bd: HEX_RE.test(p.bd_color || '') ? p.bd_color : null, bt: HEX_RE.test(p.btn_color || '') ? p.btn_color : null };
  paintTheme(false);
  paintEd(); $('#pfModal').classList.add('on');
}
$('#pfCancel').onclick = closeEdit;
$('#pfBio').addEventListener('input', e => { $('#pfBioCnt').textContent = e.target.value.length + '/' + BIO_MAX; });
$('#pfName').addEventListener('input', paintEd);
$('#pfCols').addEventListener('change', paintEd);

async function pickImage(kind, file, reuse) {
  try {
    const isBn = kind === 'bn';
    if (!reuse) checkImgFile(file);
    const blob = await cropImage(file, isBn
      ? { aspect: BN_W / BN_H, outW: BN_W, outH: BN_H, maxKB: BN_MAX_KB, title: 'Ajustar banner', hint: 'Proporción 3:1.' }
      : { aspect: 1, outW: AV_PX, outH: AV_PX, maxKB: AV_MAX_KB, title: 'Ajustar foto de perfil', round: true, hint: 'Se muestra en círculo.' });
    if (!blob) return;
    if (ed[kind]) URL.revokeObjectURL(ed[kind].url);
    ed[kind] = { blob, url: URL.createObjectURL(blob), src: file };
    paintEd();
  } catch (err) { toast(err.message || String(err)); }
}
$('#edBnPick').onclick = () => $('#pfBnFile').click();
$('#edAvPick').onclick = () => $('#pfAvFile').click();
$('#pfBnFile').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) pickImage('bn', f); };
$('#pfAvFile').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) pickImage('av', f); };
/* adjust again: uses the original image just picked, or downloads the current one */
$('#edBnAdj').onclick = async () => {
  try {
    let src = ed.bn && ed.bn.src;
    if (!src) {
      const old = profCache[user.id] || {};
      const r = await fetch(bnUrl({ user_id: user.id, banner_v: old.banner_v }));
      if (!r.ok) throw new Error(T('No se pudo cargar el banner actual.'));
      src = await r.blob();
    }
    pickImage('bn', src, true);
  } catch (err) { toast(err.message || String(err)); }
};
$('#edBnDel').onclick = () => { if (ed.bn) URL.revokeObjectURL(ed.bn.url); ed.bn = null; paintEd(); };
$('#edAvDel').onclick = () => { if (ed.av) URL.revokeObjectURL(ed.av.url); ed.av = null; paintEd(); };

$('#pfForm').addEventListener('submit', async e => {
  e.preventDefault();
  const btn = $('#pfSave'); btn.disabled = true;
  try {
    const old = profCache[user.id] || {};
    const name = clean($('#pfName').value), bio = cleanBio($('#pfBio').value), so = parseSocial($('#pfSocial').value);
    if (name.length < 2 || name.length > MAX_AUTHOR) throw new Error('El nombre debe tener de 2 a ' + MAX_AUTHOR + ' caracteres.');
    if (bio.length > BIO_MAX) throw new Error('La descripción admite hasta ' + BIO_MAX + ' caracteres.');
    const row = { user_id: user.id, name, bio: bio || null, social_url: so ? so.url : null, color: colorSel(), bg_color: edTheme.bg, bd_color: edTheme.bd, btn_color: edTheme.bt,
      avatar_v: old.avatar_v || null, banner_v: old.banner_v || null, updated_at: new Date().toISOString() };
    for (const [kind, bucket, field] of [['av', 'avatars', 'avatar_v'], ['bn', 'banners', 'banner_v']]) {
      const path = user.id + '.webp';
      if (ed[kind]) {
        const up = await sb.storage.from(bucket).upload(path, ed[kind].blob, { contentType: 'image/webp', upsert: true, cacheControl: '31536000' });
        if (up.error) throw up.error;
        row[field] = Date.now();
      } else if (ed[kind] === null && old[field]) {
        const r = await sb.storage.from(bucket).remove([path]);
        if (r.error) throw r.error;
        row[field] = null;
      }
    }
    const { error } = await sb.from('profiles').upsert(row);
    if (error) throw error;
    profCache[user.id] = { ...old, ...row }; closeEdit(); toast(T('Perfil guardado.'));
    showProfile(user.id);
  } catch (err) { toast('No se pudo guardar: ' + (err.message || err)); }
  btn.disabled = false;
});

/* ----- profile badges ----- */
let BADGES = null, badgeErr = ''; // id -> badge (small catalog)
const sqlHint = m => /schema cache|does not exist|relation/i.test(m || '') ? ' (¿ya ejecutaste el SQL de insignias en Supabase?)' : '';
async function loadBadges(force) {
  if (BADGES && !force) return BADGES;
  const { data, error } = await sb.from('badges').select('*');
  if (error) { badgeErr = error.message; BADGES = BADGES || {}; return BADGES; }
  badgeErr = ''; BADGES = {}; (data || []).forEach(b => BADGES[b.id] = b);
  return BADGES;
}
function badgeIcon(b) {
  const src = sb.storage.from('badges').getPublicUrl(b.id + '.png').data.publicUrl + '?v=' + (b.icon_v || 1);
  return h('img', { class: 'bdg-ic', src, alt: '', decoding: 'async', loading: 'lazy', onerror: ev => ev.target.replaceWith(h('div', { class: 'bdg-ic ph' }, '★')) });
}
const HEX_RE = /^#[0-9a-f]{6}$/i;
function badgeStyle(b) {
  const c = b && b.color;
  return c && HEX_RE.test(c) ? 'background:linear-gradient(135deg,' + c + '66,' + c + '26),rgba(36,16,56,.85);border-color:' + c : '';
}
function badgeInfo(b) {
  return h('div', { class: 'bdg-tx' }, h('b', {}, b.name), h('span', {}, b.description || (b.kind === 'achievement' ? 'Logro' : 'Comunidad')));
}
function badgeRow(p, uid) {
  const mine = !!user && user.id === uid;
  const slots = [1, 2].map(n => {
    const b = p && BADGES && BADGES[p['badge' + n]];
    if (b) return h('div', Object.assign({ class: 'bdg' + (mine ? ' mine' : ''), title: b.description || b.name, style: badgeStyle(b) }, mine ? { onclick: () => openBadgePick(n) } : {}), badgeIcon(b), badgeInfo(b));
    return mine ? h('button', { class: 'bdg add', type: 'button', onclick: () => openBadgePick(n) }, h('span', { class: 'bdg-plus' }, '+'), 'Añadir insignia') : null;
  });
  return slots.some(Boolean) ? h('div', { class: 'pf-badges' }, slots) : null;
}
let bdSlot = 0;
async function openBadgePick(slot) {
  if (!user) return;
  bdSlot = slot;
  $('#bdModal').classList.add('on');
  $('#bdHint').textContent = 'Casilla ' + slot + ' de 2. Elige una de tus insignias.';
  const grid = $('#bdGrid');
  grid.replaceChildren(h('small', { class: 'hint' }, 'Cargando…'));
  await loadBadges(!BADGES || !Object.keys(BADGES).length);
  if (badgeErr) { grid.replaceChildren(h('small', { class: 'hint' }, 'No se pudo cargar el catálogo: ' + badgeErr + sqlHint(badgeErr))); return; }
  const { data, error } = await sb.from('user_badges').select('badge_id').eq('user_id', user.id);
  if (error) { grid.replaceChildren(h('small', { class: 'hint' }, 'No se pudieron cargar tus insignias: ' + error.message + sqlHint(error.message))); return; }
  const p = profCache[user.id] || {}, other = p['badge' + (slot === 1 ? 2 : 1)];
  const ids = (data || []).map(r => r.badge_id).filter(id => BADGES[id] && id !== other);
  grid.replaceChildren(...(ids.length ? ids.map(id => h('button', { class: 'bdg pick' + (p['badge' + slot] === id ? ' sel' : ''), type: 'button', style: badgeStyle(BADGES[id]), onclick: () => setBadge(id) }, badgeIcon(BADGES[id]), badgeInfo(BADGES[id])))
    : [h('small', { class: 'hint' }, 'Aún no tienes insignias para mostrar.')]));
}
async function setBadge(id) {
  const old = profCache[user.id] || {};
  const name = old.name || (works.find(w => w.user_id === user.id) || {}).author || 'Artista';
  const row = { user_id: user.id, name, color: old.color || 0, ['badge' + bdSlot]: id, updated_at: new Date().toISOString() };
  const { error } = await sb.from('profiles').upsert(row);
  if (error) { toast('No se pudo guardar la insignia: ' + (error.message || error)); return; }
  profCache[user.id] = { ...old, ...row };
  $('#bdModal').classList.remove('on'); showProfile(user.id);
}
$('#bdNone').onclick = () => setBadge(null);
$('#bdClose').onclick = () => $('#bdModal').classList.remove('on');

/* ----- badge admin ----- */
const bdaUid = () => { const t = $('#bdaUid').value.trim(); return UUID_RE.test(t) ? t : $('#bdaUser').value; };
async function loadBdAdmin() {
  if (!isAdmin) return;
  await loadBadges(true);
  const { data: ps } = await sb.from('profiles').select('user_id,name');
  const map = new Map();
  (ps || []).forEach(p => map.set(p.user_id, p.name || ''));
  works.forEach(w => { if (w.user_id && !map.get(w.user_id)) map.set(w.user_id, w.author || ''); });
  const sel = $('#bdaUser'), keep = sel.value;
  sel.replaceChildren(...[...map].sort((a, b) => a[1].localeCompare(b[1])).map(([id, n]) => h('option', { value: id }, (n || 'Sin nombre') + ' · ' + id.slice(0, 8))));
  if (keep && map.has(keep)) sel.value = keep;
  const all = Object.values(BADGES), by = k => all.filter(b => b.kind === k).sort((a, b) => a.name.localeCompare(b.name));
  $('#bdaBadge').replaceChildren(
    h('optgroup', { label: 'Comunidad' }, by('community').map(b => h('option', { value: b.id }, b.name))),
    h('optgroup', { label: 'Logros' }, by('achievement').map(b => h('option', { value: b.id }, b.name))));
  bdaRenderCat(); bdaRefresh();
  if (badgeErr) toast('Insignias: ' + badgeErr + sqlHint(badgeErr));
}
async function bdaRefresh() {
  const uid = bdaUid(), box = $('#bdaOwned');
  if (!uid) { box.replaceChildren(); return; }
  const { data, error } = await sb.from('user_badges').select('badge_id').eq('user_id', uid);
  if (error) { box.replaceChildren(h('small', { class: 'hint' }, 'Error: ' + error.message)); return; }
  box.replaceChildren(...(data || []).map(r => h('span', { class: 'bda-chip' }, (BADGES[r.badge_id] || { name: r.badge_id }).name,
    h('button', { type: 'button', title: 'Quitar', onclick: async () => {
      const { error } = await sb.from('user_badges').delete().eq('user_id', uid).eq('badge_id', r.badge_id);
      if (error) { toast('Error: ' + error.message); return; }
      delete profCache[uid]; bdaRefresh();
    } }, '✕'))));
  if (!data || !data.length) box.append(h('small', { class: 'hint' }, 'Este usuario no tiene insignias.'));
}
$('#bdaUser').addEventListener('change', bdaRefresh);
$('#bdaUid').addEventListener('change', bdaRefresh);
$('#bdaGive').onclick = async ev => {
  const uid = bdaUid(), badge = $('#bdaBadge').value;
  if (!uid || !badge) { toast(T('Elige un usuario y una insignia.')); return; }
  ev.target.disabled = true;
  const { error } = await sb.from('user_badges').insert({ user_id: uid, badge_id: badge });
  ev.target.disabled = false;
  if (error) { toast(error.code === '23505' ? 'Ya tiene esa insignia.' : 'No se pudo dar la insignia: ' + error.message); return; }
  toast(T('Insignia otorgada.')); delete profCache[uid]; bdaRefresh();
};
let bdaIconFor = null;
function bdaRenderCat() {
  const list = Object.values(BADGES || {}).sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name));
  const saveColor = async (b, c) => {
    const { error } = await sb.from('badges').update({ color: c }).eq('id', b.id);
    if (error) { toast('No se pudo guardar el color: ' + error.message + sqlHint(error.message)); return; }
    b.color = c; toast(c ? 'Color guardado.' : 'Color quitado.'); bdaRenderCat();
  };
  $('#bdaCat').replaceChildren(...list.map(b => h('div', { class: 'bdg', style: 'max-width:none;margin-bottom:8px;' + badgeStyle(b) }, badgeIcon(b), badgeInfo(b),
    h('div', { style: 'margin-left:auto;display:flex;gap:6px;align-items:center;flex:none' },
      h('input', { type: 'color', value: b.color && HEX_RE.test(b.color) ? b.color : '#a58bd6', title: 'Color del contenedor', style: 'width:34px;height:34px;border:0;background:none;padding:0;cursor:pointer', onchange: ev => saveColor(b, ev.target.value.toLowerCase()) }),
      b.color ? h('button', { type: 'button', class: 'btn', title: 'Quitar color', onclick: () => saveColor(b, null) }, '✕') : null,
      h('button', { type: 'button', class: 'btn', onclick: () => { bdaIconFor = b; $('#bdaFile').click(); } }, 'Icono')))));
}
$('#bdaFile').addEventListener('change', async ev => {
  const f = ev.target.files[0], b = bdaIconFor; ev.target.value = '';
  if (!f || !b) return;
  if (f.type !== 'image/png') { toast(T('El icono debe ser PNG.')); return; }
  if (f.size > 30 * 1024) { toast('El icono pesa ' + Math.round(f.size / 1024) + ' KB; el máximo es 30 KB.'); return; }
  const up = await sb.storage.from('badges').upload(b.id + '.png', f, { contentType: 'image/png', upsert: true, cacheControl: '31536000' });
  if (up.error) { toast(T('No se pudo subir: ') + up.error.message); return; }
  const v = Date.now();
  const { error } = await sb.from('badges').update({ icon_v: v }).eq('id', b.id);
  if (error) { toast('Subido, pero no se pudo actualizar: ' + error.message); return; }
  b.icon_v = v; toast(T('Icono actualizado.')); bdaRenderCat();
});


/* ----- profile colors (only visible when entering that profile) ----- */
let edTheme = { bg: null, bd: null, bt: null };
function readableBg(hex) {
  let [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)), k = 0;
  while ((0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 > 0.45 && k++ < 30) { r *= .92; g *= .92; b *= .92; }
  return '#' + [r, g, b].map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
}
function applyProfileTheme(p) {
  const sec = $('#v-profile');
  if (p && HEX_RE.test(p.bg_color || '')) document.body.style.background = readableBg(p.bg_color);
  else document.body.style.removeProperty('background');
  if (p && HEX_RE.test(p.bd_color || '')) { sec.style.setProperty('--pbd', p.bd_color); sec.setAttribute('data-pbd', ''); }
  else { sec.style.removeProperty('--pbd'); sec.removeAttribute('data-pbd'); }
  if (p && HEX_RE.test(p.btn_color || '')) {
    const c = p.btn_color, lum = (0.2126 * parseInt(c.slice(1, 3), 16) + 0.7152 * parseInt(c.slice(3, 5), 16) + 0.0722 * parseInt(c.slice(5, 7), 16)) / 255;
    sec.style.setProperty('--pbtn', c); sec.style.setProperty('--pbtnt', lum > 0.55 ? '#241038' : '#ffffff'); sec.setAttribute('data-pbtn', '');
  } else { sec.style.removeProperty('--pbtn'); sec.style.removeProperty('--pbtnt'); sec.removeAttribute('data-pbtn'); }
}
function paintTheme(preview) {
  $('#pfBgCol').value = edTheme.bg || '#7a5cb0';
  $('#pfBdCol').value = edTheme.bd || '#a58bd6';
  $('#pfBgClr').style.display = edTheme.bg ? '' : 'none';
  $('#pfBdClr').style.display = edTheme.bd ? '' : 'none';
  $('#pfBtCol').value = edTheme.bt || '#5b3f94';
  $('#pfBtClr').style.display = edTheme.bt ? '' : 'none';
  if (preview) applyProfileTheme({ bg_color: edTheme.bg, bd_color: edTheme.bd, btn_color: edTheme.bt });
}
$('#pfBgCol').addEventListener('input', e => { edTheme.bg = e.target.value.toLowerCase(); paintTheme(true); });
$('#pfBdCol').addEventListener('input', e => { edTheme.bd = e.target.value.toLowerCase(); paintTheme(true); });
$('#pfBgClr').onclick = () => { edTheme.bg = null; paintTheme(true); };
$('#pfBdClr').onclick = () => { edTheme.bd = null; paintTheme(true); };
$('#pfBtCol').addEventListener('input', e => { edTheme.bt = e.target.value.toLowerCase(); paintTheme(true); });
$('#pfBtClr').onclick = () => { edTheme.bt = null; paintTheme(true); };
