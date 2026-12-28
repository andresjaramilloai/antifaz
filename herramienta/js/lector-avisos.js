// Corre dentro del trabajador del lector de PDF, antes que él. El lector no se detiene cuando no puede abrir una imagen de la página: la
// deja en blanco y solo lo anota en su consola. Aquí esas notas se pasan a la página (pdfio.js), que no puede callar que falta algo.
const nota = console.warn.bind(console);
console.warn = (...partes) => {
  const texto = partes.join(' ');
  if (typeof document === 'undefined') postMessage({ antifazAviso: texto });
  else dispatchEvent(new CustomEvent('antifaz-aviso', { detail: texto }));   // sin trabajador, el lector corre en la misma página
  nota(...partes);
};
