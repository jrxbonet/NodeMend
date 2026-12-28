// Cleaner walk + delete against an owned temporary fixture, under Electron (main.js needs it).
// Run: electron test/cleaner-async.js. Touches nothing outside its own fixture folder.
process.env.TIDYWIN_NO_WINDOW = '1';
const { app } = require('electron');
const fs = require('fs'), path = require('path'), os = require('os'), assert = require('assert');
// The cleaner refuses any path containing \claude\ or \.git\ (active tool sessions), and some
// shells point TEMP there, so the fixture goes under the plain per-user temp folder.
const base = process.platform === 'win32' && process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Temp') : os.tmpdir();
const root = fs.mkdtempSync(path.join(base, 'nodemend-cleaner-async-'));
process.env.TIDYWIN_DATA_DIR = path.join(root, 'pd');
app.setPath('userData', path.join(root, 'user'));
delete process.env.TIDYWIN_LICENSE; delete process.env.TIDYWIN_POLICY;
const main = require('../main');

const write = (p, text = 'x'.repeat(2048)) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); };
const count = dir => { let n = 0; for (const e of fs.readdirSync(dir, { withFileTypes: true })) n += e.isDirectory() && !e.isSymbolicLink() ? count(path.join(dir, e.name)) : 1; return n; };
const quiet = () => {};

app.whenReady().then(async () => {
  let junction = null;
  try {
    assert(!/\\claude\\|\\\.git\\/i.test(root + path.sep), 'fixture path must not be a protected path: ' + root);
    const valuable = path.join(root, 'valuable'), cache = path.join(root, 'cache');
    write(path.join(valuable, 'keep.txt'), 'keep'); write(path.join(valuable, 'linked-original.txt'), 'two names');
    for (let i = 0; i < 400; i++) write(path.join(cache, 'd' + (i % 8), 'sub' + (i % 3), 'f' + i + '.tmp'));
    // A junction inside the cache pointing at valuable data, and a second name for a valuable file.
    junction = path.join(cache, 'linked');
    fs.symlinkSync(valuable, junction, process.platform === 'win32' ? 'junction' : 'dir');
    fs.linkSync(path.join(valuable, 'linked-original.txt'), path.join(cache, 'hardlink.txt'));
    const cat = { id: 'fixture', name: 'Fixture cache', paths: [cache] };

    // 1. scan: counts the plain files, never walks through the junction
    const scan = await main.scanCategory(cat);
    assert.equal(scan.count, 401, 'scan counts 400 cache files + the hard-linked name');
    assert.equal(scan.size, 400 * 2048 + 'two names'.length);

    // 2. cancel part-way: some files go, most stay, and the result says it was stopped
    let calls = 0;
    const part = await main.cleanCategory(cat, quiet, () => ++calls > 150);
    assert.equal(part.stopped, true, 'a cancelled clean reports stopped');
    assert(part.deleted > 0 && part.deleted < 400, 'cancel stops part-way, deleted ' + part.deleted);
    assert.equal(count(cache), 400 - part.deleted + 2, 'only the reported files were removed');

    // 3. the window stays responsive during a full clean
    let lag = 0, last = Date.now();
    const timer = setInterval(() => { const now = Date.now(); lag = Math.max(lag, now - last - 5); last = now; }, 5);
    const full = await main.cleanCategory(cat, quiet);
    clearInterval(timer);
    assert.equal(full.stopped, undefined);
    assert.equal(full.deleted, 400 - part.deleted, 'every remaining plain cache file is removed');
    assert.equal(full.skipped, 1, 'the hard-linked name is skipped, not deleted');
    assert(lag < 1000, 'event loop stalled ' + lag + ' ms');

    // 4. what must survive
    assert.equal(fs.readFileSync(path.join(valuable, 'keep.txt'), 'utf8'), 'keep', 'data behind the junction is untouched');
    assert.equal(fs.readFileSync(path.join(valuable, 'linked-original.txt'), 'utf8'), 'two names');
    assert(fs.existsSync(path.join(cache, 'hardlink.txt')), 'hard-linked name still present');
    assert(fs.existsSync(path.join(cache, 'd0', 'sub0')), 'folders are left in place');
    assert(fs.lstatSync(junction).isSymbolicLink(), 'junction itself untouched');

    // 5. minimum age and name pattern
    const aged = path.join(root, 'aged');
    write(path.join(aged, 'new.log')); write(path.join(aged, 'old.log')); write(path.join(aged, 'old.keep'));
    const threeDaysAgo = new Date(Date.now() - 3 * 86400e3);
    fs.utimesSync(path.join(aged, 'old.log'), threeDaysAgo, threeDaysAgo); fs.utimesSync(path.join(aged, 'old.keep'), threeDaysAgo, threeDaysAgo);
    const agedResult = await main.cleanCategory({ id: 'aged', name: 'Aged', paths: [aged], minAgeDays: 1, pattern: /\.log$/i }, quiet);
    assert.equal(agedResult.deleted, 1);
    assert.deepEqual(fs.readdirSync(aged).sort(), ['new.log', 'old.keep']);

    // 6. a root that is itself reached through a junction is refused outright
    const viaLink = await main.cleanCategory({ id: 'via', name: 'Via link', paths: [path.join(junction)] }, quiet);
    assert.deepEqual(viaLink, { freed: 0, deleted: 0, skipped: 0 });
    assert.equal(fs.readFileSync(path.join(valuable, 'keep.txt'), 'utf8'), 'keep');

    // 7. one clean at a time; an automatic (background) clean gives way to a requested one
    const first = main.cleanRun([]);
    await assert.rejects(main.cleanRun([]), /BUSY/);
    await first;
    const background = main.cleanRun([], undefined, { background: true });
    const requested = main.cleanRun([]);
    assert.equal((await background).results.length, 0); assert.equal((await requested).cancelled, false);
    await assert.rejects(Promise.all([main.cleanRun([]), main.cleanRun([], undefined, { background: true })]), /BUSY/, 'a background clean never interrupts a requested one');

    console.log(`RESULT: PASS (async cleaner: scan 401 files, cancel after ${part.deleted}, junction + hard link + age + pattern respected, max loop lag ${lag} ms, single-clean lock)`);
    app.exit(0);
  } catch (e) {
    console.error(e && e.stack || e); console.log('RESULT: FAIL'); app.exit(1);
  } finally {
    // Remove only our own fixture; unlink the junction first so nothing recurses through it.
    try { if (junction) fs.unlinkSync(junction); } catch { /* already gone */ }
    try { fs.rmSync(root, { recursive: true, force: true }); } catch { /* left for the OS temp cleanup */ }
  }
});
