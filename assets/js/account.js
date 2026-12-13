/* ----- auth ----- */
function openAuth() { $('#authModal').classList.add('on'); }
$('#aCancel').onclick = () => $('#authModal').classList.remove('on');
$('#authForm').addEventListener('submit', async e => {
  e.preventDefault();
  const email = $('#aEmail').value.trim(), password = $('#aPass').value;
  $('#aSubmit').disabled = true;
  const { error } = await sb.auth.signInWithPassword({ email, password });
  if (error) toast(error.message === 'Invalid login credentials' ? T('Correo o contraseña incorrectos.') : error.message);
  else { $('#authModal').classList.remove('on'); $('#aPass').value = ''; }
  $('#aSubmit').disabled = false;
});
$('#authBtn').onclick = async () => {
  if (user) { await sb.auth.signOut(); toast(T('Sesión cerrada.')); } else openAuth();
};
/* ----- likes ----- */
const myLikes = new Set();
async function loadMyLikes() {
  myLikes.clear();
  if (user) { const uid = user.id; try { const { data } = await sb.from('likes').select('work_id').eq('user_id', uid); if (user && user.id === uid) (data || []).forEach(r => myLikes.add(r.work_id)); } catch (e) {} }
  document.querySelectorAll('[data-like]').forEach(paintLike);
}
function paintLike(el) {
  const w = works.find(x => x.id === el.dataset.like), on = myLikes.has(el.dataset.like), n = (w && w.like_count) || 0;
  const label = T('Me gusta');
  const text = n ? String(n) : (el.classList.contains('btn') ? label : '');
  el.classList.toggle('on', on);
  el.setAttribute('aria-label', n ? label + ', ' + n : label);
  el.setAttribute('aria-pressed', on);
  el.replaceChildren(icon(on ? 'likeOn' : 'like', on ? '♥' : '♡'), ...(text ? [h('span', { class: 'lk-count' }, text)] : []));
}
function likeBtn(w, cls) {
  const b = h('button', { class: (cls || 'ic') + ' lk', type: 'button', 'data-like': w.id, title: T('Me gusta'), onclick: ev => { ev.stopPropagation(); toggleLike(w); } });
  paintLike(b); return b;
}
async function toggleLike(w) {
  if (!user) return toast(T('Entra a tu cuenta para dar like.'));
  const had = myLikes.has(w.id);
  const apply = d => { d ? myLikes.delete(w.id) : myLikes.add(w.id); w.like_count = Math.max(0, (w.like_count || 0) + (d ? -1 : 1)); document.querySelectorAll('[data-like="' + w.id + '"]').forEach(paintLike); };
  apply(had);
  const r = had ? await sb.from('likes').delete().eq('user_id', user.id).eq('work_id', w.id) : await sb.from('likes').insert({ user_id: user.id, work_id: w.id });
  if (r.error && !/duplicate/i.test(r.error.message)) { apply(!had); toast('Error: ' + r.error.message); }
}

