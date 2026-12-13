function cmItem(c, isReply) {
  const p = allProfiles.find(x => x.user_id === c.user_id), name = (p && p.name) || T('Usuario');
  const del = user && (c.user_id === user.id || isAdmin) ? h('button', { class: 'cm-x', type: 'button', 'aria-label': T('Borrar'), title: T('Borrar'), onclick: () => delComment(c) }, '✕') : null;
  const rbtn = user ? h('button', { class: 'cm-act', type: 'button', onclick: () => startReply(c, name) }, T('Responder')) : null;
  return h('article', { class: 'cm' + (isReply ? ' cm-reply' : '') }, avEl(p, name),
    h('div', { class: 'cm-b' },
      h('div', { class: 'cm-n' }, h('button', { class: 'cm-author', type: 'button', title: name, onclick: () => openProfile(c.user_id) }, name),
        h('time', { class: 'cm-t', datetime: c.created_at }, ago(c.created_at)), del),
      h('p', { class: 'cm-txt' }, c.body), rbtn));
}
