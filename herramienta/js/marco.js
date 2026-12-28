// Lo primero que corre, antes que cualquier otra cosa. Si otra página abrió esta dentro de la suya, no se usa aquí: quien la incrusta
// podría taparla en parte o poner la suya encima para engañar a la persona. Solo se muestra un aviso con un enlace para abrirla aparte.
(function () {
  if (window.top === window.self) return;
  window.stop();   // no se carga ni se ejecuta nada más de esta página
  var textos = {
    es: ['Antifaz está abierta dentro de otra página', 'Para proteger tus datos, aquí no funciona. Ábrela aparte y revisa que la dirección sea la de Antifaz.', 'Abrir Antifaz aparte'],
    en: ['Antifaz is open inside another page', 'To protect your data, it does not work here. Open it on its own and check that the address is the one of Antifaz.', 'Open Antifaz on its own'],
    pt: ['O Antifaz está aberto dentro de outra página', 'Para proteger seus dados, aqui ele não funciona. Abra separado e confira se o endereço é o do Antifaz.', 'Abrir o Antifaz separado'],
  };
  var idioma = (navigator.languages || [navigator.language]).map(function (l) { return String(l).slice(0, 2).toLowerCase(); }).filter(function (l) { return textos[l]; })[0] || 'es';
  var t = textos[idioma];
  var pon = function (tipo, texto, estilo) { var e = document.createElement(tipo); e.textContent = texto; e.style.cssText = estilo; return e; };
  var titulo = pon('h1', t[0], 'font-size:20px;margin:0');
  var enlace = pon('a', t[2], 'color:#000;font-weight:600');
  enlace.href = location.origin + location.pathname; enlace.target = '_blank'; enlace.rel = 'noopener noreferrer';
  var caja = document.createElement('main');
  caja.style.cssText = 'max-width:46ch;margin:0 auto;padding:32px 20px;display:flex;flex-direction:column;gap:12px';
  caja.append(titulo, pon('p', t[1], 'margin:0'), enlace);
  var cuerpo = document.createElement('body');
  cuerpo.style.cssText = 'margin:0;background:#fff;color:#000;font:16px/1.5 system-ui,sans-serif';
  cuerpo.append(caja);
  document.documentElement.lang = idioma;
  if (document.body) document.body.replaceWith(cuerpo); else document.documentElement.append(cuerpo);
})();
