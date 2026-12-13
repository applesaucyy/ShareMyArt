/* ----- validation and tags ----- */
const clean = v => v.replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim();
function parseTags(str) {
  const out = [];
  for (const raw of str.split(',')) {
    const t = clean(raw).toLowerCase().replace(/^#+/, '').replace(/ /g, '-');
    if (!t) continue;
    if (!TAG_RE.test(t)) throw new Error('Tag no válido: "' + raw.trim() + '". Usa 2 a 20 caracteres: letras, números, - o _.');
    if (!out.includes(t)) out.push(t);
  }
  if (out.length > MAX_TAGS) throw new Error(T('Máximo 8 tags.'));
  return out;
}
/* social link: only X, Instagram or TikTok, always over https */
function parseSocial(str) {
  str = clean(str || '');
  if (!str) return null;
  if (str.length > 200) throw new Error(T('El enlace de red social es demasiado largo (máx. 200 caracteres).'));
  let u;
  try { u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(str) ? str : 'https://' + str); }
  catch (e) { throw new Error(T('El enlace de red social no es válido.')); }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error(T('El enlace de red social debe empezar con https://'));
  if (u.username || u.password || u.port) throw new Error(T('El enlace de red social no es válido.'));
  const host = u.hostname.toLowerCase();
  const net = SOCIALS.find(([d]) => host === d || host.endsWith('.' + d));
  if (!net) throw new Error(T('Solo se aceptan enlaces de X (Twitter), Instagram o TikTok.'));
  if (u.pathname.length < 2) throw new Error(T('Pon el enlace a tu perfil o publicación, no solo al sitio principal.'));
  const url = 'https://' + host + u.pathname + u.search;
  if (url.length > 200 || !/^https:\/\/([a-z0-9-]+\.)*(x\.com|twitter\.com|instagram\.com|tiktok\.com)(\/[^\s<>"']*)?$/i.test(url))
    throw new Error(T('El enlace de red social contiene caracteres no permitidos.'));
  return { url, name: net[1] };
}
function socialOf(u) { try { return parseSocial(u); } catch (e) { return null; } }
const socialLink = so => h('a', { class: 'btn', href: so.url, target: '_blank', rel: 'noopener noreferrer nofollow' }, '🔗 ' + so.name + ' ↗');
function updCounters() {
  document.querySelectorAll('[data-count]').forEach(el => {
    el.textContent = $('#' + el.dataset.count).value.length + '/' + el.dataset.max;
  });
}
document.querySelectorAll('[data-count]').forEach(el => $('#' + el.dataset.count).addEventListener('input', updCounters));
updCounters();

/* tag editor (admins only; the database also enforces it) */
function tagEditor(w, onDone) {
  const box = h('div', { class: 'tagedit' });
  async function save(tags) {
    if (tags.length > MAX_TAGS) return toast(T('Máximo 8 tags.'));
    const { data, error } = await sb.from('works').update({ tags }).eq('id', w.id).select('id');
    if (error) return toast('Error: ' + error.message);
    if (!data || !data.length) return toast(T('No tienes permiso para editar tags.'));
    w.tags = tags; draw(); if (onDone) onDone();
  }
  function draw() {
    box.replaceChildren();
    (w.tags || []).forEach(t => box.append(h('span', { class: 'chip' }, '#' + t,
      h('button', { type: 'button', title: T('Quitar tag'), onclick: () => save((w.tags || []).filter(x => x !== t)) }, '×'))));
    const inp = h('input', { type: 'text', placeholder: T('+ añadir'), maxlength: '20' });
    inp.addEventListener('keydown', ev => {
      if (ev.key !== 'Enter') return;
      ev.preventDefault();
      try { const add = parseTags(inp.value); if (add.length) save([...new Set([...(w.tags || []), ...add])]); }
      catch (e) { toast(e.message); }
    });
    box.append(inp);
  }
  draw(); return box;
}

/* ----- upload ----- */
$('#upFile').addEventListener('change', e => {
  const f = e.target.files[0], p = $('#upPrev');
  if (!f) { p.style.display = 'none'; return; }
  p.src = URL.createObjectURL(f); p.style.display = 'block';
});
async function toWebp(file) {
  const bmp = await createImageBitmap(file);
  const side = Math.max(bmp.width, bmp.height);
  if (side < MIN_SIDE) throw new Error('La imagen es muy pequeña (mínimo ' + MIN_SIDE + ' px de lado largo).');
  if (side > 12000) throw new Error(T('La imagen es demasiado grande (máximo 12000 px).'));
  return encodeArtWebp(bmp, 1600, 0.85, 1.9 * 1024 * 1024);
}
async function encodeArtWebp(bmp, maxSide, q0, maxBytes) {
  const s = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  let blob;
  for (let q = q0; q >= 0.45; q -= 0.1) {
    blob = await new Promise(r => c.toBlob(r, 'image/webp', q));
    if (blob && blob.size <= maxBytes) break;
  }
  return blob;
}
$('#upForm').addEventListener('submit', async e => {
  e.preventDefault();
  if (!user) return openAuth();
  const file = $('#upFile').files[0]; if (!file) return;
  let title, author, tags, social;
  try {
    if (!ALLOWED_TYPES.includes(file.type)) throw new Error(T('Formato no permitido. Usa JPG, PNG, WebP o GIF.'));
    if (file.size > MAX_FILE_MB * 1024 * 1024) throw new Error('El archivo pesa más de ' + MAX_FILE_MB + ' MB.');
    title = clean($('#upTitle').value); author = clean($('#upAuthor').value);
    if (title.length < 3 || title.length > MAX_TITLE) throw new Error('El título debe tener de 3 a ' + MAX_TITLE + ' caracteres.');
    if (author.length < 2 || author.length > MAX_AUTHOR) throw new Error('El autor debe tener de 2 a ' + MAX_AUTHOR + ' caracteres.');
    tags = parseTags($('#upTags').value);
    if (!tags.length) throw new Error(T('Agrega al menos 1 tag.'));
    social = parseSocial($('#upSocial').value);
  } catch (err) { return toast(err.message); }
  const btn = $('#upBtn'); btn.disabled = true; btn.textContent = T('Subiendo...');
  try {
    const blob = await toWebp(file);
    if (!blob || blob.size > 2 * 1024 * 1024) throw new Error(T('La imagen sigue pesando más de 2 MB. Prueba con una más pequeña.'));
    const ext = blob.type === 'image/webp' ? 'webp' : 'png';
    const path = user.id + '/' + crypto.randomUUID() + '.' + ext;
    const up = await sb.storage.from(BUCKET).upload(path, blob, { contentType: blob.type, upsert: false, cacheControl: '31536000' });
    if (up.error) throw up.error;
    try {
      const tb = await encodeArtWebp(await createImageBitmap(file), 600, 0.75, 150 * 1024);
      if (tb) await sb.storage.from(BUCKET).upload(thumbPath(path), tb, { contentType: 'image/webp', upsert: true, cacheControl: '31536000' });
    } catch (e) { console.warn('miniatura', e); }
    const ins = await sb.from('works').insert({
      user_id: user.id, title, author,
      tags, nsfw: document.querySelector('input[name=upNsfw]:checked').value === '1',
      image_path: path, social_url: social ? social.url : null, status: isAdmin ? ST.APPROVED : ST.PENDING
    });
    if (ins.error) { await sb.storage.from(BUCKET).remove([path, thumbPath(path)]); throw ins.error; }
    $('#upForm').reset(); $('#upPrev').style.display = 'none'; updCounters();
    toast(isAdmin ? '¡Obra publicada!' : '¡Listo! Tu obra quedó en revisión y aparecerá cuando sea aprobada.');
    go('feed'); loadWorks();
  } catch (err) { toast(T('No se pudo subir: ') + (err.message || err)); }
  btn.disabled = false; btn.textContent = T('Enviar a revisión');
});

/* ----- add user (admins only; the real check is done by the Edge Function) ----- */
function genPass() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  const r = crypto.getRandomValues(new Uint32Array(12));
  return Array.from(r, n => chars[n % chars.length]).join('');
}
$('#nuGen').onclick = () => { $('#nuPass').value = genPass(); };
$('#pwGen').onclick = () => { $('#pwPass').value = genPass(); };
$('#pwForm').addEventListener('submit', async e => {
  e.preventDefault();
  const email = $('#pwEmail').value.trim(), password = $('#pwPass').value, out = $('#pwResult');
  out.textContent = ''; $('#pwSubmit').disabled = true;
  const { error } = await sb.rpc('admin_set_password', { p_email: email, p_password: password });
  $('#pwSubmit').disabled = false;
  if (error) { out.textContent = 'Error: ' + error.message; return; }
  out.textContent = 'Contraseña cambiada. Correo: ' + email + ' · Nueva contraseña: ' + password;
  $('#pwForm').reset(); toast(T('Contraseña cambiada.'));
});
$('#newUserForm').addEventListener('submit', async e => {
  e.preventDefault();
  const email = $('#nuEmail').value.trim(), password = $('#nuPass').value, name = $('#nuName').value.trim();
  const out = $('#nuResult'); out.textContent = '';
  $('#nuSubmit').disabled = true;
  const { error } = await sb.rpc('admin_create_user', { p_email: email, p_password: password, p_name: name });
  $('#nuSubmit').disabled = false;
  if (error) { out.textContent = 'Error: ' + error.message; return; }
  out.textContent = 'Usuario creado. Correo: ' + email + ' · Contraseña: ' + password;
  $('#newUserForm').reset();
  toast(T('Usuario creado.'));
});

/* ----- moderation ----- */
/* Admin: creates the thumbnail (_t.webp) of every work that doesn't have one yet. Safe to run again:
   it only processes the missing ones and never touches the original image. */
async function genThumbs() {
  const btn = $('#thumbBtn'), msg = $('#thumbMsg');
  if (!isAdmin) return;
  btn.disabled = true;
  try {
    const { data: ws, error } = await sb.from('works').select('image_path');
    if (error) throw error;
    const folders = [...new Set(ws.map(w => w.image_path.split('/')[0]))], have = new Set();
    for (const f of folders) {
      const { data, error: e } = await sb.storage.from(BUCKET).list(f, { limit: 1000 });
      if (e) throw e;
      (data || []).forEach(o => have.add(f + '/' + o.name));
    }
    const todo = ws.filter(w => have.has(w.image_path) && !have.has(thumbPath(w.image_path)));
    let ok = 0, fail = 0, firstErr = '';
    for (const w of todo) {
      msg.textContent = 'Procesando ' + (ok + fail + 1) + ' de ' + todo.length + '…';
      try {
        const r = await fetch(imgUrl(w.image_path));
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const tb = await encodeArtWebp(await createImageBitmap(await r.blob()), 600, 0.75, 150 * 1024);
        if (!tb) throw new Error('no se pudo convertir');
        const up = await sb.storage.from(BUCKET).upload(thumbPath(w.image_path), tb, { contentType: 'image/webp', upsert: false, cacheControl: '31536000' });
        if (up.error && !/exist|duplicate/i.test(up.error.message)) throw up.error;
        noThumb.delete(w.image_path); ok++;
      } catch (e) { fail++; if (!firstErr) firstErr = e.message || String(e); }
    }
    msg.textContent = todo.length
      ? 'Listo: ' + ok + ' creadas' + (fail ? ', ' + fail + ' con error (' + firstErr + ')' : '') + '.'
      : 'Todas las obras ya tienen miniatura.';
  } catch (e) { msg.textContent = 'Error: ' + (e.message || e); }
  btn.disabled = false;
}
$('#thumbBtn').addEventListener('click', genThumbs);
/* Reload the interface icons with a fresh URL to bypass the browser cache. */
async function reloadIcons() {
  const btn = $('#icBtn'), msg = $('#icMsg');
  if (!isAdmin) return;
  btn.disabled = true; msg.textContent = 'Recargando…';
  let ok = 0, fail = 0;
  const bust = Date.now();
  await Promise.all(Object.values(ICON).map(async u => {
    try { const r = await fetch(u, { cache: 'reload' }); r.ok ? ok++ : fail++; } catch (e) { fail++; }
  }));
  /* the <img> already on screen: I change their src with ?v= so they show the new one right away */
  document.querySelectorAll('img.ic-img[data-ic]').forEach(im => { im.src = ICON[im.dataset.ic] + '?v=' + bust; });
  /* the ones that had fallen back to the emoji (because the PNG was missing) get painted again */
  document.querySelectorAll('[data-like]').forEach(paintLike);
  $('#bellIc').replaceChildren(icon('bell', '🔔'));
  msg.textContent = 'Listo: ' + ok + ' íconos recargados' + (fail ? ', ' + fail + ' no se encontraron' : '') + '.';
  btn.disabled = false;
}
$('#icBtn').addEventListener('click', reloadIcons);
let statsOnce = false;
async function loadStats() {
  const box = $('#admStats'); box.textContent = 'Cargando…';
  const { data, error } = await sb.rpc('admin_stats');
  if (error) { box.textContent = 'Error: ' + error.message; return; }
  const card = (n, l) => h('div', { class: 'stc' }, h('b', {}, String(n)), l);
  const wk = data.weeks || [], max = Math.max(1, ...wk.map(x => x.works));
  box.replaceChildren(
    h('div', { class: 'stg' }, card(data.works_total, 'Obras publicadas'), card(data.works_pending, 'Obras pendientes'), card(data.users_total, 'Usuarios'),
      card(data.active_7d, 'Activos 7 días'), card(data.active_30d, 'Activos 30 días'), card(data.likes_total, 'Likes'), card(data.comments_total, 'Comentarios')),
    h('div', { class: 'hint' }, 'Por semana (últimas 8): obras publicadas · usuarios nuevos · comentarios'),
    ...wk.map(x => h('div', { class: 'wk' }, h('span', {}, x.week), h('i', { style: 'width:' + Math.round(x.works / max * 100) + '%' }), h('span', {}, x.works + ' · ' + x.users + ' · ' + x.comments))),
    h('div', { class: 'hint' }, '“Activos” cuenta usuarios con cuenta que iniciaron sesión en ese periodo; no incluye visitantes sin cuenta.'));
}
$('#statsBtn').onclick = loadStats;
async function loadMod() {
  if (!statsOnce && isAdmin) { statsOnce = true; loadStats(); }
  fillAdmTo();
  const list = $('#modList'); list.replaceChildren(); $('#modMsg').textContent = 'Cargando...';
  const { data, error } = await sb.from('works').select('*')
    .or('status.eq.' + ST.PENDING + ',reported.eq.true').order('created_at', { ascending: true });
  if (error) { $('#modMsg').textContent = 'Error: ' + error.message; return; }
  $('#modMsg').textContent = data.length ? data.length + ' pendiente(s) o reportada(s)' : 'Nada por revisar.';
  data.forEach(w => {
    const badges = h('div', {}, h('span', { class: 'badge' }, w.status), w.nsfw ? h('span', { class: 'badge' }, 'NSFW') : null, w.reported ? h('span', { class: 'badge' }, '⚑ reportada') : null);
    const act = (label, cls, fn) => h('button', { class: 'btn ' + cls, onclick: async ev => { ev.target.disabled = true; await fn(); loadMod(); loadWorks(); } }, label);
    list.append(h('div', { class: 'mod-item' },
      thumbImg(w.image_path, { alt: '' }),
      h('div', { class: 'info' }, badges, h('div', {}, h('b', {}, w.title || T('Sin título'))), h('div', {}, 'por ' + (w.author || '')),
        socialOf(w.social_url) ? h('div', {}, socialLink(socialOf(w.social_url))) : null,
        tagEditor(w),
        h('div', { class: 'btns' },
          act('Aprobar', 'primary', () => setStatus(w.id, ST.APPROVED, false)),
          act('Rechazar', '', async () => { const r = prompt('Razón del rechazo (la verá el artista):'); if (r === null) return; await setStatus(w.id, ST.REJECTED, false, r.trim().slice(0, 300) || null); }),
          act('Eliminar', 'danger', () => del(w))))));
  });
}
async function setStatus(id, status, reported, reason) {
  const row = { status, reported };
  if (status === ST.REJECTED) row.reject_reason = reason || null;
  const { error } = await sb.from('works').update(row).eq('id', id);
  if (error) toast('Error: ' + error.message);
}
async function del(w) {
  if (!confirm('¿Eliminar esta obra para siempre?')) return;
  const { error } = await sb.from('works').delete().eq('id', w.id);
  if (error) return toast('Error: ' + error.message);
  await sb.storage.from(BUCKET).remove([w.image_path, thumbPath(w.image_path)]);
}