/* ----- notifications ----- */
let notifs = [], notifCh = null, actx = null;
const AC = window.AudioContext || window.webkitAudioContext;
document.addEventListener('pointerdown', () => { try { actx = actx || new AC(); actx.resume(); } catch (e) {} }, { once: true });
function beep() {
  try {
    actx = actx || new AC(); const t = actx.currentTime, o = actx.createOscillator(), g = actx.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(880, t); o.frequency.setValueAtTime(1320, t + .12);
    g.gain.setValueAtTime(.15, t); g.gain.exponentialRampToValueAtTime(.001, t + .4);
    o.connect(g); g.connect(actx.destination); o.start(t); o.stop(t + .42);
  } catch (e) {}
}
function ago(d) {
  const m = Math.floor((Date.now() - new Date(d)) / 60000);
  if (m < 1) return T('ahora'); if (m < 60) return m + ' min'; if (m < 1440) return Math.floor(m / 60) + ' h'; return Math.floor(m / 1440) + ' d';
}
$('#bellIc').replaceChildren(icon('bell', '🔔'));
function paintBell() { $('#bellDot').style.display = notifs.some(n => !n.read) ? 'block' : 'none'; }
async function startNotifs() {
  if (notifCh) { sb.removeChannel(notifCh); notifCh = null; }
  $('#bell').style.display = user ? '' : 'none';
  $('#notifPanel').classList.remove('on'); notifs = []; paintBell();
  if (!user) return;
  const { data } = await sb.from('notifications').select('*').order('created_at', { ascending: false }).limit(50);
  notifs = data || []; paintBell(); renderNotifs();
  notifCh = sb.channel('notif-' + user.id).on('postgres_changes',
    { event: 'INSERT', schema: 'public', table: 'notifications', filter: 'user_id=eq.' + user.id },
    p => { notifs.unshift(p.new); notifs = notifs.slice(0, 50); paintBell(); renderNotifs(); beep(); }).subscribe();
}
function renderNotifs() {
  const box = $('#notifList');
  if (!notifs.length) { box.replaceChildren(h('div', { class: 'none' }, T('No tienes notificaciones.'))); return; }
  box.replaceChildren(...notifs.map(n => {
    const t = n.work_title || T('sin título'); let ico = ['nAdmin', '📢'], body;
    if (n.type === 'like') { ico = ['nLike', '❤']; body = [h('b', {}, n.actor_name || T('Alguien')), T(' le dio like a «') + t + '»']; }
    else if (n.type === 'approved') { ico = ['nOk', '✅']; body = [T('Tu obra «') + t + T('» fue publicada.')]; }
    else if (n.type === 'rejected') { ico = ['nNo', '❌']; body = [T('Tu obra «') + t + T('» fue rechazada.'), n.message ? h('small', {}, T('Razón: ') + n.message) : null]; }
    else if (n.type === 'comment') { ico = ['nComment', '🗨️']; body = [h('b', {}, n.actor_name || T('Alguien')), T(' comentó tu obra «') + t + '»', n.message ? h('small', {}, n.message) : null]; }
    else if (n.type === 'follow') { ico = ['nFollow', '👤']; body = [h('b', {}, n.actor_name || T('Alguien')), T(' empezó a seguirte.')]; }
    else if (n.type === 'reply') { ico = ['nReply', '💬']; body = [h('b', {}, n.actor_name || T('Alguien')), T(' respondió a tu comentario en «') + t + '»', n.message ? h('small', {}, n.message) : null]; }
    else body = [h('b', {}, T('Administración: ')), n.message || ''];
    const k = n.work_id ? works.findIndex(x => x.id === n.work_id) : -1;
    const toProf = n.type === 'follow' && n.actor_id;
    return h('div', { class: 'ni' + (n._new ? ' new' : '') + (k >= 0 || toProf ? ' go' : ''), onclick: toProf ? () => { $('#notifPanel').classList.remove('on'); openProfile(n.actor_id); } : k >= 0 ? () => { $('#notifPanel').classList.remove('on'); go('feed'); lbList = works; openLb(k); } : null },
      h('div', { class: 'ico' }, icon(ico[0], ico[1])), h('div', {}, ...body, h('small', {}, ago(n.created_at))));
  }));
}
$('#bell').addEventListener('click', async ev => {
  ev.stopPropagation(); const p = $('#notifPanel'), open = !p.classList.contains('on');
  p.classList.toggle('on', open); if (!open) return;
  notifs.forEach(n => { n._new = !n.read; }); renderNotifs();
  const ids = notifs.filter(n => !n.read).map(n => n.id);
  if (ids.length) { notifs.forEach(n => { n.read = true; }); paintBell(); await sb.from('notifications').update({ read: true }).in('id', ids); }
});
document.addEventListener('click', e => { if (!e.target.closest('#notifPanel')) $('#notifPanel').classList.remove('on'); });
function fillAdmTo() {
  const sel = $('#admTo'); if (sel.options.length > 1) return;
  sel.replaceChildren(h('option', { value: '' }, 'Todos los usuarios'), ...allProfiles.filter(p => p.name).sort((a, b) => a.name.localeCompare(b.name)).map(p => h('option', { value: p.user_id }, p.name)));
}
$('#admSend').addEventListener('click', async () => {
  const msg = $('#admMsg').value.trim(), to = $('#admTo').value, note = $('#admMsgNote');
  if (!isAdmin || !msg) return;
  const ids = to ? [to] : allProfiles.map(p => p.user_id);
  const { error } = await sb.from('notifications').insert(ids.map(id => ({ user_id: id, type: 'admin', message: msg })));
  note.textContent = error ? 'Error: ' + error.message : 'Enviado a ' + ids.length + ' usuario(s).';
  if (!error) $('#admMsg').value = '';
});

async function onSession(session) {
  user = session ? session.user : null;
  isAdmin = false;
  if (user) {
    const { data } = await sb.from('admins').select('user_id').eq('user_id', user.id).maybeSingle();
    isAdmin = !!data;
  }
  $('#authBtn').textContent = user ? T('Salir') : T('Entrar');
  $('#navMod').style.display = isAdmin ? '' : 'none';
  if (!user && ($('#v-upload').classList.contains('on') || $('#v-mod').classList.contains('on'))) go('feed');
  renderFeed();
  $('#navMe').style.display = user ? '' : 'none';
  startNotifs(); loadMyLikes();
  if ($('#v-profile').classList.contains('on')) showProfile(curUid);
}
/* Supabase notifies "SIGNED_IN" again every time you come back to the tab;
   we only redraw if the user really changed (logging in/out) */
let lastUid;
sb?.auth.onAuthStateChange((_ev, session) => {
  const uid = session ? session.user.id : null;
  if (uid === lastUid) return;
  lastUid = uid;
  setTimeout(() => onSession(session), 0);
});
