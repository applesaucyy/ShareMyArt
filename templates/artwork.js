function card(w, i, list, image = thumbImg(w.image_path, {}, relayoutSoon)) {
  const title = w.title || T('Sin título');
  image.className = 'art'; image.alt = w.title || '';
  image.classList.toggle('lb-background-thumbnail', lbBackgroundId === String(w.id));
  const wrap = h('button', {
    class: 'wrap', type: 'button', 'aria-label': T('Ver obra: ') + title, 'aria-haspopup': 'dialog',
    onclick: ev => { lbList = list; openLb(i, ev.currentTarget); }
  }, image, h('span', { class: 'art-detail-icon', 'aria-hidden': 'true' }));
  const rep = h('button', { class: 'ic report', title: T('Reportar'), onclick: () => report(w.id) }, icon('report', '⚑'));
  return h('div', { class: 'card', 'data-work-id': w.id }, wrap,
    h('div', { class: 'cap' }, h('div', { class: 't' }, title), h('span', {}, T('por '), authorEl(w)),
      h('div', { class: 'acts' }, likeBtn(w), shareBtn(w), rep)));
}

function artworkDetailsFor(w, onReport) {
  const social = socialOf(w.social_url);
  const link = social ? socialLink(social) : null;
  if (link) {
    link.classList.add('lb-source');
    link.setAttribute('aria-label', T('Fuente') + ': ' + social.name);
  }
  const description = typeof w.description === 'string' ? w.description.trim() : '';
  const tags = (w.tags || []).map(t => h('button', {
    class: 'chip', type: 'button', onclick: () => { closeLb(); go('feed'); setTagFilter(t); window.scrollTo(0, 0); }
  }, '#' + t));
  const details = [
    h('header', {}, h('h2', { class: 'lbt', id: 'lbTitle' }, w.title || T('Sin título')),
      h('div', { class: 'lba' }, T('Por: '), authorEl(w))),
    tags.length ? h('div', { class: 'lb-tags' }, tags) : null,
    description ? h('p', { class: 'lb-description' }, description) : null,
    h('div', { class: 'lbacts' },
      likeBtn(w, 'btn'),
      shareBtn(w, 'btn'),
      h('button', { class: 'btn report', type: 'button', onclick: onReport }, icon('report', '⚑'), h('span', {}, T('Reportar'))),
      link),
    isAdmin ? h('div', {}, h('div', { class: 'lbh' }, 'Admin: edita los tags'), tagEditor(w, () => { renderTags(); })) : null
  ];
  return details.filter(Boolean);
}
