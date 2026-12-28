// Service worker: deja la página disponible sin conexión y la mantiene al día.
// - Archivos de la página (HTML, JS, CSS, textos): red primero (siempre la última versión si hay internet), copia guardada si no hay.
// - Lector de texto y de PDF (vendor/): copia guardada primero (son pesados y no cambian).
// No guarda ni envía nada que el usuario cargue: solo copia archivos del propio sitio.
const VERSION = '0.8.3';
const SHELL = `antifaz-shell-${VERSION}`;
const VENDOR = 'antifaz-vendor-v2';
const SHELL_FILES = ['./', 'index.html', 'manifest.webmanifest', 'version.json', 'css/app.css', 'js/app.js', 'js/i18n.js', 'js/rules.js', 'js/contexto-nombres.js', 'js/ocr.js', 'js/redact.js', 'js/disguise.js', 'js/pdfio.js', 'js/lector-pdf.js', 'js/lector-avisos.js', 'js/marco.js', 'js/raf.js', 'js/version.js',
  'i18n/mac-en.json', 'i18n/mac-pt-BR.json', 'i18n/web-en.json', 'i18n/web-pt-BR.json', 'icons/favicon-32.png', 'icons/favicon.svg', 'icons/apple-touch-icon.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png'];
const VENDOR_FILES = ['vendor/tesseract/tesseract.min.js', 'vendor/tesseract/worker.min.js', 'vendor/pdfjs/pdf.min.mjs', 'vendor/pdfjs/pdf.worker.min.mjs',
  'vendor/pdfjs/wasm/jbig2.wasm', 'vendor/pdfjs/wasm/openjpeg.wasm', 'vendor/pdfjs/wasm/qcms_bg.wasm'];
