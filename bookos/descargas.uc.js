"use strict";

(() => {
  const lista = document.getElementById("downloadsListBox");
  if (!lista) return;

  const html = "http://www.w3.org/1999/xhtml";
  const cabecera = document.createElementNS(html, "header");
  cabecera.id = "bookos-cabecera-descargas";

  const titulo = document.createElementNS(html, "h1");
  document.l10n.ready.then(() => { titulo.textContent = document.title; });

  document.l10n.addResourceIds(["browser/places.ftl"]);
  const buscar = document.createElementNS(html, "input");
  buscar.type = "search";
  buscar.setAttribute("aria-controls", lista.id);
  document.l10n.setAttributes(buscar, "places-search-downloads");
  document.l10n.translateElements([buscar]).then(() => buscar.setAttribute("aria-label", buscar.placeholder));
  buscar.addEventListener("input", () => { lista._placesView.searchTerm = buscar.value; });

  const limpiar = document.createXULElement("toolbarbutton");
  const comandoLimpiar = document.getElementById("downloadsCmd_clearDownloads");
  limpiar.className = "tabbable";
  limpiar.setAttribute("command", comandoLimpiar.id);
  document.l10n.setAttributes(limpiar, "downloads-clear-downloads-button");
  comandoLimpiar.addEventListener("command", evento => {
    // El despachador de Firefox depende del foco. El controlador de la lista
    // también puede limpiar cuando el botón o el buscador tienen el foco.
    evento.stopPropagation();
    lista._placesView.doCommand(comandoLimpiar.id);
  });

  cabecera.append(titulo, buscar, limpiar);
  lista.before(cabecera);

  const sinResultados = document.createElementNS(html, "p");
  sinResultados.id = "bookos-descargas-sin-resultados";
  sinResultados.setAttribute("role", "status");
  document.l10n.addResourceIds(["toolkit/main-window/findbar.ftl"]);
  document.l10n.setAttributes(sinResultados, "findbar-not-found");
  lista.parentNode.append(sinResultados);
})();
