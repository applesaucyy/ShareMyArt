/* ----- home ----- */
(async () => {
  await loadWorks();
  if (!sb) return;
  loadProfiles();
  route(); window.addEventListener('hashchange', route);
  const { data } = await sb.auth.getSession();
  if (data.session) onSession(data.session);
})();
