// PDF irreversible: cada página se convierte en imagen (pdf.js), se tapa, y se arma un PDF nuevo solo con imágenes JPEG.
// Una caja negra sobre texto vivo dejaría el texto debajo; aquí no queda nada más que píxeles. Sin autor, título, anotaciones ni texto.
import { encode } from './redact.js';
import './raf.js';

const DPI = 200;
const MAX_SIDE = 4200;
export const MAX_PAGES = 40;                      // más páginas pesan demasiado para el navegador: la app de Mac no tiene este tope
const dpiFor = (pages) => (pages > 20 ? 150 : DPI);   // PDF largos: menos resolución para no agotar la memoria

const aqui = (p) => new URL(`../${p}`, import.meta.url).href;
let cargado = null;
// El lector se carga con el primer PDF: si un navegador antiguo no puede con él, las imágenes y el texto siguen funcionando.
async function lib() {
  cargado ??= import('../vendor/pdfjs/pdf.min.mjs').then((L) => { L.GlobalWorkerOptions.workerSrc = aqui('js/lector-pdf.js'); return L; });
  try { return await cargado; } catch (e) { cargado = null; throw e; }
}

/** Abre un PDF. `avisos` junta lo que el lector va anotando mientras lee (ver lector-avisos.js); `cerrar` suelta la memoria. */
async function abrir(data) {
  const L = await lib();
  const worker = new L.PDFWorker();
  const avisos = [];
  const oir = (e) => { const a = e.detail || (e.data && e.data.antifazAviso); if (a) avisos.push(a); };
  addEventListener('antifaz-aviso', oir);
  await worker.promise;
  worker.port.addEventListener('message', oir);
  const cerrar = async () => { removeEventListener('antifaz-aviso', oir); try { await tarea.destroy(); } finally { worker.destroy(); } };
  const tarea = L.getDocument({ data: new Uint8Array(data), worker, enableXfa: false,
    wasmUrl: aqui('vendor/pdfjs/wasm/'), iccUrl: aqui('vendor/pdfjs/iccs/'), cMapUrl: aqui('vendor/pdfjs/cmaps/'), standardFontDataUrl: aqui('vendor/pdfjs/standard_fonts/') });
  try { return { doc: await tarea.promise, avisos, cerrar }; } catch (e) { await cerrar(); throw e; }
}

export class PdfError extends Error { constructor(code, msg) { super(msg); this.code = code; } }

const MIN_PT = 3;   // el formato PDF no permite páginas de menos de 3 puntos por lado: saldrían como una mancha ilegible
const FALTA = /Unable to decode|ignoring XObject|Image dimensions are missing|Image exceeded/;
const SIN_LECTOR = /#getJsInstance/;   // no se pudo cargar el lector de esa clase de imagen: no es culpa del PDF

/** ¿Quedó alguna imagen de la página sin abrir? Una que se repite en varias páginas falla una sola vez: después llega vacía. */
async function faltaImagen(page) {
  const vacias = (objs) => [...objs].filter(([id, dato]) => dato === null && id.includes('img_')).map(([id]) => id);
  if (vacias(page.objs).length) return true;
  const comunes = new Set(vacias(page.commonObjs));
  return comunes.size > 0 && (await page.getOperatorList()).argsArray.some((a) => a && comunes.has(a[0]));
}

/** Cuántas páginas trae el PDF. Si topa con una que no está en el archivo, el lector deja de contar ahí y las siguientes desaparecerían
 *  sin aviso: entonces vale el número que anuncia el propio PDF, y las que no se alcanzan a leer se tratan como dañadas. */
async function contar(pdf) {
  const n = pdf.doc.numPages;
  const anunciadas = Number(pdf.avisos.map((a) => /invalid \/Pages tree \/Count: (\d+)/.exec(a)).filter(Boolean).at(-1)?.[1]);
  if (!(anunciadas > n)) return n;
  const cortado = await pdf.doc.getPage(n).then(() => false, () => true);
  return cortado ? anunciadas : n;
}

/** Una página dibujada, o `null` si el PDF la trae dañada. */
async function dibujar(pdf, i, dpi) {
  let page;
  const desde = pdf.avisos.length;
  if (i > pdf.doc.numPages) return null;
  try {
    page = await pdf.doc.getPage(i);
    const base = page.getViewport({ scale: 1 });
    if (!(Math.min(base.width, base.height) >= MIN_PT) || !Number.isFinite(base.width + base.height)) return null;
    const vp = page.getViewport({ scale: Math.min(dpi / 72, MAX_SIDE / Math.max(base.width, base.height)) });
    const c = lienzo(vp.width, vp.height);
    await page.render({ canvas: c, viewport: vp }).promise;
    const nuevos = pdf.avisos.slice(desde);
    if (nuevos.some((a) => SIN_LECTOR.test(a))) throw new PdfError('reader', 'No se cargó el lector de imágenes del PDF.');
    if (nuevos.some((a) => FALTA.test(a)) || await faltaImagen(page)) return null;
    return { canvas: c, size: { w: base.width, h: base.height } };
  } catch (e) {
    if (e instanceof PdfError) throw e;
    console.warn(`página ${i}:`, e);
    return null;
  } finally { if (page) page.cleanup(); }
}

function lienzo(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
  return c;
}

