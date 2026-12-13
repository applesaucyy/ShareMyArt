/* ----- image viewer ----- */
let lbI = -1, lbId = null, lbTrigger = null;
let lbMotion = null, lbNavigation = null, lbBackgroundId = null;
const lbThumbnailFades = new Map();
const canAnimateLb = () => !reduceMotion.matches && typeof Element.prototype.animate === 'function';
const lbParts = () => [$('#lbShade'), $('#lbStage'), $('#lb .lbside'), $('#lbClose')];
function lbFrame(image) {
  const { left, top, right, bottom, width, height } = image.getBoundingClientRect();
  if (!width || !height || bottom <= 0 || top >= window.innerHeight || right <= 0 || left >= window.innerWidth) return null;
  return {
    left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px`,
    borderRadius: getComputedStyle(image.closest('.wrap') || image).borderRadius
  };
}
function fadeLbParts(parts, opening, opacities = []) {
  return parts.map((part, index) => part.animate([
    { opacity: opening ? 0 : opacities[index] }, { opacity: opening ? 1 : 0 }
  ], {
    duration: index < 2 ? (opening ? 300 : 280) : (opening ? 230 : 180),
    delay: opening && index > 1 ? 55 : 0,
    easing: 'ease-out', fill: opening ? 'backwards' : 'forwards'
  }));
}
function makeLbFlight(src, frame) {
  const image = h('img', { class: 'lb-flight', src, alt: '', 'aria-hidden': 'true' });
  Object.assign(image.style, frame);
  $('#lb').append(image);
  return image;
}
function lbThumbnail(workId) {
  return $(`.view.on .card[data-work-id="${CSS.escape(String(workId))}"] .art`);
}
function fadeLbThumbnail(thumbnail, hidden, animate) {
  const pending = lbThumbnailFades.get(thumbnail);
  const alreadyHidden = thumbnail.classList.contains('lb-background-thumbnail');
  if (alreadyHidden === hidden && (animate || !pending)) return;
  const from = animate ? Number(getComputedStyle(thumbnail).opacity) : 0;
  pending?.cancel();
  lbThumbnailFades.delete(thumbnail);
  thumbnail.classList.toggle('lb-background-thumbnail', hidden);
  const to = hidden ? 0 : 1;
  if (!animate || from === to) return;
  const fade = thumbnail.animate([{ opacity: from }, { opacity: to }], { duration: 200, easing: 'ease-out' });
  lbThumbnailFades.set(thumbnail, fade);
  fade.onfinish = () => { if (lbThumbnailFades.get(thumbnail) === fade) lbThumbnailFades.delete(thumbnail); };
}
function positionLbThumbnail(thumbnail, behavior) {
  const bounds = thumbnail.getBoundingClientRect();
  const header = $('.bar');
  const top = getComputedStyle(header).position === 'sticky' ? Math.max(0, header.getBoundingClientRect().bottom) : 0;
  const space = window.innerHeight - top;
  if (bounds.top >= top && bounds.bottom <= window.innerHeight) {
    if (behavior === 'instant') window.scrollTo({ top: window.scrollY, behavior });
    return;
  }
  const inset = Math.max(8, (space - bounds.height) / 2);
  window.scrollTo({ top: window.scrollY + bounds.top - top - inset, behavior });
}
function syncLbBackground(workId, { fade = false, scroll, image } = {}) {
  lbBackgroundId = String(workId);
  document.querySelectorAll('.card .lb-background-thumbnail').forEach(thumbnail => {
    if (thumbnail.closest('.card').dataset.workId !== lbBackgroundId) fadeLbThumbnail(thumbnail, false, fade);
  });
  const thumbnail = lbThumbnail(workId);
  if (!thumbnail) return null;
  fadeLbThumbnail(thumbnail, true, fade);
  if (scroll) {
    if (!thumbnail.naturalWidth && !thumbnail.hasAttribute('width') && image?.naturalWidth) {
      thumbnail.width = image.naturalWidth;
      thumbnail.height = image.naturalHeight;
    }
    thumbnail.loading = 'eager';
    positionLbThumbnail(thumbnail, scroll);
  }
  return thumbnail;
}
function releaseLbFlight(motion) {
  motion.observer?.disconnect();
  motion.listeners?.abort();
  motion.animation?.cancel();
  motion.flight?.remove();
  motion.flight = null;
  motion.image?.classList.remove('lb-hidden-image');
}
function clearLbMotion() {
  if (!lbMotion) return;
  releaseLbFlight(lbMotion);
  lbMotion.fades.forEach(animation => animation.cancel());
  lbMotion = null;
}
function enterLb(image, thumbnail, origin) {
  const motion = lbMotion = { image, fades: fadeLbParts(lbParts(), true) };
  if (!origin) return;
  const previewSrc = thumbnail.currentSrc;
  motion.flight = makeLbFlight(previewSrc, origin);
  image.classList.add('lb-hidden-image');
  motion.listeners = new AbortController();
  const options = { signal: motion.listeners.signal };
  function followImageSize() {
    if (lbMotion !== motion || !motion.flight || !image.naturalWidth) return;
    if (!motion.animation) {
      const destination = lbFrame(image);
      if (!destination) return;
      motion.observer?.disconnect();
      motion.animation = motion.flight.animate([origin, destination], { duration: 300, easing: 'cubic-bezier(.22, .7, .3, 1)', fill: 'forwards' });
      motion.animation.onfinish = () => { motion.arrived = true; followImageSize(); };
    }
    if (motion.arrived && image.complete) releaseLbFlight(motion);
  }
  image.addEventListener('load', followImageSize, options);
  image.addEventListener('error', () => {
    if (image.src !== previewSrc) image.src = previewSrc;
    else releaseLbFlight(motion);
  }, options);
  if (typeof ResizeObserver === 'function') {
    motion.observer = new ResizeObserver(followImageSize);
    motion.observer.observe(image);
  }
  followImageSize();
}
function openLb(i, trigger = document.activeElement, navigation = null) {
  if (i < 0 || i >= lbList.length) return;
  const lb = $('#lb');
  const opening = !lb.classList.contains('on');
  const animate = opening && canAnimateLb();
  const thumbnail = opening ? trigger?.querySelector('.art') : null;
  const origin = animate && thumbnail?.complete && thumbnail.naturalWidth && thumbnail.currentSrc ? lbFrame(thumbnail) : null;
  const previousId = lbId;
  if (!navigation) clearLbNavigation();
  clearLbMotion();
  if (opening) lbTrigger = trigger;
  lbI = i;
  const w = lbList[i]; lbId = w.id;
  const previousImage = $('#lbImg');
  const img = navigation?.image || previousImage;
  if (navigation) {
    img.id = 'lbImg';
    previousImage.replaceWith(img);
  } else {
    img.removeAttribute('src');
    img.src = imgUrl(w.image_path);
  }
  img.alt = w.title || '';
  const multi = lbList.length > 1;
  $('#lbPrev').style.display = multi ? '' : 'none'; $('#lbNext').style.display = multi ? '' : 'none';
  const needLogin = fn => async () => { if (!user) closeLb(); await fn(); if ($('#lb').classList.contains('on')) { const k = lbList.findIndex(x => x.id === lbId); if (k >= 0) openLb(k); else closeLb(); } };
  const info = h('div', { class: 'lb-info-content' }, artworkDetailsFor(w, needLogin(() => report(w.id))));
  $('#lbInfo').replaceChildren(info);
  lb.classList.add('on'); document.body.style.overflow = 'hidden';
  if (thumbnail) syncLbBackground(w.id);
  else if (!opening && previousId !== w.id) {
    const fade = canAnimateLb();
    syncLbBackground(w.id, { fade, scroll: fade ? 'smooth' : 'instant', image: img });
  }
  setPageTitle(w);
  if (/^(#w\/.*)?$/.test(location.hash)) history.replaceState(null, '', '#w/' + workSlug(w));
  if (cmWorkId !== w.id) {
    cmWorkId = w.id; clearReply(); $('#cmInput').value = ''; $('#cmInput').style.height = '';
    if (!navigation) { $('#lbScroll').scrollTop = 0; lb.scrollTop = 0; }
    loadComments(w.id, navigation);
  }
  cmChrome();
  if (animate) enterLb(img, thumbnail, origin);
  if (opening) $('#lbClose').focus({ preventScroll: true });
}
/* ----- comments ----- */
let cmWorkId = null, cmData = [], cmReply = null, cmLoadVersion = 0;
const cmCache = new Map(); // work_id -> { t, data }
function cmChrome() {
  const ta = $('#cmInput'); ta.disabled = !user;
  ta.placeholder = user ? T('Escribe un comentario…') : T('Entra a tu cuenta para comentar.');
  $('#cmSend').textContent = T('Enviar'); $('#cmSend').disabled = !user;
}
function cachedComments(id) {
  const hit = cmCache.get(id);
  return hit && Date.now() - hit.t < 60000 ? hit.data : null;
}
async function requestComments(id) {
  try {
    return await sb.from('comments').select('id,user_id,body,created_at,parent_id').eq('work_id', id).order('created_at', { ascending: true }).limit(200);
  } catch (error) { return { error }; }
}
function resizeLbComments(list, from) {
  if (!from || !canAnimateLb()) return;
  const to = list.getBoundingClientRect().height;
  if (from === to) return;
  list.classList.add('cm-resizing');
  list.animate([{ height: `${from}px` }, { height: `${to}px` }],
    { duration: 180, easing: 'ease-out' }).onfinish = () => list.classList.remove('cm-resizing');
}
async function loadComments(id, navigation) {
  const version = ++cmLoadVersion;
  const list = $('#cmList');
  list.getAnimations?.().forEach(animation => animation.cancel());
  list.classList.remove('cm-resizing');
  list.style.removeProperty('min-height');
  $('#cmH').textContent = T('Comentarios');
  const previousHeight = navigation?.commentHeight || 0;
  const cached = cachedComments(id);
  if (cached) { cmData = cached.slice(); renderComments(); resizeLbComments(list, previousHeight); return; }
  cmData = [];
  if (!navigation?.commentsResult) {
    if (previousHeight) list.style.minHeight = `${previousHeight}px`;
    list.replaceChildren(h('div', { class: 'cm-empty' }, T('Cargando…')));
  }
  const { data, error } = navigation?.commentsResult || await (navigation?.comments || requestComments(id));
  if (id !== cmWorkId || version !== cmLoadVersion) return;
  const from = list.style.minHeight ? list.getBoundingClientRect().height : previousHeight;
  list.style.removeProperty('min-height');
  if (error) list.replaceChildren(h('div', { class: 'cm-empty' }, T('No se pudieron cargar los comentarios.')));
  else { cmData = data || []; cmCache.set(id, { t: Date.now(), data: cmData.slice() }); renderComments(); }
  resizeLbComments(list, from);
}
function clearReply() { cmReply = null; $('#cmRep').hidden = true; }
function startReply(c, name) {
  cmReply = { id: c.id, name };
  $('#cmRepTxt').textContent = T('Respondiendo a ') + name; $('#cmRep').hidden = false;
  const ta = $('#cmInput');
  if (!ta.value.trim()) ta.value = c.parent_id ? '@' + name + ' ' : '';
  ta.focus(); ta.dispatchEvent(new Event('input'));
}
function renderComments() {
  $('#cmH').textContent = T('Comentarios') + (cmData.length ? ' (' + cmData.length + ')' : '');
  const box = $('#cmList');
  if (!cmData.length) { box.replaceChildren(h('div', { class: 'cm-empty' }, T('Aún no hay comentarios.'))); return; }
  const byId = new Map(cmData.map(c => [c.id, c])), kids = new Map(), roots = [];
  const rootOf = c => { let p = c, n = 0; while (p.parent_id && byId.has(p.parent_id) && n++ < 50) p = byId.get(p.parent_id); return p; };
  cmData.forEach(c => { const r = rootOf(c); if (r === c) roots.push(c); else { if (!kids.has(r.id)) kids.set(r.id, []); kids.get(r.id).push(c); } });
  box.replaceChildren(...roots.map(r => h('div', { class: 'cm-thread' }, cmItem(r, false),
    kids.has(r.id) ? h('div', { class: 'cm-kids' }, ...kids.get(r.id).map(k => cmItem(k, true))) : null)));
}
async function sendComment() {
  const ta = $('#cmInput'), body = ta.value.trim(), id = cmWorkId, rp = cmReply;
  if (!user) return toast(T('Entra a tu cuenta para comentar.'));
  if (!body || !id) return;
  $('#cmSend').disabled = true;
  const row = { work_id: id, body }; if (rp) row.parent_id = rp.id;
  const { data, error } = await sb.from('comments').insert(row).select('id,user_id,body,created_at,parent_id').single();
  $('#cmSend').disabled = !user;
  if (error) return toast(error.message);
  ta.value = ''; ta.style.height = ''; clearReply();
  if (id !== cmWorkId) return;
  cmData.push(data); cmCache.set(id, { t: Date.now(), data: cmData.slice() }); renderComments();
  const mine = [...$('#cmList').querySelectorAll('.cm')].pop(); if (mine) mine.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}
async function delComment(c) {
  const hasKids = cmData.some(x => x.parent_id === c.id);
  if (!confirm(T(hasKids ? '¿Borrar este comentario y sus respuestas?' : '¿Borrar este comentario?'))) return;
  const { error } = await sb.from('comments').delete().eq('id', c.id);
  if (error) return toast(error.message);
  const gone = new Set([c.id]); let grew = true;
  while (grew) { grew = false; cmData.forEach(x => { if (x.parent_id && gone.has(x.parent_id) && !gone.has(x.id)) { gone.add(x.id); grew = true; } }); }
  cmData = cmData.filter(x => !gone.has(x.id));
  if (cmReply && gone.has(cmReply.id)) clearReply();
  cmCache.set(cmWorkId, { t: Date.now(), data: cmData.slice() }); renderComments();
}
$('#cmRepX').onclick = clearReply;
$('#cmSend').onclick = sendComment;
$('#cmInput').addEventListener('input', e => { const t = e.target; t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight, 120) + 'px'; });
$('#cmInput').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && matchMedia('(pointer:fine)').matches) { e.preventDefault(); sendComment(); } });

function closeLb(returnToArtwork = false) {
  const thumbnail = returnToArtwork ? lbThumbnail(lbId) : null;
  if (thumbnail) positionLbThumbnail(thumbnail, 'instant');
  clearLbNavigation();
  clearLbMotion();
  setPageTitle(null);
  if (/^#w\//.test(location.hash)) history.replaceState(null, '', location.href.split('#')[0]);
  cmWorkId = null; clearReply(); $('#lb').classList.remove('on'); document.body.style.overflow = ''; lbI = -1; lbId = null;
  lbBackgroundId = null;
  lbThumbnailFades.forEach(animation => animation.cancel());
  lbThumbnailFades.clear();
  document.querySelectorAll('.card .lb-background-thumbnail').forEach(image => image.classList.remove('lb-background-thumbnail'));
  const focusTarget = thumbnail?.closest('.wrap') || lbTrigger;
  if (focusTarget?.isConnected) focusTarget.focus({ preventScroll: true });
  lbTrigger = null;
}
function dismissLb() {
  if (lbMotion?.closing) return;
  if (!canAnimateLb()) { closeLb(true); return; }
  const parts = lbParts();
  const opacities = parts.map(part => getComputedStyle(part).opacity);
  const image = $('#lbImg');
  const current = lbMotion?.flight || image;
  const source = current.currentSrc || current.src;
  const from = lbMotion?.flight || image.naturalWidth ? lbFrame(current) : null;
  const opacity = getComputedStyle(current).opacity;
  const thumbnail = syncLbBackground(lbId, { scroll: 'instant', image });
  const destination = thumbnail ? lbFrame(thumbnail) : null;
  clearLbNavigation();
  clearLbMotion();
  const motion = lbMotion = { closing: true, image, fades: fadeLbParts(parts, false, opacities) };
  if (from && destination && source) {
    motion.flight = makeLbFlight(source, from);
    image.classList.add('lb-hidden-image');
    motion.animation = motion.flight.animate([{ ...from, opacity }, { ...destination, opacity: 1 }],
      { duration: 280, easing: 'cubic-bezier(.4, 0, .65, 1)', fill: 'forwards' });
  }
  motion.fades[0].onfinish = () => { if (lbMotion === motion) closeLb(true); };
}
function settleLbMotion() {
  if (lbNavigation?.animations.length) clearLbNavigation();
  if (lbMotion?.closing) closeLb(true);
  else if (lbMotion?.flight) releaseLbFlight(lbMotion);
}
window.addEventListener('resize', settleLbMotion);
$('#lb').addEventListener('scroll', ev => { if (ev.currentTarget.scrollTop && lbMotion?.flight) settleLbMotion(); }, { passive: true });
function clearLbNavigation() {
  if (!lbNavigation) return;
  const navigation = lbNavigation;
  lbNavigation = null;
  navigation.animations.forEach(animation => animation.cancel());
  navigation.outgoing?.remove();
  navigation.outgoingInfo?.remove();
  navigation.info?.classList.remove('lb-info-changing');
  if (navigation.image.classList.contains('lb-slide-active')) {
    navigation.image.classList.remove('lb-slide-active');
    ['left', 'top', 'width', 'height'].forEach(prop => navigation.image.style.removeProperty(prop));
  }
  navigation.stage?.style.removeProperty('height');
  $('#lbStage').removeAttribute('aria-busy');
}
function positionLbSlide(image, bounds, container) {
  Object.assign(image.style, {
    left: `${bounds.left - container.left}px`, top: `${bounds.top - container.top}px`,
    width: `${bounds.width}px`, height: `${bounds.height}px`
  });
}
async function slideLb(navigation) {
  const entrance = lbMotion?.animation;
  if (entrance?.playState === 'running') await entrance.finished.catch(() => {});
  if (lbNavigation !== navigation) return;

  const stage = navigation.stage = $('#lbStage');
  const info = navigation.info = $('#lbInfo');
  const oldImage = lbMotion?.flight || $('#lbImg');
  const oldInfo = info.firstElementChild;
  const from = oldImage.getBoundingClientRect(), stageBox = stage.getBoundingClientRect();
  const infoHeight = info.getBoundingClientRect().height;
  navigation.commentHeight = $('#cmList').getBoundingClientRect().height;
  openLb(navigation.index, undefined, navigation);
  const endStage = stage.getBoundingClientRect();
  const to = navigation.image.getBoundingClientRect();
  const endInfoHeight = info.getBoundingClientRect().height;
  const distance = Math.min(Math.max(stageBox.width * .14, 32), 110) * navigation.direction;
  const slide = { duration: 360, easing: 'ease-in-out', fill: 'both' };

  stage.style.height = `${endStage.height}px`;
  positionLbSlide(navigation.image, to, endStage);
  navigation.image.classList.add('lb-slide-active');
  if (from.width && from.height && oldImage.naturalWidth) {
    oldImage.removeAttribute('id');
    oldImage.className = 'lb-slide-copy';
    oldImage.alt = '';
    oldImage.setAttribute('aria-hidden', 'true');
    positionLbSlide(oldImage, from, stageBox);
    stage.append(oldImage);
    navigation.outgoing = oldImage;
    navigation.animations.push(oldImage.animate([
      { transform: 'translate3d(0, 0, 0)', opacity: 1 }, { transform: `translate3d(${-distance}px, 0, 0)`, opacity: 0 }
    ], slide));
  }
  if (endStage.height !== stageBox.height) {
    navigation.animations.push(stage.animate([{ height: `${stageBox.height}px` }, { height: `${endStage.height}px` }], slide));
  }
  if (oldInfo) {
    const newInfo = info.firstElementChild;
    oldInfo.querySelectorAll('[id]').forEach(el => el.removeAttribute('id'));
    oldInfo.classList.add('lb-info-copy');
    oldInfo.inert = true;
    oldInfo.setAttribute('aria-hidden', 'true');
    info.classList.add('lb-info-changing');
    info.append(oldInfo);
    navigation.outgoingInfo = oldInfo;
    navigation.animations.push(oldInfo.animate([{ opacity: 1 }, { opacity: 0 }], slide));
    navigation.animations.push(newInfo.animate([{ opacity: 0 }, { opacity: 1 }], slide));
    if (endInfoHeight !== infoHeight) {
      navigation.animations.push(info.animate([{ height: `${infoHeight}px` }, { height: `${endInfoHeight}px` }], slide));
    }
  }
  const arrival = navigation.image.animate([
    { transform: `translate3d(${distance}px, 0, 0)`, opacity: 0 }, { transform: 'translate3d(0, 0, 0)', opacity: 1 }
  ], slide);
  navigation.animations.push(arrival);
  arrival.onfinish = () => {
    if (lbNavigation !== navigation) return;
    const next = navigation.next;
    clearLbNavigation();
    if (next) prepareLbSlide(next.index, next.direction);
  };
}
function prepareLbSlide(index, direction) {
  const work = lbList[index];
  const image = new Image();
  const navigation = lbNavigation = { index, direction, image, animations: [] };
  if (!cachedComments(work.id)) {
    navigation.comments = requestComments(work.id).then(result => { navigation.commentsResult = result; return result; });
  }
  $('#lbStage').setAttribute('aria-busy', 'true');
  image.src = imgUrl(work.image_path);
  image.decode().catch(async () => {
    if (lbNavigation !== navigation) return;
    const thumbnail = lbThumbnail(work.id);
    if (thumbnail?.naturalWidth) {
      image.src = thumbnail.currentSrc;
      await image.decode().catch(() => {});
    }
  }).then(() => { if (lbNavigation === navigation) slideLb(navigation); });
}
function navLb(direction) {
  if (lbMotion?.closing || lbList.length < 2) return;
  const found = lbList.findIndex(work => work.id === lbId);
  const current = found < 0 ? lbI : found;
  const requested = lbNavigation?.next?.index ?? lbNavigation?.index ?? current;
  const index = (requested + direction + lbList.length) % lbList.length;
  if (!canAnimateLb()) { openLb(index); return; }
  if (lbNavigation?.animations.length) {
    lbNavigation.next = index === lbNavigation.index ? null : { index, direction };
    return;
  }
  clearLbNavigation();
  if (index !== current) prepareLbSlide(index, direction);
}
$('#lbClose').onclick = dismissLb;
$('#lbPrev').onclick = () => navLb(-1);
$('#lbNext').onclick = () => navLb(1);
$('#lb').addEventListener('click', e => { if (e.target.id === 'lb' || e.target.id === 'lbStage') dismissLb(); });
document.addEventListener('keydown', e => {
  const lb = $('#lb');
  if (!lb.classList.contains('on')) return;
  if (e.key === 'Escape') { dismissLb(); return; }
  if (e.key === 'Tab') {
    const controls = [...lb.querySelectorAll('button:not(:disabled), a[href], input:not(:disabled), textarea:not(:disabled)')].filter(el => el.getClientRects().length);
    const boundary = e.shiftKey ? controls[0] : controls.at(-1);
    if (document.activeElement === boundary || !lb.contains(document.activeElement)) {
      e.preventDefault();
      (e.shiftKey ? controls.at(-1) : controls[0])?.focus();
    }
    return;
  }
  if (['INPUT', 'TEXTAREA'].includes(e.target.tagName)) return;
  if (e.key === 'ArrowLeft') navLb(-1); else if (e.key === 'ArrowRight') navLb(1);
});
