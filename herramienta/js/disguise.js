// «Disfrazar»: en vez de negro, cada dato se cambia por una etiqueta que dice qué es y de quién («CLIENTE 1», «TELÉFONO 1»…). Mismo número y
// mismo color = mismo dueño; el mismo dato lleva siempre la misma etiqueta. El dueño se deduce por cercanía (Spec/reglas.md §13) y la persona
// lo puede corregir. Puerto de Mac/…/Core/Disguise.swift: las dos plataformas dan lo mismo. Reglas fijas, sin IA; nada de esto se guarda.
import { hint, Placeholders, plegar, WORDS } from './rules.js';
import { CONTEXTO } from './contexto-nombres.js';
import { encima, isGap, padded } from './redact.js';

const DE_TIPO = { person: 'client', id: 'document', custom: 'datum' };
const isOwner = (w) => w === 'client' || w === 'company';
export const wordOf = (f) => f.word || DE_TIPO[f.kind] || f.kind;
export const ownerWord = isOwner;

/** Oscuros para que la letra blanca se lea (7:1 o más) y distintos del que sigue. Después del último se repiten: lo que distingue es el número. */
export const PALETTE = ['#3C3489', '#0B5C33', '#8A2F10', '#0A4A84', '#7F1751', '#574B00', '#005560', '#5B3A29'];
export const NOBODY = '#454C49';
export const colorOf = (tag) => (tag && tag.color != null ? PALETTE[tag.color % PALETTE.length] : NOBODY);

