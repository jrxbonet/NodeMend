// Product extras. Each operation is enforced and confirmed in main, not by this UI.
(() => {
  let privacyPlan = null;
  // A finished operation is shown as a short labelled list, not as raw data.
  const report = (selector, result, title) => { const box = $(selector); box.hidden = false; box.innerHTML = (title ? `<h3>${esc(title)}</h3>` : '') + kvList(result); };
  const pick = async selector => { if (!DESKTOP) return; const result = await window.tidy.recoveryPickDestination(); if (result) $(selector).value = result; };
  async function engines() {
    if (!DESKTOP) return;
    try {
      const s = await window.tidy.recoveryStatus();
      $('#rec-engines').textContent = `PhotoRec: ${s.bundled.ok ? 'ready' : 'unavailable'} · Drive recovery GUI: ${s.gui.ok ? 'ready' : 'not included on this platform'} · Microsoft engine: ${s.windowsFileRecovery.ok ? 'ready' : 'not installed / not supported'}`;
      $('#rec-launch').hidden = !s.gui.ok;
      $('#rec-winfr').hidden = s.platform !== 'win32';
    } catch (e) { gateFailure('Recovery engine check', e); }
  }
  $('#rec-refresh').onclick = engines;
  $('#rec-launch').onclick = () => runTask('Open drive recovery', () => window.tidy.recoveryLaunch({}));
  $('#rec-pick-image').onclick = async () => { if (DESKTOP) { const p = await window.tidy.recoveryPickImage(); if (p) $('#rec-source').value = p; } };
  $('#rec-pick-destination').onclick = () => pick('#rec-destination');
  $('#rec-run').onclick = async () => {
    const sets = { photos: ['jpg', 'png'], documents: ['pdf', 'doc', 'docx'], all: ['jpg', 'png', 'pdf', 'doc', 'docx', 'zip'] };
    const r = await runTask('Recover from disk image', id => window.tidy.recoveryRun({ id, kind: 'image', source: $('#rec-source').value, destination: $('#rec-destination').value, fileTypes: sets[$('#rec-types').value] }));
    if (r) { report('#rec-result', r, 'Recovery result'); toast('Recovery finished. The result is shown below.'); }
  };
  $('#rec-winfr-run').onclick = async () => {
    const r = await runTask('Microsoft file recovery', id => window.tidy.recoveryRun({ id, kind: 'winfr', source: $('#rec-drive-source').value.trim(), destination: $('#rec-drive-destination').value.trim(), mode: $('#rec-mode').value, filters: $('#rec-filters').value.split(',').map(s => s.trim()).filter(Boolean) }));
    if (r) { report('#rec-result', r, 'Recovery result'); toast('Recovery finished. The result is shown below.'); }
  };
  $('#rec-store').onclick = () => DESKTOP && window.tidy.open('https://apps.microsoft.com/detail/9n26s50ln705');
  $('#disk-pick').onclick = () => pick('#disk-root');
  $('#cloud-pick').onclick = () => pick('#cloud-root');
  async function analyze(input, output) {
    if (!$(input).value.trim()) return notify('Choose a folder first.\n\nUse “Choose folder” to pick the folder to measure.');
    const r = await runTask('Analyze storage', id => window.tidy.diskAnalyze({ id, root: $(input).value }));
    if (!r) return;
    const notes = [r.truncated ? 'The scan limit was reached, so the totals cover only part of the folder.' : '', r.cancelled ? 'The scan was cancelled before it finished.' : ''].filter(Boolean).join(' ');
    $(output).innerHTML = `<div class="card"><div class="stat-big">${fmtBytes(r.totalSize)} <small>in ${Number(r.filesScanned || 0).toLocaleString()} files</small></div>${notes ? `<p class="hint">${esc(notes)}</p>` : ''}</div>`
      + ((r.largestFiles || []).length ? `<div class="card" style="padding:0;overflow:hidden">${table([{ key: 'path', label: 'Largest files' }, { label: 'Size', render: f => fmtBytes(f.size) }], r.largestFiles)}</div>` : '<div class="card muted">No files were found in this folder.</div>');
  }
  $('#disk-run').onclick = () => analyze('#disk-root', '#disk-results');
  $('#cloud-analyze').onclick = () => analyze('#cloud-root', '#cloud-results');
  $('#privacy-scan').onclick = async () => {
    const r = await runTask('Scan privacy data', () => window.tidy.privacyScan()); if (!r) return; privacyPlan = r;
    $('#privacy-results').innerHTML = '<div class="rows">' + (r.profiles || []).map(p => `<label class="row-item"><input type="checkbox" class="privacy-profile" data-id="${esc(p.id)}" checked><span class="grow"><b>${esc(p.browser)}</b><div class="hint">${Number(p.history || 0).toLocaleString()} history entries, ${Number(p.trackerCookies || 0).toLocaleString()} tracker cookies</div></span></label>`).join('') + '</div>'
      + ((r.warnings || []).length ? `<p class="hint">${esc(r.warnings.join(' '))}</p>` : '');
    if (!r.engineAvailable) $('#privacy-results').innerHTML = '<p class="hint">This build cannot read browser databases, so privacy cleaning is unavailable here.</p>';
    else if (!r.profiles?.length) $('#privacy-results').innerHTML = '<p class="hint">No supported browser profile was found, or the browsers are still open. Close your browsers and scan again.</p>';
  };
  $('#privacy-clean').onclick = async () => {
    if (!privacyPlan) return notify('Scan closed browser profiles first.');
    const profiles = $$('.privacy-profile:checked').map(p => ({ id: p.dataset.id, history: true, trackerCookies: true }));
    if (!profiles.length) return notify('Tick at least one browser profile to clear.');
    const r = await runTask('Clear selected privacy data', () => window.tidy.privacyClean({ sessionId: privacyPlan.sessionId, profiles }));
    privacyPlan = null; if (r) { report('#privacy-results', r, 'Privacy data cleared'); toast('Privacy data cleared.'); }
  };
  async function performance() {
    if (!DESKTOP) return;
    try {
      const rows = await window.tidy.performanceList();
      $('#perf-results').innerHTML = (rows.length ? '<div class="rows">' + rows.map(p => `<div class="row-item"><span class="grow"><b>${esc(p.name)}</b><div class="hint">${p.paused ? 'Paused' : 'Running'} · process ${p.pid}</div></span><button class="perf-control tiny" data-pid="${p.pid}" data-paused="${!!p.paused}">${p.paused ? 'Resume' : 'Pause'}</button></div>`).join('') + '</div>' : '') || '<p class="hint">No supported optional apps found. Only your own Spotify, Discord and Steam processes qualify.</p>';
      $$('.perf-control').forEach(b => b.onclick = async () => { await runTask(b.dataset.paused === 'true' ? 'Resume app' : 'Pause app', () => b.dataset.paused === 'true' ? window.tidy.performanceResume(+b.dataset.pid) : window.tidy.performancePause(+b.dataset.pid)); performance(); });
    } catch (e) { gateFailure('Performance listing', e); }
  }
  $('#perf-refresh').onclick = performance;
  $('#perf-resume-all').removeAttribute('data-action');
  $('#perf-resume-all').onclick = async () => { await runTask('Resume paused apps', () => window.tidy.performanceResumeAll()); performance(); };
  const smartStatus = async () => { if (DESKTOP) { try { const s = await window.tidy.smartStatus(); const chip = $('#smart-status'); chip.textContent = s.enabled ? `On, every ${s.minutes} minutes while NodeMend is open` : 'Off'; chip.classList.toggle('ok', !!s.enabled); } catch (e) { gateFailure('Smart cleaning status', e); } } };
  $('#smart-enable').onclick = async () => {
    if (!(await ask('Turn on automatic cleaning?\n\nWhile NodeMend stays open it clears the default safe caches on the schedule you chose. The Recycle Bin and developer caches are never included.', { okText: 'Turn on' }))) return;
    const categories = state.cats.filter(c => c.on && !c.special && c.group !== 'Developer').map(c => c.id);
    await runTask('Enable automatic cleaning', () => window.tidy.smartConfigure({ enabled: true, minutes: +$('#smart-minutes').value, categories })); smartStatus();
  };
  $('#smart-disable').onclick = async () => { if (DESKTOP) { await window.tidy.smartConfigure({ enabled: false }); smartStatus(); } };
  for (const [id, url] of Object.entries({ 'vpn-proton': 'https://protonvpn.com/free-vpn', 'vpn-wireguard': 'https://protonvpn.com/support/wireguard-configurations', 'vpn-warp': 'https://one.one.one.one/' })) $(('#'+id)).onclick = () => DESKTOP && window.tidy.open(url);
  if (DESKTOP) window.tidy.info().then(info => {
    if (info.platform !== 'win32') {
      $$('.nav-btn').filter(b => ['updates', 'startup'].includes(b.dataset.tab)).forEach(b => b.hidden = true);
      $$('#tab-health button').filter(b => b.id !== 'btn-diag').forEach(b => b.hidden = true);
      $$('.exe, [data-open]').forEach(b => b.hidden = true);
      ['#btn-quick', '#btn-all', '#btn-cleanmgr', '#elev-banner', '#rec-winfr', '.run-cards'].forEach(s => { const n = $(s); if (n) n.hidden = true; });
      $$('#tab-health .action').forEach(r => { if (!$$('button', r).some(b => !b.hidden)) r.hidden = true; });
      if (typeof syncNavLabels === 'function') syncNavLabels();
      $('.nav-btn[data-tab="programs"]').textContent = 'Applications';
      new MutationObserver(() => $$('[data-action="uninstall"]').forEach(b => b.hidden = true)).observe($('#prog-body'), { childList: true, subtree: true });
    }
    engines(); smartStatus();
  });
})();