// Tablas de letras (sobre todo chinas, japonesas y coreanas), letras y perfiles de color que algunos PDF no traen adentro.
const CMAPS = '78-EUC-H 78-EUC-V 78-H 78-RKSJ-H 78-RKSJ-V 78-V 78ms-RKSJ-H 78ms-RKSJ-V 83pv-RKSJ-H 90ms-RKSJ-H 90ms-RKSJ-V 90msp-RKSJ-H 90msp-RKSJ-V 90pv-RKSJ-H 90pv-RKSJ-V Add-H Add-RKSJ-H Add-RKSJ-V Add-V Adobe-CNS1-0 Adobe-CNS1-1 Adobe-CNS1-2 Adobe-CNS1-3 Adobe-CNS1-4 Adobe-CNS1-5 Adobe-CNS1-6 Adobe-CNS1-UCS2 Adobe-GB1-0 Adobe-GB1-1 Adobe-GB1-2 Adobe-GB1-3 Adobe-GB1-4 Adobe-GB1-5 Adobe-GB1-UCS2 Adobe-Japan1-0 Adobe-Japan1-1 Adobe-Japan1-2 Adobe-Japan1-3 Adobe-Japan1-4 Adobe-Japan1-5 Adobe-Japan1-6 Adobe-Japan1-UCS2 Adobe-Korea1-0 Adobe-Korea1-1 Adobe-Korea1-2 Adobe-Korea1-UCS2 B5-H B5-V B5pc-H B5pc-V CNS-EUC-H CNS-EUC-V CNS1-H CNS1-V CNS2-H CNS2-V ETHK-B5-H ETHK-B5-V ETen-B5-H ETen-B5-V ETenms-B5-H ETenms-B5-V EUC-H EUC-V Ext-H Ext-RKSJ-H Ext-RKSJ-V Ext-V GB-EUC-H GB-EUC-V GB-H GB-V GBK-EUC-H GBK-EUC-V GBK2K-H GBK2K-V GBKp-EUC-H GBKp-EUC-V GBT-EUC-H GBT-EUC-V GBT-H GBT-V GBTpc-EUC-H GBTpc-EUC-V GBpc-EUC-H GBpc-EUC-V H HKdla-B5-H HKdla-B5-V HKdlb-B5-H HKdlb-B5-V HKgccs-B5-H HKgccs-B5-V HKm314-B5-H HKm314-B5-V HKm471-B5-H HKm471-B5-V HKscs-B5-H HKscs-B5-V Hankaku Hiragana KSC-EUC-H KSC-EUC-V KSC-H KSC-Johab-H KSC-Johab-V KSC-V KSCms-UHC-H KSCms-UHC-HW-H KSCms-UHC-HW-V KSCms-UHC-V KSCpc-EUC-H KSCpc-EUC-V Katakana NWP-H NWP-V RKSJ-H RKSJ-V Roman UniCNS-UCS2-H UniCNS-UCS2-V UniCNS-UTF16-H UniCNS-UTF16-V UniCNS-UTF32-H UniCNS-UTF32-V UniCNS-UTF8-H UniCNS-UTF8-V UniGB-UCS2-H UniGB-UCS2-V UniGB-UTF16-H UniGB-UTF16-V UniGB-UTF32-H UniGB-UTF32-V UniGB-UTF8-H UniGB-UTF8-V UniJIS-UCS2-H UniJIS-UCS2-HW-H UniJIS-UCS2-HW-V UniJIS-UCS2-V UniJIS-UTF16-H UniJIS-UTF16-V UniJIS-UTF32-H UniJIS-UTF32-V UniJIS-UTF8-H UniJIS-UTF8-V UniJIS2004-UTF16-H UniJIS2004-UTF16-V UniJIS2004-UTF32-H UniJIS2004-UTF32-V UniJIS2004-UTF8-H UniJIS2004-UTF8-V UniJISPro-UCS2-HW-V UniJISPro-UCS2-V UniJISPro-UTF8-V UniJISX0213-UTF32-H UniJISX0213-UTF32-V UniJISX02132004-UTF32-H UniJISX02132004-UTF32-V UniKS-UCS2-H UniKS-UCS2-V UniKS-UTF16-H UniKS-UTF16-V UniKS-UTF32-H UniKS-UTF32-V UniKS-UTF8-H UniKS-UTF8-V V WP-Symbol';
const HEAVY_FILES = ['vendor/tesseract/tesseract-core-simd-lstm.wasm.js', 'vendor/tesseract/tesseract-core-lstm.wasm.js', 'vendor/tessdata/spa.traineddata.gz', 'vendor/tessdata/eng.traineddata.gz', 'vendor/tessdata/por.traineddata.gz',
  'vendor/pdfjs/wasm/jbig2_nowasm_fallback.js', 'vendor/pdfjs/wasm/openjpeg_nowasm_fallback.js',
  'vendor/pdfjs/iccs/CGATS001Compat-v2-micro.icc',
  'vendor/pdfjs/standard_fonts/FoxitDingbats.pfb', 'vendor/pdfjs/standard_fonts/FoxitFixed.pfb', 'vendor/pdfjs/standard_fonts/FoxitFixedBold.pfb', 'vendor/pdfjs/standard_fonts/FoxitFixedBoldItalic.pfb', 'vendor/pdfjs/standard_fonts/FoxitFixedItalic.pfb', 'vendor/pdfjs/standard_fonts/FoxitSerif.pfb', 'vendor/pdfjs/standard_fonts/FoxitSerifBold.pfb', 'vendor/pdfjs/standard_fonts/FoxitSerifBoldItalic.pfb', 'vendor/pdfjs/standard_fonts/FoxitSerifItalic.pfb', 'vendor/pdfjs/standard_fonts/FoxitSymbol.pfb', 'vendor/pdfjs/standard_fonts/LiberationSans-Bold.ttf', 'vendor/pdfjs/standard_fonts/LiberationSans-BoldItalic.ttf', 'vendor/pdfjs/standard_fonts/LiberationSans-Italic.ttf', 'vendor/pdfjs/standard_fonts/LiberationSans-Regular.ttf',
  ...CMAPS.split(' ').map((f) => `vendor/pdfjs/cmaps/${f}.bcmap`)];

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const shell = await caches.open(SHELL);
    await Promise.all(SHELL_FILES.map((f) => shell.add(new Request(f, { cache: 'reload' })).catch(() => {})));
    const vendor = await caches.open(VENDOR);
    // Lo pesado que no cambió (el lector de texto y los idiomas) se pasa de la copia anterior: no se vuelve a descargar.
    for (const k of await caches.keys()) {
      if (!k.startsWith('antifaz-vendor-') || k === VENDOR) continue;
      const before = await caches.open(k);
      for (const f of [...VENDOR_FILES, ...HEAVY_FILES]) { const hit = await before.match(f); if (hit && !(await vendor.match(f))) await vendor.put(f, hit); }
    }
    await Promise.all(VENDOR_FILES.map((f) => vendor.match(f).then((hit) => hit || vendor.add(f)).catch(() => {})));
    self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (/^antifaz-(shell|vendor)-/.test(k) && k !== SHELL && k !== VENDOR) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  const isVendor = url.pathname.includes('/vendor/');
  e.respondWith((async () => {
    if (isVendor) {
      const hit = await caches.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) (await caches.open(VENDOR)).put(req, res.clone());
      return res;
    }
    try {
      const res = await fetch(req, { cache: 'no-cache' });
      if (res.ok) (await caches.open(SHELL)).put(req, res.clone());
      return res;
    } catch (err) {
      const hit = await caches.match(req, { ignoreSearch: true });
      if (hit) return hit;
      throw err;
    }
  })());
});

// «Preparar para usar sin conexión»: guarda también el lector de texto y los idiomas (unos 11 MB, una sola vez).
self.addEventListener('message', (e) => {
  if (!e.data || e.data.type !== 'prepare-offline') return;
  e.waitUntil((async () => {
    const vendor = await caches.open(VENDOR);
    let done = 0;
    let failed = 0; // archivos que no se pudieron bajar: la página no debe decir «Listo» si falta alguno
    for (const f of HEAVY_FILES) {
      try { if (!(await vendor.match(f))) await vendor.add(f); } catch (err) { failed++; /* se reintenta la próxima vez */ }
      done++;
      (await self.clients.matchAll()).forEach((c) => c.postMessage({ type: 'offline-progress', done, failed, total: HEAVY_FILES.length }));
    }
  })());
});
