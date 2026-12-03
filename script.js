// ===== Cod comun (site + admin) =====
const enc = new TextEncoder(), dec = new TextDecoder();
const b64 = a => { const u = new Uint8Array(a); let s = ''; for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s); };
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

// "Gherciu Gabriel" == "gabriel gherciu" == "Gherciu  Gábriel"
function norm(n) {
  return String(n).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean).sort().join(' ');
}

// ---------- ID-uri ----------
// 32 de caractere, fără 0/O/1/I (nu se încurcă) => 10 caractere = 50 de biți, format XXXXX-XXXXX
const ID_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const KDF_ITER = 200000;
const normId = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

function randInt(n) {
  const lim = Math.floor(0x100000000 / n) * n, b = new Uint32Array(1);
  do { crypto.getRandomValues(b); } while (b[0] >= lim);
  return b[0] % n;
}
function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) { const j = randInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
function genId() {
  const r = crypto.getRandomValues(new Uint8Array(10));
  let s = ''; for (const x of r) s += ID_ALPHABET[x & 31];
  return s.slice(0, 5) + '-' + s.slice(5);
}

// ---------- tragere ----------
// Un singur ciclu A→B→C→…→A: nimeni nu se trage pe sine, nu există schimburi A↔B,
// iar ordinea în care se dau cadourile e chiar lanțul. `forbidden` = Set de "i>j" (i nu poate da lui j).
function drawCycle(n, forbidden) {
  for (let t = 0; t < 100000; t++) {
    const order = shuffle([...Array(n).keys()]);
    let ok = true;
    for (let k = 0; k < n && ok; k++) if (forbidden.has(order[k] + '>' + order[(k + 1) % n])) ok = false;
    if (ok) return order;
  }
  return null;
}

// ---------- criptare ----------
// ID -> PBKDF2 -> 256 biți. Din ei: cheia AES (criptează datele) și o etichetă SHA-256 (găsește intrarea).
async function tagAndKey(id, salt, iter) {
  const km = await crypto.subtle.importKey('raw', enc.encode(normId(id)), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' }, km, 256));
  const tin = new Uint8Array(3 + bits.length); tin.set(enc.encode('tag')); tin.set(bits, 3);
  return {
    tag: b64(await crypto.subtle.digest('SHA-256', tin)),
    key: await crypto.subtle.importKey('raw', bits, 'AES-GCM', false, ['encrypt', 'decrypt'])
  };
}
// items: [{ id, payload }]
async function buildData(items) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const e = await Promise.all(items.map(async it => {
    const { tag, key } = await tagAndKey(it.id, salt, KDF_ITER);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(it.payload)));
    return { t: tag, i: b64(iv), c: b64(ct) };
  }));
  return { v: 2, it: KDF_ITER, s: b64(salt), e: shuffle(e) };
}
async function openEntry(id, data) {
  const { tag, key } = await tagAndKey(id, unb64(data.s), data.it);
  const ent = data.e.find(x => x.t === tag);
  if (!ent) return null;
  try {
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(ent.i) }, key, unb64(ent.c));
    return JSON.parse(dec.decode(pt));
  } catch (x) { return null; }
}

// ---------- zăpadă ----------
if (typeof document !== 'undefined') (function () {
  const box = document.createElement('div'); box.className = 'snow';
  for (let i = 0; i < 40; i++) {
    const f = document.createElement('i');
    f.style.left = Math.random() * 100 + '%';
    f.style.animationDuration = 8 + Math.random() * 10 + 's';
    f.style.animationDelay = -Math.random() * 15 + 's';
    f.style.transform = 'scale(' + (0.6 + Math.random()) + ')';
    box.appendChild(f);
  }
  document.body.appendChild(box);
})();
