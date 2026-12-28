// Interface behaviour under Electron: dialogs, navigation, status bar, cancellable read-only scan.
// Run: electron test/ui-flow.js. Read-only: it never cleans, uninstalls or changes a setting.
process.env.TIDYWIN_NO_WINDOW = '1';
const { app, BrowserWindow } = require('electron');
const fs = require('fs'), path = require('path'), assert = require('assert');
const root = path.resolve(__dirname, '..');
const out = path.join(root, '.tmp', 'ui-flow');
fs.mkdirSync(out, { recursive: true });
process.env.TIDYWIN_DATA_DIR = path.join(out, 'data');
app.setPath('userData', path.join(out, 'user'));
delete process.env.TIDYWIN_LICENSE; delete process.env.TIDYWIN_POLICY;
require('../main');
const wait = ms => new Promise(r => setTimeout(r, ms));

app.whenReady().then(async () => {
  try {
    const win = new BrowserWindow({ width: 1280, height: 860, show: false, webPreferences: { preload: path.join(root, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: false, backgroundThrottling: false, offscreen: true } });
    const errors = [];
    win.webContents.on('console-message', (event, level, message) => { if (level >= 3) errors.push(message); });
    await win.loadFile(path.join(root, 'renderer', 'index.html'));
    const js = code => win.webContents.executeJavaScript(code);
    for (let i = 0; i < 90; i++) { if (await js('!!(state.info && state.cats.length)')) break; await wait(500); }

    const r = await js(`(async () => {
      const c = {}, pause = ms => new Promise(r => setTimeout(r, ms));
      const dlg = document.querySelector('#dlg');

      // --- dialogs: a question is a promise answered by the buttons or Esc
      let p = ask('Delete the thing?\\n\\nIt cannot be undone.', { okText: 'Delete', danger: true });
      c.askIsPromise = p instanceof Promise;
      c.dialogOpen = dlg.open;
      c.dialogTitle = document.querySelector('#dlg-title').textContent === 'Delete the thing?';
      c.dialogBody = document.querySelector('#dlg-body').textContent === 'It cannot be undone.';
      c.okLabel = document.querySelector('#dlg-ok').textContent === 'Delete';
      c.dangerFocusesCancel = document.activeElement === document.querySelector('#dlg-cancel');
      document.querySelector('#dlg-cancel').click();
      c.cancelIsNo = (await p) === false && !dlg.open;
      p = ask('Go ahead?'); document.querySelector('#dlg-ok').click();
      c.okIsYes = (await p) === true;
      c.plainFocusesOk = (ask('Focus?'), document.activeElement === document.querySelector('#dlg-ok'));
      dlg.dispatchEvent(new Event('cancel', { cancelable: true }));
      p = ask('Escape?'); dlg.dispatchEvent(new Event('cancel', { cancelable: true }));
      c.escIsNo = (await p) === false;
      // a second dialog answers the first "no" instead of leaving it hanging
      const first = ask('First?'); const second = notify('A notice');
      c.replacedIsNo = (await first) === false;
      c.noticeHidesCancel = document.querySelector('#dlg-cancel').hidden === true;
      document.querySelector('#dlg-ok').click(); await second;
      c.dialogClosed = !dlg.open;
      // unattended runs never block on a question
      state.unattended = true; c.unattendedSyncYes = ask('auto?') === true && !dlg.open; state.unattended = false;

      // --- navigation: every button has a page and a subtitle; an empty group loses its heading
      const tabs = [...document.querySelectorAll('.nav-btn')].map(b => b.dataset.tab);
      c.tabCount = tabs.length;
      c.everyTabHasPage = tabs.every(t => document.querySelector('#tab-' + t));
      c.everyTabHasSubtitle = tabs.every(t => { showTab(t); return document.querySelector('#tab-sub').textContent.trim().length > 10 && document.querySelector('.nav-btn.active').dataset.tab === t && document.querySelector('.nav-btn.active').getAttribute('aria-current') === 'page'; });
      c.onePageVisible = [...document.querySelectorAll('.tab.active')].length === 1;
      const label = document.querySelector('.nav-label'), group = [];
      for (let n = label.nextElementSibling; n && !n.classList.contains('nav-label'); n = n.nextElementSibling) group.push(n);
      group.forEach(b => b.hidden = true); syncNavLabels(); c.emptyGroupLabelHidden = label.hidden === true;
      group.forEach(b => b.hidden = false); syncNavLabels(); c.groupLabelBack = label.hidden === false;
      c.noDuplicateIds = (() => { const ids = [...document.querySelectorAll('[id]')].map(e => e.id); return new Set(ids).size === ids.length; })();

      // --- status bar and log
      const panel = document.querySelector('#log-panel');
      c.logCollapsedByDefault = panel.classList.contains('collapsed');
      document.querySelector('#btn-log-toggle').click(); c.logOpens = !panel.classList.contains('collapsed') && localStorage.getItem('nodemend.logOpen') === '1';
      document.querySelector('#btn-log-toggle').click(); c.logCloses = panel.classList.contains('collapsed');
      log('probe line'); c.lastLineShown = document.querySelector('#log-last').textContent.includes('probe line');
      c.readyWhenIdle = document.querySelector('#log-title').textContent === 'Ready' && document.querySelector('#btn-cancel').hidden;
      toast('Saved'); c.toastShown = !!document.querySelector('#toasts .toast');

      // --- cleaner: nothing measured yet, then a scan that is cancelled at once
      showTab('cleaner');
      c.unscannedShowsDash = [...document.querySelectorAll('#clean-groups .size')].every(e => e.textContent.trim() === '—');
      c.cleanDisabledBeforeScan = document.querySelector('#btn-clean').disabled;
      const scanning = analyze();
      await pause(50);
      c.busyDuringScan = !!state.busy && !document.querySelector('#btn-cancel').hidden && document.querySelector('#btn-analyze').disabled;
      const t0 = Date.now(); document.querySelector('#btn-cancel').click(); await scanning;
      c.cancelMs = Date.now() - t0;
      c.cancelIsPrompt = c.cancelMs < 15000;
      c.scanKeepsAllCategories = Array.isArray(state.scan) && state.scan.length === state.cats.length;
      c.cancelledScanMarksSkipped = state.scan.some(x => x.skipped);
      c.summarySaysCancelled = /cancelled/i.test(document.querySelector('#clean-summary').textContent);
      c.idleAfterCancel = !state.busy && document.querySelector('#log-title').textContent === 'Ready';

      // --- the program list loads without locking the rest of the app
      showTab('programs'); const loading = loadPrograms();
      c.programsDoNotLock = !state.busy && !document.querySelector('#btn-analyze').disabled;
      await loading;
      c.programsListed = Array.isArray(state.programs) && state.programs.length > 0 && !!document.querySelector('.prog-row');
      c.refreshEnabledAgain = !document.querySelector('#btn-prog-refresh').disabled;
      showTab('dashboard');
      return c;
    })()`);

    const info = ['tabCount', 'cancelMs'];
    const failed = Object.keys(r).filter(k => !info.includes(k) && r[k] !== true);
    fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify({ ...r, errors }, null, 2));
    assert.deepEqual(failed, [], 'failed checks: ' + failed.join(', '));
    assert.deepEqual(errors, [], errors.join('\n'));
    console.log(`RESULT: PASS (${Object.keys(r).length - info.length} interface checks; ${r.tabCount} pages; scan cancel took ${r.cancelMs} ms)`);
    app.exit(0);
  } catch (e) { console.error(e && e.stack || e); console.log('RESULT: FAIL'); app.exit(1); }
});
