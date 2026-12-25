// Startet einen kleinen Webserver für das Projekt, öffnet die Apps in einem
// simulierten iPhone und prüft die wichtigsten Abläufe. Aufruf: npm test
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium, devices } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.png': 'image/png', '.woff2': 'font/woff2', '.gz': 'application/gzip', '.csv': 'text/csv', '.css': 'text/css', '.svg': 'image/svg+xml' };

function startServer() {
  return new Promise(resolve => {
    const server = http.createServer((req, res) => {
      let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (p.endsWith('/')) p += 'index.html';
      const file = path.join(ROOT, p);
      if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
      fs.createReadStream(file).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

const tests = [];
global.test = (name, fn) => tests.push({ name, fn });
global.expect = (cond, msg) => { if (!cond) throw new Error(msg); };

(async () => {
  const only = process.argv[2];
  // SHARD=1/3 führt nur jeden dritten Test aus, damit mehrere Läufe nebeneinander gehen
  const [part, parts] = (process.env.SHARD || '1/1').split('/').map(Number);
  fs.readdirSync(__dirname).filter(f => f.endsWith('.test.js')).sort().forEach(f => require(path.join(__dirname, f)));
  const server = await startServer();
  const base = 'http://localhost:' + server.address().port + '/';
  const browser = await chromium.launch();
  let failed = 0;
  for (const [i, t] of tests.entries()) {
    if (i % parts !== part - 1) continue;
    if (only && t.name.toLowerCase().indexOf(only.toLowerCase()) < 0) continue;
    const errors = [];
    const contexts = [];
    // Jeder Test bekommt ein frisches „Handy“ ohne gespeicherte Daten
    const newPage = async (opts = {}) => {
      const ctx = await browser.newContext({ ...devices['iPhone 13'], acceptDownloads: true, serviceWorkers: 'block', ...opts });
      contexts.push(ctx);
      const page = await ctx.newPage();
      page.on('pageerror', e => errors.push(e.message));
      return page;
    };
    const t0 = Date.now();
    try {
      await t.fn({ newPage, base });
      expect(!errors.length, 'Fehler in der Seite: ' + errors.join(' | '));
      console.log('  ok    ' + t.name + '  (' + ((Date.now() - t0) / 1000).toFixed(1) + ' s)');
    } catch (e) {
      failed++;
      console.log('  FEHLT ' + t.name + '\n        ' + String(e && e.message || e).split('\n')[0]);
    } finally {
      for (const c of contexts) await c.close().catch(() => {});
    }
  }
  await browser.close();
  server.close();
  console.log(failed ? '\n' + failed + ' Test(s) fehlgeschlagen' : '\nAlle Tests bestanden');
  process.exit(failed ? 1 : 0);
})();