const letters = (i) => (i >= 26 ? letters(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + (i % 26));

function makeTag(word, number, color, owner, value) {
  const [full, short] = WORDS[word]; const free = owner == null;
  // De la más larga a la más corta: se usa la primera que se pueda leer en la caja.
  const texts = free ? [`${full} SIN ASIGNAR ${number}`, `${short} SIN ASIGNAR ${number}`, `${short} ? ${number}`] : [`${full} ${number}`, `${short} ${number}`];
  return { word, number, color, owner, value, texts, label: texts[0] };
}

// ---------- lectura ----------

const right = (r) => r.x + r.w;
const bottom = (r) => r.y + r.h;
const sameRow = (a, b) => Math.min(bottom(a), bottom(b)) - Math.max(a.y, b.y) >= 0.5 * Math.min(a.h, b.h);

/** La caja de un renglón, sin contar lo que sea mucho más alto que sus palabras (un logotipo leído como letras alcanza el renglón de abajo). */
function tight(words) {
  const hs = words.map((w) => w.rect.h).sort((a, b) => a - b); const usual = hs[hs.length >> 1];
  const ws = words.filter((w) => w.rect.h <= 1.8 * usual).map((w) => w.rect);
  const y = Math.min(...ws.map((r) => r.y)); const x = words[0].rect.x;
  return { x, y, w: right(words[words.length - 1].rect) - x, h: Math.max(...ws.map(bottom)) - y };
}

/** Tesseract junta en un renglón las celdas de una tabla y las columnas vecinas: se separan donde hay un hueco grande. */
export function cells(lines) {
  return lines.flatMap((l) => {
    const rect = tight(l.words); const groups = [[]];
    l.words.forEach((w, i) => { if (i && isGap(l.words[i - 1], w, rect.h)) groups.push([]); groups[groups.length - 1].push(w); });
    return groups.map((ws) => { const x = ws[0].rect.x; return { text: ws.map((w) => w.text).join(' '), words: ws, para: l.para, rect: { x, y: rect.y, w: right(ws[ws.length - 1].rect) - x, h: rect.h } }; });
  });
}

/** «CÉDULA» o «NIT» si el texto lo dice justo antes del número (o al final del renglón de encima); si no, «DOCUMENTO». */
function idWord(value, own, above) {
  let text = value;
  const first = value.split(/\s+/)[0] || value;
  let at = own.indexOf(value); if (at < 0) at = own.indexOf(first);
  if (at >= 0) { const before = own.slice(0, at); text = `${(/\p{L}/u.test(before) ? before : `${above} ${before}`).slice(-28)} ${value}`; }
  const s = plegar(text);
  const last = (re) => { let p = -1; for (const m of s.matchAll(re)) p = m.index; return p; };
  const best = [['nit', last(/\bn\.?\s?i\.?\s?t\b/g)], ['cedula', last(/\bc\.?\s?c\b|\bcedula/g)], ['document', last(/\bt\.?\s?i\b|\bc\.?\s?e\b|\bpasaporte|\btarjeta de identidad|\bextranjeria/g)]]
    .filter(([, p]) => p >= 0).sort((a, b) => b[1] - a[1])[0];
  return best ? best[0] : 'document';
}

// En un formulario el nombre puede traer el título del renglón de abajo («Nombre: Ana Torres / Celular…» sale «Ana Torres Celular»): no es suyo.
const FIELDS = new Set(['celular', 'cel', 'telefono', 'tel', 'movil', 'fijo', 'whatsapp', 'correo', 'email', 'mail', 'cedula', 'documento', 'nit', 'rut',
  'direccion', 'ciudad', 'barrio', 'cargo', 'empresa', 'cliente', 'contacto', 'fecha', 'cuenta', 'banco', 'edad', 'identificacion', 'pasaporte']);
function withoutField(name) {
  const w = name.split(/\s+/).filter(Boolean);
  while (w.length > 1 && FIELDS.has(plegar(w[w.length - 1]).replace(/^\p{P}+|\p{P}+$/gu, ''))) w.pop();
  return w.join(' ');
}

/** Los hallazgos en orden de lectura (página, renglón, de izquierda a derecha), con su palabra, su texto y su renglón. */
function read(findings, pages) {
  const out = []; let row = 0;
  for (const page of [...new Set(findings.map((f) => f.page))].sort((a, b) => a - b)) {
    const lines = pages[page] || []; const rows = [];
    for (const f of findings.filter((x) => x.page === page).sort((a, b) => a.rect.y - b.rect.y || a.rect.x - b.rect.x)) {
      const r = rows.findLast((x) => sameRow(x[0].rect, f.rect));
      if (r) r.push(f); else rows.push([f]);
    }
    for (const r of rows) {
      for (const f of r.sort((a, b) => a.rect.x - b.rect.x)) {
        const cx = f.rect.x + f.rect.w / 2; const cy = f.rect.y + f.rect.h / 2;
        const line = lines.findIndex(({ rect: b }) => cx >= b.x - 4 && cx <= right(b) + 4 && cy >= b.y - 4 && cy <= bottom(b) + 4);
        // De un recuadro hecho a mano, lo que el lector vio debajo.
        const inside = ({ rect: b }) => { const x = b.x + b.w / 2; const y = b.y + b.h / 2; return x >= f.rect.x && x <= right(f.rect) && y >= f.rect.y && y <= bottom(f.rect); };
        let value = f.text || lines.flatMap((l) => l.words).filter(inside).map((w) => w.text).join(' ');
        if (f.kind === 'id') value = value.replace(/(?<=\d)\.\s?\p{L}{2,}$/u, '');   // «…456-8.» + «Cualquier duda»: vino la palabra que empieza el renglón de abajo
        let word = wordOf(f);
        if (!f.word && f.kind === 'id' && line >= 0) { const up = encima(lines, line); word = idWord(value, lines[line].text, up < 0 ? '' : lines[up].text); }
        if (word === 'client') value = withoutField(value);
        const n = Placeholders.normalize(value) || `#${f.id}`;
        out.push({ f, word, value, key: `${isOwner(word) ? 'dueño' : f.word || f.kind}|${n}`, line, row });
      }
      row++;
    }
  }
  return out;
}

// ---------- quién es quién ----------

/** Las palabras de un nombre que cuentan para compararlo: sin conectores ni iniciales. */
const parts = (s) => new Set(plegar(s).split(/[^\p{L}]+/u).filter((w) => w.length > 1 && !CONTEXTO.conectores.includes(w)));
const inside = (a, b) => b.size > a.size && [...a].every((w) => b.has(w));

/** «Ana Torres» y «Torres» son la «Ana María Torres Gómez» del mismo documento, si solo hay una posible. Las empresas, solo si se escriben igual. */
function merge(names) {
  const people = new Map(); const out = new Map();
  for (const it of names) if (it.word === 'client' && it.value && !people.has(it.key)) people.set(it.key, parts(it.value));
  for (const [key, p] of people) {
    if (!p.size) continue;
    const longer = [...people].filter(([, q]) => inside(p, q));
    const tops = longer.filter(([, a]) => !longer.some(([, b]) => inside(a, b)));
    if (tops.length === 1) out.set(key, tops[0][0]);
  }
  return out;
}

/** El correo lleva dos palabras del nombre de una sola persona («laura.mejia@…»). */
function byAddress(mail, names, key) {
  const local = plegar(mail.split('@')[0]);
  const hits = new Set(names.filter((it) => it.word === 'client' && [...parts(it.value)].filter((w) => w.length > 2 && local.includes(w)).length >= 2).map(key));
  return hits.size === 1 ? [...hits][0] : null;
}

/** De lo que trae un renglón, el último dueño nombrado. «Ana y Luis, teléfono…»: dos seguidos no son claros, salvo una persona con su empresa:
 *  el NIT es de la empresa y lo demás, de la persona. */
function lastOwner(row, it, key) {
  let group = []; let closed = false;
  for (const r of row) {
    if (!isOwner(r.word)) { closed = true; continue; }
    if (closed) { group = []; closed = false; }
    if (!group.some((g) => key(g) === key(r))) group.push(r);
  }
  if (group.length > 1) group = group.filter((g) => g.word === (it.word === 'nit' ? 'company' : 'client'));
  return group.length === 1 ? key(group[0]) : null;
}

// Este lector da la caja justa de las letras y el del Mac, el renglón con su aire (un 20 % más por lado): se suma para medir igual que allá.
const AIRE = 0.2;

/** El dueño junto a un dato: nivel 3 = en su renglón; 2 = encima, en el mismo bloque. `null` = no es claro. */
function closest(it, items, pages, key) {
  const row = items.filter((x) => x.row === it.row);
  const before = row.filter((x) => x.f.rect.x < it.f.rect.x);
  if (before.some((x) => isOwner(x.word))) return [lastOwner(before, it, key), 3];
  // «EL CONTRATANTE: laura.mejia@…, celular…»: el correo que lleva su nombre la representa.
  const mail = before.findLast((x) => x.word === 'email');
  const o = mail && byAddress(mail.value, items.filter((x) => isOwner(x.word)), key);
  if (o) return [o, 3];
  // Nadie antes en el renglón. Después, solo en otra celda («300 555 0101 | Ana Torres»): en una frase, el nombre que sigue empieza otra cosa.
  const next = row.find((x) => isOwner(x.word) && x.f.rect.x > it.f.rect.x && (x.line < 0 || x.line !== it.line));
  if (next) return [key(next), 3];

  const lines = pages[it.f.page] || []; let i = it.line;
  if (i < 0) return [null, 0];
  const mine = lines[i].rect;
  // Solo dentro de su bloque: un hueco claramente mayor que el menor de la página empieza otro párrafo, que puede hablar de otra persona.
  const gap = (a, up) => lines[a].rect.y - bottom(lines[up].rect) - AIRE * (lines[a].rect.h + lines[up].rect.h);
  const gaps = lines.map((_, k) => [k, encima(lines, k)]).filter(([, up]) => up >= 0).map(([k, up]) => gap(k, up));
  const usual = Math.max(0, gaps.length ? Math.min(...gaps) : 0);
  for (let n = 0; n < 8; n++) {
    const up = encima(lines, i);
    if (up < 0) return [null, 0];
    const h = (1 + 2 * AIRE) * Math.max(lines[i].rect.h, lines[up].rect.h);
    if (gap(i, up) > Math.min(1.6 * h, Math.max(0.6 * h, 1.5 * usual))) return [null, 0];
    const r = lines[up].rect;
    const there = items.filter((x) => x.f.page === it.f.page && sameRow(x.f.rect, r) && right(x.f.rect) > Math.min(mine.x, r.x) && x.f.rect.x < Math.max(right(mine), right(r)));
    if (there.some((x) => isOwner(x.word))) {
      // Un NIT debajo de una persona, en un documento con empresas, casi siempre es de una empresa que no se reconoció.
      const who = lastOwner(there, it, key);
      const person = there.some((x) => x.word === 'client' && key(x) === who);
      return [it.word === 'nit' && person && items.some((x) => x.word === 'company') ? null : who, 2];
    }
    i = up;
  }
  return [null, 0];
}

/**
 * La etiqueta de cada hallazgo. `lines[página]`: los renglones que dio el lector. En un hallazgo, `owner` ('' = sin asignar) y `word` son
 * lo que la persona corrigió. Devuelve `{ tags: Map(id → etiqueta), owners: [{ id, label, hint, color }] }`.
 */
export function planOf(findings, lines) {
  const pages = lines.map((l) => cells(l || []));
  const items = read(findings, pages);
  const names = items.filter((x) => isOwner(x.word)); const data = items.filter((x) => !isOwner(x.word));
  const same = merge(names);
  const key = (it) => it.f.owner || same.get(it.key) || it.key;

  // De quién es cada dato. Puede estar en varios sitios: decide el más claro, y si dos igual de claros se contradicen, de nadie.
  const votes = new Map(); const above = []; const decided = new Map();
  const vote = (k, level, o) => { const v = votes.get(k); if (!v || level > v.level) votes.set(k, { level, owners: new Set([o]) }); else if (level === v.level) v.owners.add(o); };
  const only = (v) => (v && v.owners.size === 1 ? [...v.owners][0] : null);
  for (const it of data) {
    if (it.f.owner != null) decided.set(it.key, it.f.owner || null);   // (y se sigue deduciendo: corregir un dato no le cambia el dueño a otro)
    if (it.word === 'email') { const o = byAddress(it.value, names, key); if (o) vote(it.key, 4, o); }
    const [o, level] = closest(it, items, pages, key);
    if (!o) continue;
    if (level === 3) vote(it.key, 3, o); else above.push([it, o]);
  }
  // El nombre de encima no sirve si esa persona ya tiene en su propio renglón otro dato del mismo tipo: en una tabla sería el de alguien
  // cuyo nombre no se reconoció.
  const own = data.filter((x) => votes.get(x.key)?.level >= 3 && only(votes.get(x.key))).map((x) => [only(votes.get(x.key)), x.word, x.key]);
  for (const [it, o] of above) if (!own.some(([p, w, k]) => p === o && w === it.word && k !== it.key)) vote(it.key, 2, o);
  const owner = (it) => (isOwner(it.word) ? key(it) : decided.has(it.key) ? decided.get(it.key) : only(votes.get(it.key)));

  // Números en orden de lectura. Un dueño con dos teléfonos distintos tiene «1A» y «1B».
  const number = new Map();
  for (const it of items) { const o = owner(it); if (o != null && !number.has(o)) number.set(o, number.size + 1); }
  const words = new Map();     // de un documento, la palabra más exacta que se le vio («CÉDULA» antes que «DOCUMENTO»)
  for (const it of data) if (!words.has(it.key) || words.get(it.key) === 'document') words.set(it.key, it.word);
  const groups = new Map(); const group = (it) => `${owner(it) ?? ''}|${words.get(it.key)}`;
  for (const it of data) { const g = groups.get(group(it)) || []; if (!g.includes(it.key)) g.push(it.key); groups.set(group(it), g); }

  const tags = new Map();
  const firstWord = (o) => names.find((x) => key(x) === o)?.word || 'client';
  for (const it of items) {
    const o = owner(it) ?? null; const n = number.get(o);
    if (isOwner(it.word)) { tags.set(it.f.id, makeTag(firstWord(o), String(n), n - 1, o, it.value)); continue; }
    const g = groups.get(group(it)); const i = g.indexOf(it.key);
    tags.set(it.f.id, makeTag(words.get(it.key), n ? `${n}${g.length > 1 ? letters(i) : ''}` : String(i + 1), n ? n - 1 : null, o, it.value));
  }
  const owners = [...number].map(([o, n]) => {
    const name = names.filter((x) => key(x) === o).map((x) => x.value).reduce((a, b) => (b.length > a.length ? b : a), '');
    return { id: o, label: `${WORDS[firstWord(o)][0]} ${n}`, hint: name ? hint(name) : '', color: n - 1 };
  });
  return { tags, owners };
}

/** Etiqueta → dato real, también las cortas («TEL 1»), para «Devolver». De un nombre, la forma más larga en que se escribió. */
export function originals(plan, ids) {
  const out = new Map();
  for (const [id, tag] of plan.tags) if (ids.has(id) && tag.value) for (const l of tag.texts) if (!out.has(l) || out.get(l).length < tag.value.length) out.set(l, tag.value);
  return out;
}

// ---------- dibujo ----------

const FONT = (size) => `600 ${size}px system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif`;

/** Copia de `src` con cada dato cambiado por su etiqueta. Los píxeles se reemplazan, igual que con el negro. */
export function disguisedCanvas(src, findings, plan) {
  const c = document.createElement('canvas'); c.width = src.width; c.height = src.height;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(src, 0, 0);
  const labels = [];
  for (const f of findings.filter((x) => x.enabled)) {
    const tag = plan.tags.get(f.id); const boxes = [];
    ctx.fillStyle = colorOf(tag);
    for (const r of [f.rect, ...(f.more || [])]) {
      const p = padded(r, c.width, c.height); if (!p) continue;
      const b = { x: Math.floor(p.x), y: Math.floor(p.y), w: Math.ceil(p.w) + 1, h: Math.ceil(p.h) + 1 };
      ctx.fillRect(b.x, b.y, b.w, b.h); boxes.push(b);
    }
    // Una etiqueta por dato: si ocupa dos renglones, en el pedazo más largo.
    if (tag && boxes.length) labels.push({ b: boxes.reduce((a, x) => (x.w > a.w ? x : a)), texts: tag.texts });
  }
  // Las letras van de últimas, para que ningún color las tape. Donde dos datos se enciman, una sola etiqueta.
  const written = [];
  for (const { b, texts } of labels.sort((x, y) => y.b.w - x.b.w)) {
    const over = (o) => Math.max(0, Math.min(right(o), right(b)) - Math.max(o.x, b.x)) * Math.max(0, Math.min(bottom(o), bottom(b)) - Math.max(o.y, b.y));
    if (written.some((o) => over(o) > 0.3 * b.w * b.h)) continue;
    write(ctx, texts, b); written.push(b);
  }
  return c;
}

/** Letra blanca centrada: el primer texto que quepa a un tamaño que se lea, o el último tan grande como se pueda. */
function write(ctx, texts, b) {
  const most = Math.min(b.h * 0.72, 60); const room = b.w - Math.max(4, b.h * 0.2);
  for (let i = 0; i < texts.length; i++) {
    ctx.font = FONT(20);
    const size = Math.min(most, (20 * room) / ctx.measureText(texts[i]).width);
    if (!(size > 0) || (i < texts.length - 1 && size < Math.max(11, most * 0.62))) continue;
    ctx.save();
    ctx.beginPath(); ctx.rect(b.x, b.y, b.w, b.h); ctx.clip();
    ctx.font = FONT(size); ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    ctx.fillText(texts[i], b.x + b.w / 2, b.y + b.h / 2 + size * 0.355);
    ctx.restore();
    return;
  }
}