/** La hoja que va en lugar de una página dañada y lo dice. */
function hojaEnBlanco(texto, size, dpi) {
  const escala = Math.min(dpi / 72, MAX_SIDE / Math.max(size.w, size.h));
  const c = lienzo(size.w * escala, size.h * escala);
  const ctx = c.getContext('2d');
  const letra = Math.max(6, Math.round(Math.min(c.width, c.height) / 32));
  ctx.fillStyle = '#000'; ctx.font = `${letra}px Helvetica, Arial, sans-serif`; ctx.textAlign = 'center';
  const lineas = [''];
  for (const p of texto.split(' ')) {
    const junta = `${lineas.at(-1)} ${p}`.trim();
    if (ctx.measureText(junta).width > c.width * 0.8 && lineas.at(-1)) lineas.push(p); else lineas[lineas.length - 1] = junta;
  }
  lineas.forEach((l, n) => ctx.fillText(l, c.width / 2, c.height * 0.4 + n * letra * 1.5));
  return c;
}

const TEXTO_HOJA = (n) => `Página ${n}: no se pudo leer. El PDF original la trae dañada.`;

/** Cada página como imagen. `missing` son las que el PDF trae dañadas (desde 0): en su lugar va una hoja en blanco que lo dice, para que
 *  la cuenta de páginas no cambie y ninguna desaparezca sin aviso. `textoHoja(n)` da el texto de esa hoja en el idioma de la página.
 *  @returns {Promise<{pages: HTMLCanvasElement[], sizes: Array<{w:number,h:number}>, missing: number[]}>} tamaños en puntos PDF tal como se ven (rotación aplicada) */
export async function rasterize(data, textoHoja = TEXTO_HOJA) {
  let pdf;
  try { pdf = await abrir(data); }
  catch (e) {
    if (e && e.name === 'PasswordException') throw new PdfError('locked', 'El PDF tiene contraseña.');
    if (e && ['InvalidPDFException', 'FormatError', 'UnknownErrorException'].includes(e.name)) throw new PdfError('unreadable', 'No se pudo abrir el PDF.');
    throw e;
  }
  try {
    const n = await contar(pdf);
    if (n < 1) throw new PdfError('empty', 'El PDF no tiene páginas.');
    if (n > MAX_PAGES) throw new PdfError('tooMany', `El PDF tiene ${n} páginas.`);
    const dpi = dpiFor(n);
    const leidas = [];
    for (let i = 1; i <= n; i++) leidas.push(await dibujar(pdf, i, dpi));
    const sana = leidas.find(Boolean);
    if (!sana) throw new PdfError('damaged', 'Todas las páginas del PDF están dañadas.');
    const pages = []; const sizes = []; const missing = [];
    leidas.forEach((p, i) => {
      // La hoja toma el tamaño de la página de al lado.
      const size = p ? p.size : sizes.at(-1) || sana.size;
      if (!p) missing.push(i);
      pages.push(p ? p.canvas : hojaEnBlanco(textoHoja(i + 1), size, dpi)); sizes.push(size);
    });
    return { pages, sizes, missing };
  } finally { await pdf.cerrar(); }
}

const enc = new TextEncoder();
const num = (n) => (Math.round(n * 100) / 100).toString();

/** PDF mínimo: un objeto imagen JPEG por página. @param {{jpeg:Uint8Array,w:number,h:number,widthPt:number,heightPt:number}[]} pages */
export function buildPdf(pages) {
  const chunks = []; const offsets = []; let length = 0;
  const push = (x) => { const b = typeof x === 'string' ? enc.encode(x) : x; chunks.push(b); length += b.length; };
  const obj = (n, body) => { offsets[n] = length; push(`${n} 0 obj\n`); push(body); push('\nendobj\n'); };
  push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  const total = 2 + pages.length * 3;                       // 1 = catálogo, 2 = páginas, luego imagen, contenido y página por cada una
  const kids = pages.map((_, i) => `${5 + i * 3} 0 R`).join(' ');
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, `<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`);
  pages.forEach((p, i) => {
    const img = 3 + i * 3; const content = 4 + i * 3; const page = 5 + i * 3;
    offsets[img] = length;
    push(`${img} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`);
    push(p.jpeg); push('\nendstream\nendobj\n');
    const stream = `q ${num(p.widthPt)} 0 0 ${num(p.heightPt)} 0 0 cm /Im0 Do Q`;
    obj(content, `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    obj(page, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(p.widthPt)} ${num(p.heightPt)}] /Resources << /XObject << /Im0 ${img} 0 R >> >> /Contents ${content} 0 R >>`);
  });
  const xref = length;
  let table = `xref\n0 ${total + 1}\n0000000000 65535 f \n`;
  for (let n = 1; n <= total; n++) table += `${String(offsets[n]).padStart(10, '0')} 00000 n \n`;
  push(table);
  push(`trailer\n<< /Size ${total + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  const out = new Uint8Array(length); let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}

/** Páginas ya tapadas (canvas) + su tamaño en puntos → bytes del PDF nuevo. */
export async function pdfFromCanvases(canvases, sizes, quality = 0.85) {
  const pages = [];
  for (let i = 0; i < canvases.length; i++) {
    const blob = await encode(canvases[i], 'image/jpeg', quality);
    pages.push({ jpeg: new Uint8Array(await blob.arrayBuffer()), w: canvases[i].width, h: canvases[i].height, widthPt: sizes[i].w, heightPt: sizes[i].h });
  }
  return buildPdf(pages);
}

/** Todo el texto que se puede extraer de un PDF (para pruebas). */
export async function extractText(bytes) {
  const pdf = await abrir(bytes);
  let out = '';
  for (let i = 1; i <= pdf.doc.numPages; i++) { const t = await (await pdf.doc.getPage(i)).getTextContent(); out += t.items.map((x) => x.str).join(' ') + '\n'; }
  await pdf.cerrar();
  return out;
}
