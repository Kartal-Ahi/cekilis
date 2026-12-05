// Çekiliş sunucusu — bağımlılık: yalnızca "qrcode"
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { exec } = require('child_process');
const QRCode = require('qrcode');

const PORT = Number(process.env.PORT) || 8080;
const DATA_FILE = path.join(__dirname, 'data.json');
const ADMIN_KEY = process.env.ADMIN_KEY || crypto.randomBytes(6).toString('hex');

// ---------- Durum ----------
let state = {
  open: true,            // kayıt açık mı
  participants: [],      // {id, name, token, at}
  winners: [],           // {id, name, round, at}
  round: 0,
  publicUrl: '',         // admin'in elle girdiği adres (ör. internet tüneli)
};
try {
  if (fs.existsSync(DATA_FILE)) state = { ...state, ...JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')) };
} catch (e) { console.error('data.json okunamadı, sıfırdan başlıyor:', e.message); }

let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    fs.writeFile(DATA_FILE, JSON.stringify(state, null, 2), () => {});
  }, 200);
}

// ---------- Yardımcılar ----------
function lanIPs() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const i of list || []) if (i.family === 'IPv4' && !i.internal) out.push(i.address);
  }
  return out;
}
function joinUrl() {
  if (state.publicUrl) return state.publicUrl.replace(/\/+$/, '') + '/';
  return `http://${lanIPs()[0] || 'localhost'}:${PORT}/`;
}
function normName(s) {
  return String(s || '').replace(/\s+/g, ' ').trim();
}
function nameKey(s) {
  return normName(s).toLocaleLowerCase('tr-TR');
}
function send(res, code, body, type = 'application/json; charset=utf-8') {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}
function readBody(req) {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > 10000) req.destroy(); });
    req.on('end', () => { try { resolve(JSON.parse(data || '{}')); } catch { resolve({}); } });
  });
}
function isAdmin(req, url) {
  return (req.headers['x-admin-key'] || url.searchParams.get('key')) === ADMIN_KEY;
}
const SPIN_MS = 4000;
function revealStep(n) { return Math.min(700, Math.floor(10000 / n)); }
function revealed() {
  const now = Date.now();
  return state.winners.filter((w) => w.at <= now);
}
function publicWinners() {
  return revealed().map((w) => ({ name: w.name, round: w.round }));
}

// Kriptografik olarak güvenli, tekrarsız seçim
function drawWinners(count) {
  const won = new Set(state.winners.map((w) => w.id));
  const pool = state.participants.filter((p) => !won.has(p.id));
  for (let i = pool.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, count);
}

// ---------- Statik dosyalar ----------
const PUB = path.join(__dirname, 'public');
function serveFile(res, file) {
  fs.readFile(path.join(PUB, file), (err, buf) => {
    if (err) return send(res, 404, 'Bulunamadı', 'text/plain; charset=utf-8');
    const type = file.endsWith('.html') ? 'text/html; charset=utf-8'
      : file.endsWith('.css') ? 'text/css; charset=utf-8'
      : 'application/javascript; charset=utf-8';
    send(res, 200, buf, type);
  });
}

