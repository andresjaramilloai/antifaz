// Marca en <html> desde qué equipo se visita la página, antes de pintarla: mac, windows, movil u otro.
// Para revisar las demás versiones sin tener esos equipos: ?equipo=windows (o movil, otro, intel, viejo).
(() => {
  const raiz = document.documentElement;
  const n = navigator;
  const sistema = `${(n.userAgentData && n.userAgentData.platform) || n.platform || ""} ${n.userAgent}`;
  const poner = (equipo, aviso) => {
    raiz.dataset.equipo = equipo;
    if (aviso) raiz.dataset.aviso = aviso;
    else delete raiz.dataset.aviso;
  };
  raiz.classList.add("con-js");

  const pedido = new URLSearchParams(location.search).get("equipo");
  if (pedido === "intel" || pedido === "viejo") return poner("mac", pedido);
  if (["mac", "windows", "movil", "otro"].includes(pedido)) return poner(pedido);

  // Un iPad se presenta como «Macintosh»; se distingue porque recibe varios dedos a la vez.
  if (/iPhone|iPad|iPod|Android/i.test(sistema) || (/Mac/.test(sistema) && n.maxTouchPoints > 1))
    return poner("movil");
  if (/Win/i.test(sistema)) return poner("windows");
  if (!/Mac/i.test(sistema)) return poner("otro");
  poner("mac");
  // Safari no dice qué procesador ni qué macOS tiene; Chrome y Edge sí.
  if (n.userAgentData && n.userAgentData.getHighEntropyValues)
    n.userAgentData.getHighEntropyValues(["architecture", "platformVersion"]).then(
      (d) => {
        if (d.architecture === "x86") poner("mac", "intel");
        else if (parseInt(d.platformVersion, 10) < 15) poner("mac", "viejo");
      },
      () => {},
    );
})();
