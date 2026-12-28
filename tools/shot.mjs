// Freeze the game at one moment and save a screenshot at any LEVEL.
//   npm run build && npm run shot -- --level 0,9 --time 6 --out shots
//   also: --place desert --view cockpit --mode police --car sports --boost 1 --name x
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const args = Object.fromEntries(process.argv.slice(2).join(' ').split('--').filter(Boolean).map((a) => a.trim().split(/\s+/, 2)));
const levels = (args.level || '0,9').split(',').map(Number);
const time = Number(args.time || 6), out = args.out || 'shots', quality = args.q || 'high';
const [width, height] = (args.size || '1280x720').split('x').map(Number);
const root = fileURLToPath(new URL('../dist/web', import.meta.url));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };

const server = createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(req.url.split('?')[0])).replace(/^\/+/, '') || 'index.html';
  try {
    const body = await readFile(join(root, path));
    res.writeHead(200, { 'content-type': types[extname(path)] || 'application/octet-stream' }).end(body);
  } catch { res.writeHead(404).end(); }
}).listen(0);

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { console.error('Run: npm i -D playwright && npx playwright install chromium'); process.exit(1); }
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width, height } });
const problems = [];
page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|ReadPixels/.test(m.text())) problems.push(m.text().slice(0, 1500)); });
page.on('pageerror', (e) => problems.push(String(e)));
page.setDefaultTimeout(600000);
await page.goto(`http://localhost:${server.address().port}/?level=0&q=${quality}`);
await page.waitForFunction(() => window.__game?.ready);
await mkdir(out, { recursive: true });
for (const level of levels) {
  const started = Date.now();
  const o = { level, time, debugAO: !!args.ao, place: args.place || 'rain', view: args.view || 'chase', mode: args.mode || 'endless', car: args.car || 'street', boost: !!args.boost, hud: !!args.hud };
  const info = await page.evaluate((v) => window.__game.shot(v), o);
  const name = `${out}/${args.name || `level${level}${args.ao ? '-ao' : ''}-t${time}`}.png`;
  await page.screenshot({ path: name });
  console.log(name, JSON.stringify(info), `${((Date.now() - started) / 1000).toFixed(1)}s`);
}
if (problems.length) console.log('PROBLEMS:\n' + [...new Set(problems)].slice(0, 6).join('\n'));
await browser.close();
server.close();