// ---------- Sunucu ----------
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;

  try {
    // Sayfalar
    if (req.method === 'GET' && (p === '/' || p === '/index.html')) return serveFile(res, 'index.html');
    if (req.method === 'GET' && p === '/admin') return serveFile(res, 'admin.html');

    // Katılımcı: kayıt
    if (req.method === 'POST' && p === '/api/join') {
      const body = await readBody(req);
      const name = normName(body.name);
      const token = String(body.token || '').slice(0, 64);
      if (!state.open) return send(res, 403, { error: 'Kayıtlar kapandı.' });
      if (name.length < 2 || name.length > 40) return send(res, 400, { error: 'İsim 2–40 karakter olmalı.' });
      if (!token) return send(res, 400, { error: 'Geçersiz istek.' });
      const mine = state.participants.find((x) => x.token === token);
      if (mine) return send(res, 200, { ok: true, name: mine.name, already: true });
      if (state.participants.some((x) => nameKey(x.name) === nameKey(name))) {
        return send(res, 409, { error: 'Bu isim zaten kayıtlı. Soyadınızı da ekleyin.' });
      }
      const entry = { id: crypto.randomUUID(), name, token, at: Date.now() };
      state.participants.push(entry);
      save();
      return send(res, 200, { ok: true, name });
    }

    // Katılımcı: durum (polling)
    if (req.method === 'GET' && p === '/api/status') {
      const token = url.searchParams.get('token') || '';
      const me = state.participants.find((x) => x.token === token);
      const won = me ? revealed().find((w) => w.id === me.id) : null;
      return send(res, 200, {
        open: state.open,
        count: state.participants.length,
        round: state.round,
        winners: publicWinners(),
        me: me ? { name: me.name, won: !!won } : null,
      });
    }

    // ----- Admin -----
    if (p.startsWith('/api/admin/')) {
      if (!isAdmin(req, url)) return send(res, 401, { error: 'Yetkisiz' });

      if (req.method === 'GET' && p === '/api/admin/state') {
        return send(res, 200, {
          open: state.open,
          round: state.round,
          participants: state.participants.map((x) => ({ id: x.id, name: x.name })),
          winners: state.winners,
          joinUrl: joinUrl(),
          lanUrls: lanIPs().map((ip) => `http://${ip}:${PORT}/`),
          publicUrl: state.publicUrl,
        });
      }
      if (req.method === 'GET' && p === '/api/admin/qr') {
        const svg = await QRCode.toString(joinUrl(), { type: 'svg', margin: 1, errorCorrectionLevel: 'M' });
        return send(res, 200, svg, 'image/svg+xml');
      }
      if (req.method === 'POST') {
        const body = await readBody(req);
        if (p === '/api/admin/toggle') { state.open = !!body.open; save(); return send(res, 200, { ok: true }); }
        if (p === '/api/admin/url') {
          const u = String(body.url || '').trim();
          if (u && !/^https?:\/\//i.test(u)) return send(res, 400, { error: 'Adres http:// veya https:// ile başlamalı.' });
          state.publicUrl = u; save(); return send(res, 200, { ok: true });
        }
        if (p === '/api/admin/remove') {
          const before = state.participants.length;
          state.participants = state.participants.filter((x) => x.id !== body.id);
          state.winners = state.winners.filter((w) => w.id !== body.id);
          save();
          return send(res, 200, { ok: true, removed: before - state.participants.length });
        }
        if (p === '/api/admin/draw') {
          const n = Math.floor(Number(body.count));
          const won = new Set(state.winners.map((w) => w.id));
          const available = state.participants.filter((x) => !won.has(x.id)).length;
          if (!(n >= 1)) return send(res, 400, { error: 'Kazanan sayısı en az 1 olmalı.' });
          if (available === 0) return send(res, 400, { error: 'Çekilişe girebilecek kimse kalmadı.' });
          if (n > available) return send(res, 400, { error: `Sadece ${available} uygun katılımcı var.` });
          state.round += 1;
          // Katılımcılar sonucu, yönetim ekranındaki animasyonla aynı anda görsün
          const now = Date.now(), step = revealStep(n);
          const picked = drawWinners(n).map((x, i) => ({ id: x.id, name: x.name, round: state.round, at: now + SPIN_MS + i * step }));
          state.winners.push(...picked);
          save();
          return send(res, 200, { ok: true, round: state.round, spinMs: SPIN_MS, stepMs: step, picked: picked.map(({ id, name }) => ({ id, name })) });
        }
        if (p === '/api/admin/reset-winners') { state.winners = []; state.round = 0; save(); return send(res, 200, { ok: true }); }
        if (p === '/api/admin/reset-all') { state.winners = []; state.round = 0; state.participants = []; state.open = true; save(); return send(res, 200, { ok: true }); }
      }
    }

    send(res, 404, { error: 'Bulunamadı' });
  } catch (e) {
    console.error(e);
    send(res, 500, { error: 'Sunucu hatası' });
  }
});

server.listen(PORT, '0.0.0.0', () => {
  const adminUrl = `http://localhost:${PORT}/admin?key=${ADMIN_KEY}`;
  console.log('\n=== ÇEKİLİŞ SUNUCUSU ÇALIŞIYOR ===');
  console.log('Katılım linki (aynı Wi-Fi):');
  lanIPs().forEach((ip) => console.log(`   http://${ip}:${PORT}/`));
  console.log('\nYönetim paneli (bu linki kimseyle paylaşmayın):');
  console.log('   ' + adminUrl + '\n');
  if (!process.env.NO_OPEN) exec(`start "" "${adminUrl}"`);
});
