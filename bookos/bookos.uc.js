// La parte de la interfaz de BookOS que no se puede hacer solo con CSS. Corre
// una vez por ventana, en el ámbito de browser.xhtml, cuando Firefox avisa de
// browser-delayed-startup-finished (gBrowser y CustomizableUI ya existen).
"use strict";

(() => {
  const raiz = document.documentElement;
  const pestanas = document.getElementById("TabsToolbar");
  // Textos propios en castellano e inglés (HIG §12). Sigue el idioma de la
  // interfaz de Firefox, que es el del paquete de idioma, y no el del
  // sistema: así nunca se mezcla con los menús de Firefox.
  const ES = Services.locale.appLocaleAsBCP47.startsWith("es");
  const t = (es, en) => (ES ? es : en);
  const HTML = "http://www.w3.org/1999/xhtml";
  const el = (etiqueta, atributos = {}, ...hijos) => {
    const nodo = document.createElementNS(HTML, etiqueta);
    for (const [k, v] of Object.entries(atributos)) nodo.setAttribute(k, v);
    nodo.append(...hijos);
    return nodo;
  };

  // El atajo y «Mostrar todas las descargas» comparten este comando.
  BrowserCommands.downloadsUI = () => switchToTabHavingURI("about:downloads", true);

  // ── Marca en los paquetes de idioma ───────────────────────────────────────
  // La marca en inglés va dentro de omni.ja (construir.sh), pero cada paquete
  // de idioma trae su propio brand.ftl («Acerca de Firefox»). Las
  // traducciones se resuelven por «metafuente» y cada paquete es la suya, así
  // que se registra una fuente sombra con solo nuestro brand.ftl dentro de
  // cada paquete activo, como hace Firefox con las de la pestaña nueva
  // (AboutNewTabResourceMapping.sys.mjs). Modificar el paquete no vale: pierde
  // la firma y Firefox lo borra al arrancar.
  {
    const { Langpack } = ChromeUtils.importESModule("resource://gre/modules/Extension.sys.mjs");
    const registro = L10nRegistry.getInstance();
    const fuentes = [...Langpack.activeLangpackIds]
      .map(id => `aether-marca-${id}`)
      .filter(nombre => !registro.hasSource(nombre))
      .map(
        nombre =>
          new L10nFileSource(
            nombre,
            nombre.slice("aether-marca-".length),
            Services.locale.availableLocales,
            "resource://aether/{locale}/"
          )
      );
    if (fuentes.length) registro.registerSources(fuentes);
    if (ES) {
      // El paquete de idioma aún no trae las etiquetas del menú abreviado.
      // Un recurso separado completa sus mensajes sin sustituir el archivo nativo.
      for (const id of ["app", ...Langpack.activeLangpackIds]) {
        const nombre = `bookos-menu-${id}`;
        if (registro.hasSource(nombre)) continue;
        registro.registerSources([new L10nFileSource(
          nombre, id, Services.locale.availableLocales, "resource://bookos/l10n/es/",
          { addResourceOptions: { allowOverrides: true } }
        )]);
      }
      gBrowser.translateTabContextMenu();
      document.l10n.addResourceIds(["bookos-tab-context.ftl"]);
    }
  }

  // ── Disposición ────────────────────────────────────────────────────────────
  // Solo la primera vez: CustomizableUI guarda la disposición en el perfil, y
  // si se forzara en cada arranque se perdería lo que el usuario recoloque.
  // Subir DISPOSICION si cambia la disposición de fábrica.
  const DISPOSICION = 4;

  if (CustomizableUI.getWidget("bookos-compartir")?.provider !== CustomizableUI.PROVIDER_API) {
    // Firefox en Linux no tiene botón de compartir (no hay hoja de compartir
    // del sistema a la que llamar): este abre la de BookOS, #bookos-compartir-menu.
    CustomizableUI.createWidget({
      id: "bookos-compartir",
      label: t("Compartir", "Share"),
      tooltiptext: t("Compartir esta página", "Share this page"),
      defaultArea: CustomizableUI.AREA_NAVBAR,
      onCommand(ev) {
        const win = ev.target.ownerDocument.defaultView;
        if (win.isBlankPageURL(win.gBrowser.currentURI.spec)) return;
        win.document.getElementById("bookos-compartir-menu").openPopup(ev.target, "after_start");
      },
    });
  }
  if (CustomizableUI.getWidget("bookos-pestanas")?.provider !== CustomizableUI.PROVIDER_API) {
    // Vista de todas las pestañas en cuadrícula (como en Safari), en lugar
    // de la lista desplegable de Firefox.
    CustomizableUI.createWidget({
      id: "bookos-pestanas",
      label: t("Todas las pestañas", "All tabs"),
      tooltiptext: t("Ver todas las pestañas (Ctrl+Shift+L)", "Show all tabs (Ctrl+Shift+L)"),
      defaultArea: CustomizableUI.AREA_TABSTRIP,
      onCommand(ev) {
        ev.target.ownerDocument.defaultView.bookosVistaPestanas();
      },
    });
  }

  const disposicion = Services.prefs.getIntPref("bookos.disposicion", 0);
  if (disposicion < 1) {
    // Se mueve sobre la disposición de fábrica en vez de escribirla entera:
    // así se conservan sus muelles y lo que añadan las extensiones.
    const { AREA_TABSTRIP, AREA_NAVBAR } = CustomizableUI;
    ["sidebar-button", "alltabs-button", "new-tab-button"].forEach((id, i) =>
      CustomizableUI.addWidgetToArea(id, AREA_TABSTRIP, i)
    );
    for (const id of ["home-button", "fxa-toolbar-menu-button"]) {
      CustomizableUI.removeWidgetFromArea(id);
    }
    const posicion = id => CustomizableUI.getPlacementOfWidget(id).position;
    CustomizableUI.addWidgetToArea("bookos-compartir", AREA_NAVBAR, posicion("urlbar-container"));
    CustomizableUI.moveWidgetWithinArea("stop-reload-button", posicion("urlbar-container") + 1);
  }
  if (disposicion < 2) {
    // La versión 1 ponía el modo enfoque en la barra; ahora va arriba.
    CustomizableUI.removeWidgetFromArea("bookos-enfoque");
  }
  if (disposicion < 3) {
    // Su sitio (arriba a la izquierda) es ahora el del menú principal. La
    // barra lateral sigue a mano con Ctrl+B y desde el menú.
    CustomizableUI.removeWidgetFromArea("sidebar-button");
  }
  if (disposicion < 4) {
    // La lista de pestañas de Firefox deja su sitio a la vista en cuadrícula.
    const sitio = CustomizableUI.getPlacementOfWidget("alltabs-button");
    CustomizableUI.addWidgetToArea("bookos-pestanas", CustomizableUI.AREA_TABSTRIP, sitio?.position ?? 0);
    CustomizableUI.removeWidgetFromArea("alltabs-button");
  }
  Services.prefs.setIntPref("bookos.disposicion", DISPOSICION);
  for (const id of ["new-tab-button", "tabs-newtab-button", "vertical-tabs-newtab-button"]) {
    document.getElementById(id).setAttribute("key", "key_newNavigatorTab");
  }
  // Firefox bloquea el ancho al cerrar con el ratón, pero solo lo libera al
  // entrar en el contenido. Salir de la fila también debe recuperar el reparto.
  gBrowser.tabContainer.addEventListener("mouseleave", () => gBrowser.tabContainer._unlockTabSizing());

  // ── Menú de compartir ─────────────────────────────────────────────────────
  // Por ventana: los menús viven en el documento de cada una.
  const menuCompartir = document.createXULElement("menupopup");
  menuCompartir.id = "bookos-compartir-menu";
  const opcion = (etiqueta, accion) => {
    const item = document.createXULElement("menuitem");
    item.setAttribute("label", etiqueta);
    item.addEventListener("command", accion);
    menuCompartir.append(item);
  };
  const copiado = () =>
    ConfirmationHint.show(document.getElementById("bookos-compartir"), "confirmation-hint-link-copied");
  opcion(t("Copiar enlace", "Copy link"), () => {
    gClipboard.write(gBrowser.currentURI.displaySpec);
    copiado();
  });
  opcion(t("Copiar título y enlace", "Copy title and link"), () => {
    gClipboard.write(`${gBrowser.selectedTab.label}\n${gBrowser.currentURI.displaySpec}`);
    copiado();
  });
  opcion(t("Enviar por correo", "Email link"), () => MailIntegration.sendLinkForBrowser(gBrowser.selectedBrowser));
  // Book Share (Quick Share de BookOS) vive en Ajustes: se le pasa el enlace
  // y Ajustes abre su hoja de dispositivos cercanos. Con setsid para que
  // Ajustes no quede colgando como hijo del navegador si no estaba abierto.
  // Solo se ofrece si Ajustes está instalado.
  const { Subprocess } = ChromeUtils.importESModule("resource://gre/modules/Subprocess.sys.mjs");
  Subprocess.pathSearch("bookos-settings").then(
    () => {
      const item = document.createXULElement("menuitem");
      item.setAttribute("label", t("Enviar con Book Share", "Send with Book Share"));
      item.addEventListener("command", () => {
        const url = gBrowser.currentURI.displaySpec;
        if (!/^https?:/.test(url)) return;
        Subprocess.call({
          command: "/usr/bin/setsid",
          arguments: ["-f", "bookos-settings", "--share-url", url],
        });
      });
      menuCompartir.prepend(item, document.createXULElement("menuseparator"));
    },
    () => {}
  );
  document.getElementById("mainPopupSet").append(menuCompartir);

  // ── El menú principal, arriba a la izquierda (diseño de Figma) ───────────
  // PanelUI ancla el menú siempre a #PanelUI-menu-button, así que en vez de
  // abrirlo desde otro botón se mueve el suyo. Va delante del área
  // personalizable de las pestañas y no dentro: CustomizableUI rehace esa
  // área y no espera nodos ajenos en ella. Al cambiar entre pestañas
  // horizontales y verticales, CustomizableUI lo devuelve a la barra de
  // navegación (medido: ya está allí al volver de setBoolPref), así que se
  // recoloca cada vez. En una microtarea: este observador se avisa antes que
  // el de CustomizableUI y lo recolocaba para que acto seguido se lo llevara.
  const menuArriba = () =>
    document
      .getElementById("TabsToolbar-customization-target")
      .before(document.getElementById("PanelUI-button"));
  menuArriba();
  const alCambiarOrientacion = () => Promise.resolve().then(menuArriba);
  Services.prefs.addObserver("sidebar.verticalTabs", alCambiarOrientacion);
  window.addEventListener("unload", () => Services.prefs.removeObserver("sidebar.verticalTabs", alCambiarOrientacion));
  // Abre hacia la derecha: con la posición de fábrica (pegado al borde
  // derecho del botón) se salía de la ventana por la izquierda.
  document.getElementById("appMenu-popup").setAttribute("position", "bottomleft topleft");

  const menuPrincipal = document.getElementById("appMenu-popup");
  const botonMenu = document.getElementById("PanelUI-menu-button");
  // XUL no enfoca este botón por código hasta que tiene tabindex; -1 permite
  // volver con Escape sin añadir una parada al recorrido de Tab de la barra.
  botonMenu.setAttribute("tabindex", "-1");
  // El clic que cierra un menú debe poder abrir el siguiente botón de la barra.
  menuPrincipal.setAttribute("consumeoutsideclicks", "false");
  menuCompartir.setAttribute("consumeoutsideclicks", "false");
  let menuOrdenado = false;
  document.addEventListener("ViewShowing", ev => {
    if (ev.target.id !== "appMenu-mainView" || menuOrdenado) return;
    menuOrdenado = true;
    const cuerpo = ev.target.querySelector(".panel-subview-body");
    const grupos = [
      ["appMenu-new-tab-button2", "appMenu-new-window-button2", "appMenu-new-private-window-button2"],
      ["appMenu-bookmarks-button", "appMenu-history-button", "appMenu-tab-groups-button", "appMenu-downloads-button", "appMenu-passwords-button"],
      ["appMenu-find-button2", "appMenu-translate-button", "appMenu-save-file-button2", "appMenu-print-button2", "appMenu-zoom-controls"],
      ["appMenu-extensions-themes-button", "appMenu-unified-extensions-button", "appMenu-more-button2"],
      ["appMenu-settings-button", "appMenu-help-button2"],
      ["appMenu-quit-button2"],
    ];
    for (const separador of cuerpo.querySelectorAll(":scope > toolbarseparator:not([id])")) separador.remove();
    for (const [indice, grupo] of grupos.entries()) {
      if (indice) cuerpo.append(document.createXULElement("toolbarseparator"));
      for (const id of grupo) cuerpo.append(document.getElementById(id));
    }
  });

  const posicionesMenu = new WeakMap();
  let vistaMenu = null;
  let teclaMenu = null;
  menuPrincipal.addEventListener("ViewShowing", () => {
    if (!vistaMenu) return;
    const cuerpo = vistaMenu.querySelector(".panel-subview-body");
    posicionesMenu.set(vistaMenu, {
      desplazamiento: cuerpo.scrollTop,
      foco: vistaMenu.contains(document.activeElement) ? document.activeElement : null,
    });
  });
  menuPrincipal.addEventListener("ViewShown", ev => {
    vistaMenu = ev.target;
    const posicion = posicionesMenu.get(vistaMenu);
    if (posicion) {
      vistaMenu.querySelector(".panel-subview-body").scrollTop = posicion.desplazamiento;
      posicion.foco?.focus({ preventScroll: true });
    }
    if (teclaMenu) {
      const tecla = teclaMenu;
      teclaMenu = null;
      const { PanelView } = ChromeUtils.importESModule("moz-src:///browser/components/customizableui/PanelMultiView.sys.mjs");
      PanelView.forNode(vistaMenu).keyNavigation(tecla);
    }
  });
  menuPrincipal.addEventListener("popuphidden", ev => {
    if (ev.target !== menuPrincipal) return;
    vistaMenu = null;
    teclaMenu = null;
  });
  // Las vistas nativas ignoran teclas mientras se deslizan. Terminar la
  // transición y entregar la tecla a ViewShown evita perder pulsaciones rápidas.
  window.addEventListener("keydown", ev => {
    if (menuPrincipal.state !== "open") return;
    if ([...document.querySelectorAll("menupopup")].some(menu => menu.state === "open")) return;
    if (ev.key === "Escape") {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      PanelUI.hide();
      botonMenu.focus();
      return;
    }
    const multivista = document.getElementById("appMenu-multiView");
    if (!multivista.hasAttribute("transitioning") ||
        !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "Tab", "Enter", "NumpadEnter", "Space"].includes(ev.code)) return;
    ev.preventDefault();
    ev.stopImmediatePropagation();
    teclaMenu = new KeyboardEvent("keydown", {
      key: ev.key, code: ev.code, shiftKey: ev.shiftKey,
      ctrlKey: ev.ctrlKey, altKey: ev.altKey, metaKey: ev.metaKey,
    });
    for (const animacion of multivista.getAnimations({ subtree: true })) {
      if (animacion instanceof CSSTransition) animacion.finish();
    }
  }, true);

  // El menú contextual nativo sigue al puntero y tapa la pestaña. Mantener
  // triggerEvent permite que Firefox actúe sobre la pulsada, aunque no sea
  // la seleccionada, y conserve la selección múltiple y los submenús.
  gBrowser.tabContainer.addEventListener("contextmenu", ev => {
    if (ev.defaultPrevented) return;
    const tab = ev.target.closest("tab");
    if (!tab) return;
    ev.preventDefault();
    document.getElementById("tabContextMenu").openPopup(tab, {
      position: "after_start",
      isContextMenu: true,
      triggerEvent: ev,
    });
  });

  // ── Fila del título: enfoque y extensiones junto a los botones de ventana.
  // Así la barra de navegación queda solo con lo que se usa al navegar y se
  // puede centrar. Son nodos fijos de Firefox (no widgets), así que se mueven
  // sin pasar por CustomizableUI; Firefox los busca por id.
  const acciones = document.createXULElement("hbox");
  acciones.id = "bookos-acciones";
  const enfoque = document.createXULElement("toolbarbutton");
  enfoque.id = "bookos-enfoque";
  enfoque.className = "toolbarbutton-1";
  enfoque.setAttribute("tooltiptext", t("Modo enfoque (F11)", "Focus mode (F11)"));
  enfoque.addEventListener("command", () => (window.fullScreen = !window.fullScreen));
  acciones.append(enfoque, document.getElementById("unified-extensions-button"));
  const pestanasVertical = document.createXULElement("toolbarbutton");
  pestanasVertical.id = "bookos-pestanas-vertical";
  pestanasVertical.className = "toolbarbutton-1";
  pestanasVertical.setAttribute("label", t("Todas las pestañas", "All tabs"));
  pestanasVertical.setAttribute("tooltiptext", t("Ver todas las pestañas (Ctrl+Shift+L)", "Show all tabs (Ctrl+Shift+L)"));
  pestanasVertical.addEventListener("command", () => window.bookosVistaPestanas());
  pestanas.append(pestanasVertical, acciones);

  const keyset = document.createXULElement("keyset");
  keyset.id = "bookos-keyset";
  const teclaVistaGlobal = document.createXULElement("key");
  teclaVistaGlobal.id = "bookos-key-pestanas";
  teclaVistaGlobal.setAttribute("key", "L");
  teclaVistaGlobal.setAttribute("modifiers", "accel,shift");
  teclaVistaGlobal.setAttribute("reserved", "false");
  teclaVistaGlobal.addEventListener("command", () => window.bookosVistaPestanas());
  keyset.append(teclaVistaGlobal);
  document.getElementById("mainKeyset")?.after(keyset);

  // La estrella va fuera de la barra de direcciones. Es un nodo fijo de
  // #urlbar y no un widget, así que
  // CustomizableUI no la puede mover; BookmarkingUI la busca por id y sigue
  // anclando su panel a ella esté donde esté. Va tras #stop-reload-button
  // (oculto, ver bookos.css) para que nada se cuele entre barra y estrella.
  document
    .getElementById("stop-reload-button")
    .after(document.getElementById("star-button-box"));

  // Recargar dentro de la barra, al final. Un botón propio y no el de la
  // barra de herramientas: ese no se puede meter ahí sin sacarlo de
  // CustomizableUI, y superponerlo no vale porque la barra se pinta encima.
  const recargar = document.createXULElement("hbox");
  recargar.id = "bookos-recargar";
  recargar.className = "urlbar-page-action";
  recargar.setAttribute("role", "button");
  recargar.setAttribute("tabindex", "0");
  const iconoRecargar = document.createXULElement("image");
  iconoRecargar.className = "urlbar-icon";
  recargar.append(iconoRecargar);
  document.getElementById("page-action-buttons").append(recargar);
  const activarRecargar = ev => {
    if (recargar.hasAttribute("parar")) {
      BrowserCommands.stop();
      return;
    }
    recargar.removeAttribute("girando");
    recargar.getBoundingClientRect();
    recargar.setAttribute("girando", "");
    BrowserCommands.reloadOrDuplicate(ev);
  };
  recargar.addEventListener("animationend", () => recargar.removeAttribute("girando"));
  recargar.addEventListener("click", activarRecargar);
  recargar.addEventListener("keydown", ev => {
    if (ev.key === "Enter" || ev.key === " ") {
      ev.preventDefault();
      activarRecargar(ev);
    }
  });
  // Browser:Stop solo está activo mientras la página carga: es la misma
  // señal que usa el botón de Firefox para cambiar a «parar».
  const comandoParar = document.getElementById("Browser:Stop");
  const actualizarRecargar = () => {
    const parando = !comandoParar.hasAttribute("disabled");
    recargar.toggleAttribute("parar", parando);
    const etiqueta = parando ? t("Detener (Esc)", "Stop (Esc)") : t("Recargar (F5)", "Reload (F5)");
    recargar.setAttribute("tooltiptext", etiqueta);
    recargar.setAttribute("aria-label", etiqueta);
  };
  actualizarRecargar();
  new MutationObserver(actualizarRecargar).observe(comandoParar, { attributeFilter: ["disabled"] });

  // ── Vista de pestañas (Tab overview) ──────────────────────────────────────
  // Una capa sobre la web con una tarjeta por pestaña: miniatura, título y
  // descargar y cerrar. Clic o Intro va a esa pestaña; Esc o clic fuera, cierra.
  const ANCHO_MINIATURA = 260;
  const reducidoVista = window.matchMedia("(prefers-reduced-motion: reduce)");
  let vista = null;
  let origenFoco = null;
  let generacionVista = 0;

  const cerrarVista = ({ restaurarFoco = true } = {}) => {
    if (!vista) return;
    const v = vista;
    vista = null;
    generacionVista++;
    v.toggleAttribute("abierta", false);
    window.removeEventListener("keydown", teclaVista, true);
    gBrowser.tabContainer.removeEventListener("TabOpen", alCambiarPestanas);
    gBrowser.tabContainer.removeEventListener("TabClose", alCambiarPestanas);
    // El zoom dura más que el fundido; retirarla antes cortaba la salida.
    Promise.allSettled(v.getAnimations({ subtree: true }).map(a => a.finished)).then(() => {
      if (!vista) raiz.removeAttribute("bookos-vista");
      v.remove();
    });
    if (restaurarFoco) {
      const destino = origenFoco?.isConnected ? origenFoco : gBrowser.selectedBrowser;
      destino?.focus?.();
    }
    origenFoco = null;
  };
  function teclaVista(ev) {
    if (!vista) return;
    const buscador = vista.querySelector(".bookos-buscar-pestanas");
    if (ev.key === "Escape") {
      ev.preventDefault();
      ev.stopPropagation();
      if (buscador?.value) {
        buscador.value = "";
        vista._filtrar?.();
        buscador.focus();
      } else {
        cerrarVista({ restaurarFoco: true });
      }
      return;
    }
    if (ev.key === "Tab") {
      const enfocables = [...vista.querySelectorAll("input, button:not(:disabled)")].filter(
        n => !n.closest("[hidden], [cerrando]")
      );
      if (!enfocables.length) return;
      ev.preventDefault();
      ev.stopPropagation();
      const idx = enfocables.indexOf(document.activeElement);
      const siguiente =
        idx === -1
          ? ev.shiftKey
            ? enfocables.at(-1)
            : enfocables[0]
          : enfocables[(idx + (ev.shiftKey ? -1 : 1) + enfocables.length) % enfocables.length];
      siguiente?.focus();
      return;
    }
    const tarjetasVisibles = [...vista.querySelectorAll(".bookos-tarjeta:not([hidden], [cerrando])")];
    if (document.activeElement === buscador) {
      if (ev.key === "Enter") {
        ev.preventDefault();
        ev.stopPropagation();
        tarjetasVisibles[0]?.querySelector(".bookos-seleccionar")?.click();
      } else if (ev.key === "ArrowDown" && tarjetasVisibles.length) {
        ev.preventDefault();
        ev.stopPropagation();
        tarjetasVisibles[0].querySelector(".bookos-seleccionar")?.focus();
      }
      return;
    }
    if (ev.key === "Delete" || ev.key === "Backspace") {
      const tarjeta = document.activeElement?.closest?.(".bookos-tarjeta");
      if (tarjeta?._cerrar) {
        ev.preventDefault();
        ev.stopPropagation();
        tarjeta._cerrar();
      }
      return;
    }
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(ev.key)) return;
    ev.preventDefault();
    ev.stopPropagation();
    if (!tarjetasVisibles.length) return;
    const primeraY = Math.round(tarjetasVisibles[0].getBoundingClientRect().top);
    let cols = 0;
    for (const c of tarjetasVisibles) {
      if (Math.round(c.getBoundingClientRect().top) === primeraY) cols++;
      else break;
    }
    cols = Math.max(1, cols);
    const actual = document.activeElement?.closest?.(".bookos-tarjeta");
    const idx = Math.max(0, tarjetasVisibles.indexOf(actual));
    let destino = idx;
    if (ev.key === "Home") destino = 0;
    else if (ev.key === "End") destino = tarjetasVisibles.length - 1;
    else if (ev.key === "ArrowLeft") destino = Math.max(0, idx - 1);
    else if (ev.key === "ArrowRight") destino = Math.min(tarjetasVisibles.length - 1, idx + 1);
    else if (ev.key === "ArrowDown") destino = Math.min(tarjetasVisibles.length - 1, idx + cols);
    else if (ev.key === "ArrowUp") {
      if (idx < cols) {
        buscador?.focus();
        return;
      }
      destino = idx - cols;
    }
    tarjetasVisibles[destino]?.querySelector(".bookos-seleccionar")?.focus();
  }

  // La miniatura sale de la propia página (drawSnapshot, lo mismo que usan
  // las capturas de Firefox). Una pestaña descargada no tiene página que
  // pintar: conserva su favicon, atenuado por el estado descargado.
  async function miniatura(tab, lienzo) {
    const wg = tab.linkedBrowser.browsingContext?.currentWindowGlobal;
    if (!wg || !tab.linkedPanel) return false;
    const { width, height } = tab.linkedBrowser.getBoundingClientRect();
    const ancho = width || gBrowser.selectedBrowser.clientWidth;
    const alto = height || gBrowser.selectedBrowser.clientHeight;
    const escala = ANCHO_MINIATURA / ancho;
    try {
      const bmp = await wg.drawSnapshot(new DOMRect(0, 0, ancho, alto), escala, "white");
      lienzo.width = bmp.width;
      lienzo.height = bmp.height;
      lienzo.getContext("2d").drawImage(bmp, 0, 0);
      bmp.close();
      return true;
    } catch (e) {
      // Páginas que no se dejan pintar (about: de otro proceso privilegiado):
      // se quedan con el favicon, igual que las descargadas.
      console.warn("[bookos] sin miniatura para", tab.linkedBrowser.currentURI.spec, e);
      return false;
    }
  }

  function pintarVista({ enfocarActiva = true } = {}) {
    const rejilla = vista.querySelector(".bookos-rejilla");
    const buscador = vista.querySelector(".bookos-buscar-pestanas");
    const vacio = vista.querySelector(".bookos-vista-vacio");
    rejilla.replaceChildren();
    const tarjetas = new Map();
    const miniaturas = [];
    const filtrar = () => {
      const q = buscador.value.trim().toLowerCase();
      let visibles = 0;
      for (const [, c] of tarjetas) {
        if (c.hasAttribute("cerrando")) continue;
        const coincide = !q || c._titulo.includes(q) || c._url.includes(q);
        c.hidden = !coincide;
        if (coincide) visibles++;
      }
      vacio.hidden = visibles > 0;
    };
    vista._tarjetas = tarjetas;
    vista._filtrar = filtrar;
    buscador.oninput = filtrar;

    for (const tab of gBrowser.visibleTabs) {
      const tarjeta = el("div", { class: "bookos-tarjeta" });
      tarjeta.toggleAttribute("seleccionada", tab.selected);
      tarjeta._titulo = (tab.label || "").toLowerCase();
      tarjeta._url = (tab.linkedBrowser?.currentURI?.spec || "").toLowerCase();
      const seleccionar = el("button", { class: "bookos-seleccionar", title: tab.label });
      const marco = el("div", { class: "bookos-miniatura" });
      const lienzo = el("canvas");
      const icono = el("img", { src: tab.getAttribute("image") || "chrome://global/skin/icons/defaultFavicon.svg" });
      marco.append(icono, lienzo);
      miniaturas.push({ tab, lienzo, marco });
      const pie = el("div", { class: "bookos-pie" }, tab.label);
      seleccionar.append(marco, pie);
      const descargar = el("button", { class: "bookos-descargar" });
      const actualizar = () => {
        const descargada = !tab.linkedPanel;
        tarjeta.toggleAttribute("descargada", descargada);
        descargar.title = descargada
          ? t("Pestaña descargada", "Unloaded tab")
          : t("Descargar pestaña para liberar memoria", "Unload tab to free memory");
        descargar.setAttribute("aria-label", descargar.title);
        seleccionar.setAttribute("aria-label", `${tab.label} · ${descargada
          ? t("Descargada", "Unloaded") : t("Abierta", "Open")}`);
        descargar.disabled = descargada || !tab.linkedBrowser.isRemoteBrowser;
      };
      actualizar();
      descargar.addEventListener("click", async () => {
        descargar.disabled = true;
        // La operación de Firefox guarda el estado y consulta beforeunload;
        // descartar el navegador directamente perdería esa protección.
        await gBrowser.explicitUnloadTabs([tab]);
        if (!vista || !tarjeta.isConnected) return;
        actualizar();
        if (!tab.linkedPanel) marco.removeAttribute("con-miniatura");
        for (const [t, c] of tarjetas) c.toggleAttribute("seleccionada", t.selected);
      });
      const cerrarTarjeta = () => {
        if (tarjeta.hasAttribute("cerrando")) return;
        const visiblesAntes = [...rejilla.querySelectorAll(".bookos-tarjeta:not([hidden], [cerrando])")];
        const indice = visiblesAntes.indexOf(tarjeta);
        const focoDentro = tarjeta.contains(document.activeElement);
        gBrowser.removeTab(tab, { animate: false });
        // Si la página pide confirmación para salir, la pestaña sigue ahí.
        if (!vista || !tab.closing) return;
        if (!gBrowser.visibleTabs.length) {
          cerrarVista({ restaurarFoco: false });
          return;
        }
        // Solo se quita su tarjeta: repintar la rejilla volvía a pedir la
        // miniatura de todas las pestañas (medido: 80-90 ms con 7, y crece
        // con cada una) y las tarjetas parpadeaban al favicon mientras.
        tarjeta.setAttribute("cerrando", "");
        tarjetas.delete(tab);
        for (const [t, c] of tarjetas) c.toggleAttribute("seleccionada", t.selected);
        if (focoDentro) {
          const siguiente = visiblesAntes[indice + 1] || visiblesAntes[indice - 1];
          (siguiente?.querySelector(".bookos-seleccionar") || buscador).focus();
        }
        const quitar = () => {
          if (tarjeta.isConnected) tarjeta.remove();
          filtrar();
        };
        if (reducidoVista.matches) quitar();
        else {
          tarjeta.addEventListener(
            "transitionend",
            ev => {
              if (ev.target === tarjeta && ev.propertyName === "opacity") quitar();
            },
            { once: true }
          );
          setTimeout(quitar, 180);
        }
      };
      tarjeta._cerrar = cerrarTarjeta;
      const cerrar = el("button", {
        class: "bookos-cerrar",
        title: t("Cerrar pestaña", "Close tab"),
        "aria-label": t("Cerrar pestaña", "Close tab"),
      });
      cerrar.addEventListener("click", ev => {
        ev.stopPropagation();
        cerrarTarjeta();
      });
      tarjeta.append(seleccionar, descargar, cerrar);
      seleccionar.addEventListener("click", () => {
        gBrowser.selectedTab = tab;
        cerrarVista({ restaurarFoco: false });
      });
      seleccionar.addEventListener("auxclick", ev => {
        if (ev.button !== 1) return;
        ev.preventDefault();
        ev.stopPropagation();
        cerrarTarjeta();
      });
      rejilla.append(tarjeta);
      tarjetas.set(tab, tarjeta);
    }
    filtrar();
    if (enfocarActiva) rejilla.querySelector("[seleccionada] .bookos-seleccionar")?.focus();
    return miniaturas;
  }

  async function cargarMiniaturas(v, gen, miniaturas) {
    for (const { tab, lienzo, marco } of miniaturas) {
      await new Promise(requestAnimationFrame);
      if (vista !== v || generacionVista !== gen) return;
      if (!marco.isConnected) continue;
      const ok = await miniatura(tab, lienzo);
      marco.toggleAttribute("con-miniatura", ok && !!tab.linkedPanel);
    }
  }

  function alCambiarPestanas(ev) {
    if (!vista) return;
    if (ev.type === "TabClose" && !vista._tarjetas?.has(ev.target)) return;
    const v = vista;
    const gen = ++generacionVista;
    const miniaturas = pintarVista({ enfocarActiva: false });
    cargarMiniaturas(v, gen, miniaturas);
  }

  window.bookosVistaPestanas = () => {
    if (vista) {
      cerrarVista({ restaurarFoco: true });
      return;
    }
    document.getElementById("bookos-vista-pestanas")?.remove();
    origenFoco = document.activeElement;
    vista = el("div", {
      id: "bookos-vista-pestanas",
      role: "dialog",
      "aria-modal": "true",
      "aria-label": t("Todas las pestañas", "All tabs"),
    });
    // Empieza justo bajo las pestañas, que siguen a la vista; la barra de
    // navegación se esconde mientras (bookos.css, [bookos-vista]).
    vista.style.top = `${pestanas.getBoundingClientRect().bottom}px`;
    raiz.setAttribute("bookos-vista", "");

    const iconoBuscar = document.createXULElement("image");
    iconoBuscar.className = "bookos-buscar-icono";
    const buscador = el("input", {
      type: "search",
      class: "bookos-buscar-pestanas",
      placeholder: t("Buscar pestañas…", "Search tabs…"),
      "aria-label": t("Buscar pestañas", "Search tabs"),
    });
    const iconoNueva = document.createXULElement("image");
    const botonNueva = el(
      "button",
      { class: "bookos-vista-nueva" },
      iconoNueva,
      t("Nueva pestaña", "New tab")
    );
    botonNueva.addEventListener("click", () => {
      BrowserCommands.openTab();
      cerrarVista({ restaurarFoco: false });
    });
    const barraVista = el(
      "div",
      { class: "bookos-vista-barra" },
      el("div", { class: "bookos-buscar-caja" }, iconoBuscar, buscador),
      botonNueva
    );
    const vacio = el("div", { class: "bookos-vista-vacio", hidden: "" }, t("Ninguna pestaña coincide", "No matching tabs"));
    const rejilla = el("div", { class: "bookos-rejilla" });
    vista.append(barraVista, vacio, rejilla);
    vista.addEventListener("click", ev => {
      if (ev.target === vista || ev.target === rejilla) cerrarVista({ restaurarFoco: true });
    });
    document.documentElement.append(vista);
    const miniaturas = pintarVista();
    const gen = ++generacionVista;
    window.addEventListener("keydown", teclaVista, true);
    gBrowser.tabContainer.addEventListener("TabOpen", alCambiarPestanas);
    gBrowser.tabContainer.addEventListener("TabClose", alCambiarPestanas);
    // Un fotograma después, para que el fundido de entrada tenga de dónde
    // partir.
    const v = vista;
    requestAnimationFrame(async () => {
      if (vista !== v) return;
      v.toggleAttribute("abierta", true);
      // drawSnapshot fuerza el pintado de cada página. Pedir todas juntas
      // competía con el zoom; se empieza al terminar y se reparte la carga
      // entre fotogramas para que los botones sigan respondiendo.
      await Promise.allSettled(v.getAnimations({ subtree: true }).map(a => a.finished));
      if (vista !== v || generacionVista !== gen) return;
      cargarMiniaturas(v, gen, miniaturas);
    });
  };

  // ── Página de inicio ──────────────────────────────────────────────────────
  // La pestaña nueva es la propia ventana: la web vacía se esconde y la barra
  // de direcciones se centra (bookos.css, [bookos-nueva]). Aquí va lo de
  // alrededor: fondo, reloj con saludo, favoritos y el panel «Personalizar».
  // Está en la interfaz y no en una página propia para usar la barra de
  // direcciones de verdad y leer el historial sin pasar por otro proceso.
  // Con el DOM y no con innerHTML: en un documento privilegiado Firefox
  // depura el innerHTML y se quedaba sin los <button> y los <input>.
  const fila = (texto, control) => el("label", { class: "bookos-fila" }, el("span", {}, texto), control);
  const opcionFondo = (valor, texto) => fila(texto, el("input", { type: "radio", name: "fondo", value: valor }));
  const interruptor = (pref, texto) =>
    fila(texto, el("input", { type: "checkbox", role: "switch", class: "bookos-interruptor", "data-pref": pref }));
  const inicio = el(
    "div",
    { id: "bookos-inicio" },
    el("div", { class: "bookos-reloj" }, el("div", { class: "bookos-hora" }), el("div", { class: "bookos-saludo" })),
    el("div", { class: "bookos-favoritos" }),
    el("button", { class: "bookos-personalizar" }, t("Personalizar", "Customize")),
    el(
      "div",
      { id: "bookos-panel-inicio", class: "bookos-panel-inicio", hidden: "", role: "dialog", "aria-label": t("Personalizar inicio", "Customize start page") },
      el("div", { class: "bookos-seccion" }, t("Fondo", "Background")),
      el(
        "div",
        { class: "bookos-tarjeta-ajustes" },
        opcionFondo("color", t("Color de la paleta", "Palette color")),
        opcionFondo("escritorio", t("Fondo del escritorio", "Desktop wallpaper")),
        opcionFondo("imagen", t("Imagen propia…", "Custom image…"))
      ),
      el("div", { class: "bookos-seccion" }, t("Mostrar", "Show")),
      el(
        "div",
        { class: "bookos-tarjeta-ajustes" },
        interruptor("bookos.inicio.reloj", t("Reloj y saludo", "Clock and greeting")),
        interruptor("bookos.inicio.favoritos", t("Favoritos", "Favorites"))
      )
    )
  );
  document.getElementById("browser").after(inicio);
  const panelInicio = inicio.querySelector(".bookos-panel-inicio");

  // El fondo del escritorio sale de ~/.config/bookos/panel.conf con las
  // mismas reglas que el compositor (bookos-desktop, fondo.rs): fondo_claro
  // o fondo_oscuro según el tema, y si no, fondo para los dos.
  async function fondoEscritorio() {
    const conf = PathUtils.join(Services.dirsvc.get("Home", Ci.nsIFile).path, ".config", "bookos", "panel.conf");
    let texto;
    try {
      texto = await IOUtils.readUTF8(conf);
    } catch (e) {
      return null; // sin panel.conf no hay fondo de escritorio que usar
    }
    const valores = Object.fromEntries(
      texto.split("\n").map(l => l.split("=").map(x => x.trim())).filter(([k, v]) => k && v && !k.startsWith("#"))
    );
    const oscuro = window.matchMedia("(prefers-color-scheme: dark)").matches;
    return (oscuro ? valores.fondo_oscuro : valores.fondo_claro) || valores.fondo || null;
  }

  async function pintarFondoInicio() {
    const modo = Services.prefs.getStringPref("bookos.inicio.fondo");
    let ruta = null;
    if (modo === "escritorio") ruta = await fondoEscritorio();
    if (modo === "imagen") ruta = Services.prefs.getStringPref("bookos.inicio.imagen") || null;
    const existe = ruta && (await IOUtils.exists(ruta));
    inicio.style.backgroundImage = existe ? `url("${PathUtils.toFileURI(ruta)}")` : "";
    inicio.toggleAttribute("con-imagen", !!existe);
    for (const r of inicio.querySelectorAll("input[name=fondo]")) r.checked = r.value === modo;
  }

  function pintarReloj() {
    const ahora = new Date();
    inicio.querySelector(".bookos-hora").textContent = ahora.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
    const h = ahora.getHours();
    const saludo =
      h < 6 ? t("Buenas noches", "Good night")
      : h < 13 ? t("Buenos días", "Good morning")
      : h < 21 ? t("Buenas tardes", "Good afternoon")
      : t("Buenas noches", "Good evening");
    const fecha = ahora.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
    inicio.querySelector(".bookos-saludo").textContent = `${saludo} · ${fecha}`;
  }

  let urlsBlob = [];
  const revocarBlobs = () => {
    for (const u of urlsBlob) URL.revokeObjectURL(u);
    urlsBlob = [];
  };
  window.addEventListener("unload", revocarBlobs);

  function favoritoVacio(caja, NewTabUtils) {
    const anadir = el("button", { class: "bookos-anadir-favorito", type: "button" }, t("+ Añadir favorito", "+ Add favorite"));
    const direccion = el("input", {
      type: "url", required: "", placeholder: "https://ejemplo.com", pattern: "https?://.+",
      title: t("Usa una dirección https:// o http://", "Use an https:// or http:// address"),
    });
    const cancelar = el("button", { type: "button" }, t("Cancelar", "Cancel"));
    const formulario = el("form", { class: "bookos-form-favorito", hidden: "" },
      el("label", {}, t("Dirección del sitio", "Site address"), direccion),
      cancelar, el("button", { type: "submit" }, t("Añadir", "Add")));
    const cerrar = () => {
      formulario.hidden = true;
      anadir.hidden = false;
      anadir.focus();
    };
    anadir.addEventListener("click", () => {
      anadir.hidden = true;
      formulario.hidden = false;
      direccion.focus();
    });
    cancelar.addEventListener("click", cerrar);
    formulario.addEventListener("keydown", ev => {
      if (ev.key !== "Escape") return;
      ev.preventDefault();
      ev.stopPropagation();
      cerrar();
    });
    formulario.addEventListener("submit", async ev => {
      ev.preventDefault();
      const url = new URL(direccion.value);
      NewTabUtils.pinnedLinks.pin({ url: url.href, title: url.hostname }, 0);
      await pintarFavoritos();
      caja.querySelector(".bookos-favorito").focus();
    });
    caja.replaceChildren(anadir, formulario);
  }

  async function pintarFavoritos() {
    revocarBlobs();
    const { NewTabUtils } = ChromeUtils.importESModule("resource://gre/modules/NewTabUtils.sys.mjs");
    // topsiteFrecency: 1 en vez del umbral de Firefox, que dejaba la lista
    // vacía hasta haber visitado cada sitio muchas veces (medido: 0 sitios
    // tras visitar tres una vez cada uno).
    const fijados = NewTabUtils.pinnedLinks.links.filter(Boolean);
    const urlsFijadas = new Set(fijados.map(sitio => sitio.url));
    const frecuentes = await NewTabUtils.activityStreamLinks.getTopSites({ numItems: 8, topsiteFrecency: 1 });
    const sitios = [...fijados, ...frecuentes.filter(sitio => !urlsFijadas.has(sitio.url))].slice(0, 8);
    const caja = inicio.querySelector(".bookos-favoritos");
    inicio.toggleAttribute("sin-favoritos", !sitios.length);
    if (!sitios.length) {
      favoritoVacio(caja, NewTabUtils);
      return;
    }
    caja.replaceChildren(
      ...(await Promise.all(sitios.map(async sitio => {
        const enlace = document.createElementNS(HTML, "button");
        enlace.className = "bookos-favorito";
        enlace.title = sitio.url;
        const dominio = new URL(sitio.url).hostname.replace(/^www\./, "");
        const icono = document.createElementNS(HTML, "img");
        icono.alt = "";
        // El favicon guardado que ya trae getTopSites, en su tamaño grande y
        // como URL data: (en Firefox 156 es eso, no bytes). page-icon: queda
        // para los que no lo traen.
        const favicon = typeof sitio.favicon === "string" && sitio.favicon.startsWith("data:") ? sitio.favicon : null;
        // Un SVG que tira de un archivo externo (<image href="logo.png">, el
        // de bookos.es) sale vacío: un SVG usado como imagen no puede cargar
        // nada de fuera. Para esos se pide el icono en mapa de bits más
        // grande que haya guardado (a 192px Places devuelve el PNG de la web
        // en vez del SVG) y, si no hay, la inicial del sitio.
        const svgHueco =
          favicon?.startsWith("data:image/svg+xml;base64,") &&
          /<image[^>]+href="(?!data:)/.test(atob(favicon.slice(favicon.indexOf(",") + 1)));
        icono.src = favicon ?? `page-icon:${sitio.url}`;
        let sinIcono = svgHueco;
        if (svgHueco) {
          const grande = await PlacesUtils.favicons.getFaviconForPage(Services.io.newURI(sitio.url), 192);
          if (grande && grande.mimeType !== "image/svg+xml") {
            const urlBlob = URL.createObjectURL(new Blob([new Uint8Array(grande.rawData)], { type: grande.mimeType }));
            urlsBlob.push(urlBlob);
            icono.src = urlBlob;
            sinIcono = false;
          }
        }
        icono.addEventListener("error", () => (icono.src = "chrome://global/skin/icons/defaultFavicon.svg"), { once: true });
        const inicial = document.createElementNS(HTML, "span");
        inicial.className = "bookos-inicial";
        inicial.textContent = dominio[0].toUpperCase();
        // El dominio y no el título: los títulos suelen ser frases largas
        // («BookOS — Linux made consistent») que no caben bajo un icono.
        const nombre = document.createElementNS(HTML, "span");
        nombre.textContent = dominio;
        enlace.append(sinIcono ? inicial : icono, nombre);
        enlace.addEventListener("click", ev =>
          openTrustedLinkIn(sitio.url, ev.ctrlKey || ev.metaKey ? "tab" : ev.shiftKey ? "window" : "current")
        );
        enlace.addEventListener("auxclick", ev => {
          if (ev.button !== 1) return;
          ev.preventDefault();
          openTrustedLinkIn(sitio.url, "tab");
        });
        return enlace;
      })))
    );
  }

  function aplicarPrefsInicio() {
    inicio.toggleAttribute("sin-reloj", !Services.prefs.getBoolPref("bookos.inicio.reloj"));
    inicio.toggleAttribute("ocultar-favoritos", !Services.prefs.getBoolPref("bookos.inicio.favoritos"));
    for (const i of inicio.querySelectorAll(".bookos-interruptor")) {
      i.checked = Services.prefs.getBoolPref(i.dataset.pref);
      i.setAttribute("aria-checked", String(i.checked));
    }
  }

  // El reloj solo corre con la página de inicio a la vista, y despierta al
  // cambiar de minuto y no cada segundo: no muestra segundos.
  let temporizadorReloj = 0;
  const programarReloj = () => {
    clearTimeout(temporizadorReloj);
    if (!raiz.hasAttribute("bookos-nueva")) return;
    pintarReloj();
    temporizadorReloj = setTimeout(programarReloj, 60000 - (Date.now() % 60000) + 50);
  };
  new MutationObserver(() => {
    if (!raiz.hasAttribute("bookos-nueva")) {
      mostrarPanel(false);
      clearTimeout(temporizadorReloj);
      return;
    }
    // Empieza justo bajo las pestañas (la barra de navegación no está).
    inicio.style.top = `${pestanas.getBoundingClientRect().bottom}px`;
    programarReloj();
    pintarFavoritos();
  }).observe(raiz, { attributeFilter: ["bookos-nueva"] });

  const botonPersonalizar = inicio.querySelector(".bookos-personalizar");
  botonPersonalizar.setAttribute("aria-expanded", "false");
  botonPersonalizar.setAttribute("aria-controls", panelInicio.id);
  botonPersonalizar.setAttribute("aria-haspopup", "dialog");
  const reducidoInicio = window.matchMedia("(prefers-reduced-motion: reduce)");
  let panelTimeout = 0;
  const mostrarPanel = (abierto, { devolverFoco = false } = {}) => {
    clearTimeout(panelTimeout);
    botonPersonalizar.setAttribute("aria-expanded", String(abierto));
    raiz.toggleAttribute("bookos-personalizando", abierto);
    if (!abierto && devolverFoco && panelInicio.contains(document.activeElement)) botonPersonalizar.focus();
    panelInicio.inert = !abierto;
    if (abierto) {
      PanelUI.hide();
      if (panelInicio.hidden) {
        panelInicio.hidden = false;
        panelInicio.getBoundingClientRect();
      }
      panelInicio.setAttribute("data-abierto", "");
      if (botonPersonalizar.matches(":focus-visible")) panelInicio.querySelector("input").focus();
      return;
    }
    panelInicio.removeAttribute("data-abierto");
    if (reducidoInicio.matches || panelInicio.hidden) {
      panelInicio.hidden = true;
      return;
    }
    const ocultarPanel = () => {
      clearTimeout(panelTimeout);
      if (!panelInicio.hasAttribute("data-abierto")) panelInicio.hidden = true;
    };
    panelInicio.addEventListener(
      "transitionend",
      ev => {
        if (ev.target === panelInicio && ev.propertyName === "opacity") ocultarPanel();
      },
      { once: true }
    );
    panelTimeout = setTimeout(ocultarPanel, 180);
  };
  botonPersonalizar.addEventListener("click", () => mostrarPanel(!panelInicio.hasAttribute("data-abierto")));
  document.addEventListener("popupshowing", () => {
    if (panelInicio.hasAttribute("data-abierto")) mostrarPanel(false, { devolverFoco: true });
  });
  document.addEventListener("click", ev => {
    if (panelInicio.hasAttribute("data-abierto") && !ev.target.closest(".bookos-panel-inicio, .bookos-personalizar")) {
      mostrarPanel(false);
    }
  });
  window.addEventListener("keydown", ev => {
    if (ev.key === "Escape" && panelInicio.hasAttribute("data-abierto")) {
      ev.preventDefault();
      mostrarPanel(false, { devolverFoco: true });
    }
  });
  for (const i of inicio.querySelectorAll(".bookos-interruptor")) {
    i.addEventListener("change", () => Services.prefs.setBoolPref(i.dataset.pref, i.checked));
  }
  for (const r of inicio.querySelectorAll("input[name=fondo]")) {
    r.addEventListener("change", async () => {
      if (r.value === "imagen") {
        const fp = Cc["@mozilla.org/filepicker;1"].createInstance(Ci.nsIFilePicker);
        fp.init(window.browsingContext, t("Imagen de fondo", "Background image"), Ci.nsIFilePicker.modeOpen);
        fp.appendFilters(Ci.nsIFilePicker.filterImages);
        const resultado = await new Promise(resolve => fp.open(resolve));
        if (resultado !== Ci.nsIFilePicker.returnOK) {
          pintarFondoInicio(); // vuelve a marcar la opción que había
          return;
        }
        Services.prefs.setStringPref("bookos.inicio.imagen", fp.file.path);
      }
      Services.prefs.setStringPref("bookos.inicio.fondo", r.value);
    });
  }
  const alCambiarPref = (_s, _t, pref) => {
    if (pref === "bookos.inicio.fondo" || pref === "bookos.inicio.imagen") pintarFondoInicio();
    else aplicarPrefsInicio();
  };
  Services.prefs.addObserver("bookos.inicio.", alCambiarPref);
  window.addEventListener("unload", () => Services.prefs.removeObserver("bookos.inicio.", alCambiarPref));
  // El fondo del escritorio depende del tema claro u oscuro.
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", pintarFondoInicio);
  // La marca dura lo que el fundido: dejar las transiciones de color puestas
  // siempre retrasaría cada cambio de paleta y de hover. Va con
  // look-and-feel-changed y no con el change de matchMedia porque este
  // llega con los colores nuevos ya calculados y no habría nada que fundir;
  // el aviso del sistema llega antes del recálculo (medido: fondo aún viejo).
  let timerTema = 0;
  const marcarCambioTema = () => {
    document.documentElement.setAttribute("bookos-cambiando-tema", "");
    clearTimeout(timerTema);
    timerTema = setTimeout(() => document.documentElement.removeAttribute("bookos-cambiando-tema"), 400);
  };
  Services.obs.addObserver(marcarCambioTema, "look-and-feel-changed");
  window.addEventListener("unload", () => Services.obs.removeObserver(marcarCambioTema, "look-and-feel-changed"));
  aplicarPrefsInicio();
  pintarFondoInicio();

  const dominio = el("span", { id: "bookos-dominio", "aria-hidden": "true" });
  gURLBar.querySelector(".urlbar-input-box").append(dominio);
  const actualizarDominio = () => {
    const uri = gBrowser.currentURI;
    const web = uri.schemeIs("https") || uri.schemeIs("http");
    dominio.textContent = web ? uri.displayHostPort : "";
    gURLBar.toggleAttribute("bookos-dominio", web);
  };
  gBrowser.tabContainer.addEventListener("TabSelect", actualizarDominio);
  gBrowser.addProgressListener({
    onLocationChange: actualizarDominio,
    QueryInterface: ChromeUtils.generateQI(["nsIWebProgressListener", "nsISupportsWeakReference"]),
  });
  actualizarDominio();

  // ── Pestaña nueva: la barra de direcciones al centro ──────────────────────
  // Se reutiliza la barra de verdad (con su buscador, sugerencias y atajos)
  // en vez de una página propia con otro campo de búsqueda que tendría que
  // reimplementar todo eso desde un proceso de contenido sin privilegios.
  // Un enlace abierto en otra pestaña se queda en about:blank, que
  // isBlankPageURL cuenta como en blanco, hasta que responde el servidor: la
  // página de inicio asomaba mientras cargaba. Con la pestaña ocupada no es
  // una pestaña nueva, es una web que aún no ha llegado.
  const marcarNueva = () => {
    const url = gBrowser.currentURI.spec;
    raiz.toggleAttribute(
      "bookos-nueva",
      isBlankPageURL(url) && !(url === "about:blank" && gBrowser.selectedTab.hasAttribute("busy"))
    );
  };
  gBrowser.addProgressListener({
    onLocationChange(webProgress) {
      const eraNueva = raiz.hasAttribute("bookos-nueva");
      marcarNueva();
      // Al pulsar Enter Firefox enfoca la página, pero en la pestaña nueva
      // el contenido está oculto (visibility: hidden) y ese focus() no hace
      // nada: el cursor se quedaba en la barra con la web ya cargada. Se
      // repite ahora que la página está a la vista.
      if (eraNueva && !raiz.hasAttribute("bookos-nueva") && webProgress?.isTopLevel && gURLBar.focused) {
        gBrowser.selectedBrowser.focus();
      }
    },
    QueryInterface: ChromeUtils.generateQI(["nsIWebProgressListener", "nsISupportsWeakReference"]),
  });
  gBrowser.tabContainer.addEventListener("TabSelect", marcarNueva);
  // Firefox enfoca la barra antes de emitir TabSelect; centrarla aquí evita
  // que el cursor aparezca primero en la posición de navegación.
  gURLBar.addEventListener("beforefocus", marcarNueva);
  gURLBar.addEventListener("beforeselect", marcarNueva);
  // «busy» llega después del cambio de pestaña y no trae onLocationChange.
  gBrowser.tabContainer.addEventListener("TabAttrModified", ev => {
    if (ev.target.selected && ev.detail.changed.includes("busy")) marcarNueva();
  });
  marcarNueva();

  // ── Dónde empieza el contenido ────────────────────────────────────────────
  // La barra de navegación, la página de inicio y la vista de pestañas flotan
  // sobre el contenido, no sobre la ventana: a un lado puede estar la barra
  // lateral (Ctrl+B) o las pestañas verticales, con un ancho que el usuario
  // arrastra. Se mide la caja del contenido en vez de la barra lateral porque
  // así da igual a qué lado esté. Cambiar de lado no le cambia el tamaño (el
  // ResizeObserver no se entera), y Firefox lo anima con un desplazamiento
  // que falsea la medida: se mide otra vez cuando quita
  // sidebar-ongoing-animations de la caja.
  const cajaContenido = document.getElementById("tabbrowser-tabbox");
  const medirContenido = () => {
    if (cajaContenido.hasAttribute("sidebar-ongoing-animations")) return;
    const { left, right } = cajaContenido.getBoundingClientRect();
    raiz.style.setProperty("--bookos-contenido-izquierda", `${left}px`);
    raiz.style.setProperty("--bookos-contenido-derecha", `${window.innerWidth - right}px`);
  };
  new ResizeObserver(medirContenido).observe(cajaContenido);
  new MutationObserver(medirContenido).observe(cajaContenido, {
    attributeFilter: ["sidebar-positionend", "sidebar-ongoing-animations"],
  });

  // El separador sobre las herramientas de la barra lateral es un <splitter>
  // de XUL, con fondo ThreeDFace: un color del sistema que el tema GTK de
  // BookOS deja en negro (una raya de 2px sobre el gris del marco). Vive en
  // el shadow DOM de sidebar-main y no expone part, así que bookos.css no
  // llega a él.
  const hojaLateral = new CSSStyleSheet();
  hojaLateral.replaceSync(`
    #sidebar-tools-and-extensions-splitter { background-color: var(--div); }
    moz-button {
      --button-border-radius: 10px;
      --button-background-color-ghost-hover: var(--hov);
      --button-background-color-ghost-active: var(--act);
      --button-background-color-ghost-selected: color-mix(in srgb, var(--blue) 14%, transparent);
      --focus-outline-color: var(--blue);
      --toolbarbutton-icon-fill: var(--tx2);
    }
    moz-button[checked] { --toolbarbutton-icon-fill: var(--blue); }
  `);
  const lateral = document.querySelector("sidebar-main").shadowRoot;
  lateral.adoptedStyleSheets = [...lateral.adoptedStyleSheets, hojaLateral];

  // Ocultar en «Personalizar barra lateral» opciones sin función en BookOS
  // (pestañas sincronizadas sin cuenta y apertura desde el lanzador oculto).
  const barraLateralBrowser = document.getElementById("sidebar");
  barraLateralBrowser?.addEventListener(
    "load",
    () => {
      const doc = barraLateralBrowser.contentDocument;
      if (doc?.location?.href.startsWith("chrome://global/content/megalist/")) {
        retocarContrasenas(doc.defaultView);
        return;
      }
      if (!doc || doc.location?.href !== "chrome://browser/content/sidebar/sidebar-customize.html") return;
      const cust = doc.querySelector("sidebar-customize");
      if (!cust?.shadowRoot) return;
      const hoja = new doc.defaultView.CSSStyleSheet();
      hoja.replaceSync(`
        #viewTabsSidebar,
        moz-fieldset:has(#open-tools-from-sidebar) { display: none !important; }
        /* Enlace a Ajustes: subrayado y en acento era lo más llamativo del
         * panel, y es lo menos usado. */
        #manage-settings a { color: var(--text-color-deemphasized); text-decoration: none; }
        #manage-settings a:hover { color: var(--text-color); }
      `);
      cust.shadowRoot.adoptedStyleSheets = [...cust.shadowRoot.adoptedStyleSheets, hoja];
    },
    true
  );

  // Contraseñas: cada campo es un <login-line> con shadow DOM y su hoja por
  // <link>, fuera del alcance de las hojas de usuario. La lista es virtual y
  // crea filas nuevas al desplazarse, así que la hoja se engancha en el
  // propio elemento en vez de recorrer el árbol una vez.
  // Solo color y tipografía: la lista virtual calcula posiciones con alturas
  // fijas y no hay que moverlas.
  function retocarContrasenas(win) {
    win.customElements.whenDefined("login-line").then(LoginLine => {
      if (LoginLine.prototype.bookosRetocado) return;
      const hoja = new win.CSSStyleSheet();
      hoja.replaceSync(`
        /* Las etiquetas iban en mayúsculas a 0,525em (7px): HIG §9, 11/400 --tx2. */
        .input-label { text-transform: none; font-size: 11px; color: var(--text-color-deemphasized); }
        /* El sitio es el título de la tarjeta, no un enlace subrayado en acento. */
        :host([linetype="origin"]) .input-field {
          text-decoration: none;
          color: var(--text-color);
          font-weight: 500;
        }
      `);
      const adoptar = raiz => {
        if (!raiz.adoptedStyleSheets.includes(hoja)) raiz.adoptedStyleSheets = [...raiz.adoptedStyleSheets, hoja];
      };
      // firstUpdated y no connectedCallback: el navegador guarda las
      // retrollamadas de ciclo de vida al definir el elemento y un parche
      // posterior en el prototipo no se llegaba a llamar nunca (0 de 6
      // filas). Lit, en cambio, busca firstUpdated en el prototipo cada vez.
      const primera = LoginLine.prototype.firstUpdated;
      LoginLine.prototype.firstUpdated = function (...args) {
        primera?.apply(this, args);
        adoptar(this.shadowRoot);
      };
      LoginLine.prototype.bookosRetocado = true;
      // Las filas ya pintadas antes de engancharse, anidadas en los shadow
      // DOM de megalist-alpha, password-card y concealed-login-line.
      const recorrer = raiz => {
        for (const el of raiz.querySelectorAll("*")) {
          if (!el.shadowRoot) continue;
          if (el.localName === "login-line") adoptar(el.shadowRoot);
          recorrer(el.shadowRoot);
        }
      };
      recorrer(win.document);
    });
  }

  // Al volver de pestañas verticales a horizontales, Firefox deja
  // sidebar.visibility en «hide-on-close» (browser-sidebar.js normaliza así
  // cualquier valor vertical) y la tira de iconos de la barra lateral se queda
  // fija a la izquierda. En Firefox se esconde con #sidebar-button, que aquí
  // no está (su sitio es el del menú principal), así que se fuerza
  // «hide-launcher»: la barra lateral sigue abriéndose con Ctrl+B. También al
  // arrancar, para los perfiles que ya pasaron por vertical.
  const sinLanzador = () => {
    if (!Services.prefs.getBoolPref("sidebar.verticalTabs") &&
        Services.prefs.getStringPref("sidebar.visibility") === "hide-on-close") {
      Services.prefs.setStringPref("sidebar.visibility", "hide-launcher");
    }
  };
  Services.prefs.addObserver("sidebar.visibility", sinLanzador);
  window.addEventListener("unload", () => Services.prefs.removeObserver("sidebar.visibility", sinLanzador));
  sinLanzador();

  // ── Barra que se esconde al bajar y barra de progreso ────────────────────
  // Al bajar se va y la web empieza bajo las pestañas; al subir, en
  // cualquier punto, vuelve a su franja. Nunca tapa la página.
  // BookosScrollChild avisa del estado y lo deja en el <browser>; cada
  // pestaña conserva el suyo.
  const cajaHerramientas = document.getElementById("navigator-toolbox");
  const navBar = document.getElementById("nav-bar");
  const bordeBarra = el("div", { id: "bookos-borde-barra", "aria-hidden": "true" });
  const progresoEl = el("div", { id: "bookos-progreso", "aria-hidden": "true" });
  cajaHerramientas.append(bordeBarra, progresoEl);

  let ocultarZoom = () => {};
  let sinTransicionRaf = 0;
  const popupsBarra = new Set();
  let barraAsomada = false;
  let timerAsomar = 0;
  let timerRetirar = 0;
  let barraPendiente = null;
  const actualizarBarraFija = () => {
    const enUso = popupsBarra.size > 0 || navBar.matches(":focus-within");
    raiz.toggleAttribute("bookos-barra-fija", enUso || barraAsomada);
    if (!enUso && barraPendiente) {
      const estado = barraPendiente;
      barraPendiente = null;
      window.bookosScrollBarra(estado);
    }
  };
  navBar.addEventListener("focusin", actualizarBarraFija);
  navBar.addEventListener("focusout", () => queueMicrotask(actualizarBarraFija));

  bordeBarra.addEventListener("mouseenter", () => {
    clearTimeout(timerRetirar);
    clearTimeout(timerAsomar);
    timerAsomar = setTimeout(() => {
      barraAsomada = true;
      actualizarBarraFija();
    }, 140);
  });
  bordeBarra.addEventListener("mouseleave", () => clearTimeout(timerAsomar));
  navBar.addEventListener("mouseenter", () => clearTimeout(timerRetirar));
  navBar.addEventListener("mouseleave", () => {
    clearTimeout(timerAsomar);
    if (!barraAsomada) return;
    clearTimeout(timerRetirar);
    timerRetirar = setTimeout(() => {
      barraAsomada = false;
      actualizarBarraFija();
    }, 250);
  });
  document.addEventListener("popupshown", ev => {
    const ancla = ev.target.anchorNode || ev.target.triggerNode;
    if (!ancla?.closest?.("#nav-bar")) return;
    popupsBarra.add(ev.target);
    actualizarBarraFija();
  });
  document.addEventListener("popuphidden", ev => {
    if (!popupsBarra.delete(ev.target)) return;
    actualizarBarraFija();
  });

  let barraP = 0;
  let barraV = 0;
  let barraDestino = 0;
  let barraFaseDestino = "visible";
  let barraRespuesta = 0.09;
  let barraRaf = 0;
  let barraUltimoTick = 0;
  const reducidoBarra = window.matchMedia("(prefers-reduced-motion: reduce)");

  const pintarBarraP = () => raiz.style.setProperty("--bookos-barra-p", barraP.toFixed(4));
  const asentarBarra = () => {
    barraP = barraDestino;
    barraV = 0;
    pintarBarraP();
    raiz.setAttribute("bookos-barra", barraFaseDestino);
    raiz.removeAttribute("bookos-barra-dinamica");
    if (barraFaseDestino === "visible") {
      clearTimeout(timerAsomar);
      clearTimeout(timerRetirar);
      barraAsomada = false;
      actualizarBarraFija();
      ocultarZoom();
    }
  };
  const tickBarra = ahora => {
    const dt = Math.min((ahora - barraUltimoTick) / 1000, 0.032);
    barraUltimoTick = ahora;
    const w = (2 * Math.PI) / barraRespuesta;
    const d = barraP - barraDestino;
    const a = barraV + w * d;
    const e = Math.exp(-w * dt);
    barraP = Math.max(0, Math.min(1, barraDestino + (d + a * dt) * e));
    barraV = (barraV - w * a * dt) * e;
    pintarBarraP();
    if (barraFaseDestino === "visible" && barraP <= 0.005 && raiz.getAttribute("bookos-barra") !== "visible") {
      raiz.setAttribute("bookos-barra", "visible");
    }
    if (Math.abs(barraP - barraDestino) < 0.002 && Math.abs(barraV) < 0.01) {
      barraRaf = 0;
      asentarBarra();
      return;
    }
    barraRaf = requestAnimationFrame(tickBarra);
  };

  window.bookosScrollBarra = ({ fase, progreso, inmediato = false }) => {
    if (inmediato) barraPendiente = null;
    // El actor sigue recibiendo scroll mientras se edita o se usa un menú.
    // Se conserva la geometría mostrada hasta terminar esa interacción.
    if (!inmediato && (navBar.matches(":focus-within") || popupsBarra.size)) {
      barraPendiente = { fase, progreso };
      gBrowser.selectedBrowser.bookosBarra = barraFaseDestino;
      gBrowser.selectedBrowser.bookosBarraProgreso = barraDestino;
      return;
    }
    if (reducidoBarra.matches && fase === "moviendo") return;
    barraFaseDestino = fase;
    barraDestino = progreso;
    if (inmediato || reducidoBarra.matches) {
      cancelAnimationFrame(barraRaf);
      barraRaf = 0;
      if (inmediato) {
        cancelAnimationFrame(sinTransicionRaf);
        raiz.setAttribute("bookos-sin-transicion-barra", "");
      }
      asentarBarra();
      if (inmediato) {
        sinTransicionRaf = requestAnimationFrame(() => raiz.removeAttribute("bookos-sin-transicion-barra"));
      }
      return;
    }
    // Periodo del muelle en segundos. Siguiendo al scroll, 0.18 suaviza los
    // saltos de cada muesca de rueda sin despegarse del gesto; al asentarse,
    // 0.34 deja ver cómo termina de irse o de volver.
    barraRespuesta = fase === "moviendo" ? 0.18 : 0.34;
    if (fase === "visible" && barraP > 0.02) {
      raiz.setAttribute("bookos-barra", "moviendo");
      raiz.setAttribute("bookos-barra-dinamica", "");
    } else if (fase === "oculta" && barraP < 0.98) {
      raiz.setAttribute("bookos-barra", "moviendo");
      raiz.setAttribute("bookos-barra-dinamica", "");
    } else if (fase === "moviendo") {
      raiz.setAttribute("bookos-barra", "moviendo");
      raiz.setAttribute("bookos-barra-dinamica", "");
    } else {
      raiz.setAttribute("bookos-barra", fase);
      raiz.setAttribute("bookos-barra-dinamica", "");
    }
    if (!barraRaf) {
      barraUltimoTick = performance.now();
      barraRaf = requestAnimationFrame(tickBarra);
    }
  };

  window.bookosAplicarBarra = (inmediato = false) => {
    const fase = gBrowser.selectedBrowser.bookosBarra ?? "visible";
    const progreso = gBrowser.selectedBrowser.bookosBarraProgreso ?? (fase === "oculta" ? 1 : 0);
    window.bookosScrollBarra({ fase, progreso, inmediato });
  };
  gBrowser.tabContainer.addEventListener("TabSelect", () => bookosAplicarBarra(true));
  bookosAplicarBarra(true);

  // Un bucle por fotograma y no saltos con transición CSS: con un salto cada
  // 200 ms y 220 ms de transición la barra avanzaba a escalones. «objetivo»
  // es el progreso real o un goteo que se frena al acercarse a GOTEO_MAX
  // (nunca se para del todo, como la carga que no sabe cuánto falta);
  // «mostrado» lo persigue con un amortiguado exponencial.
  const GOTEO_MAX = 0.9;
  let progresoReal = 0;
  let goteo = 0;
  let mostrado = 0;
  let progresoCargando = false;
  let progresoRaf = 0;
  let progresoTick = 0;
  let timerResetProgreso = 0;
  const pintarProgreso = () => progresoEl.style.setProperty("--bookos-progreso", mostrado.toFixed(4));
  const pasoProgreso = ahora => {
    const dt = Math.min((ahora - progresoTick) / 1000, 0.05);
    progresoTick = ahora;
    if (progresoCargando) goteo += (GOTEO_MAX - goteo) * (1 - Math.exp(-dt * 0.7));
    const objetivo = progresoCargando ? Math.max(progresoReal, goteo) : 1;
    // Al terminar corre más (12/s frente a 7/s): el final no debe hacerse esperar.
    mostrado += (objetivo - mostrado) * (1 - Math.exp(-dt * (progresoCargando ? 7 : 12)));
    pintarProgreso();
    if (!progresoCargando && mostrado > 0.995) {
      progresoRaf = 0;
      mostrado = 1;
      pintarProgreso();
      progresoEl.removeAttribute("data-activo");
      // Se vuelve a 0 cuando ya se ha desvanecido (opacity, 150ms en CSS).
      timerResetProgreso = setTimeout(() => {
        mostrado = 0;
        pintarProgreso();
      }, 200);
      return;
    }
    progresoRaf = requestAnimationFrame(pasoProgreso);
  };
  const arrancarBucleProgreso = () => {
    if (progresoRaf) return;
    progresoTick = performance.now();
    progresoRaf = requestAnimationFrame(pasoProgreso);
  };
  const empezarProgreso = desde => {
    clearTimeout(timerResetProgreso);
    progresoCargando = true;
    progresoReal = 0;
    goteo = mostrado = desde;
    pintarProgreso();
    progresoEl.setAttribute("data-activo", "");
    arrancarBucleProgreso();
  };
  const terminarProgreso = () => {
    if (!progresoEl.hasAttribute("data-activo")) return;
    progresoCargando = false;
    arrancarBucleProgreso();
  };
  const pararProgreso = () => {
    cancelAnimationFrame(progresoRaf);
    progresoRaf = 0;
    clearTimeout(timerResetProgreso);
    progresoCargando = false;
    mostrado = 0;
    pintarProgreso();
    progresoEl.removeAttribute("data-activo");
  };
  const sincronizarProgreso = () => {
    if (gBrowser.selectedBrowser.webProgress?.isLoadingDocument) empezarProgreso(0.35);
    else pararProgreso();
  };
  gBrowser.tabContainer.addEventListener("TabSelect", sincronizarProgreso);
  gBrowser.addProgressListener({
    onStateChange(webProgress, _req, flags) {
      if (!webProgress.isTopLevel) return;
      const { STATE_START, STATE_STOP, STATE_IS_NETWORK } = Ci.nsIWebProgressListener;
      if ((flags & STATE_START) && (flags & STATE_IS_NETWORK)) {
        empezarProgreso(0.08);
      } else if ((flags & STATE_STOP) && (flags & STATE_IS_NETWORK)) {
        terminarProgreso();
      }
    },
    onProgressChange(webProgress, _req, _curSelf, _maxSelf, curTotal, maxTotal) {
      // Con pestañas remotas BrowserParent lo entrega sin webProgress: es el
      // progreso total del navegador, que ya es el de nivel superior.
      if (webProgress?.isTopLevel === false || maxTotal <= 0) return;
      progresoReal = Math.max(progresoReal, Math.min(0.95, curTotal / maxTotal));
    },
    onLocationChange(webProgress, _req, location) {
      if (!webProgress.isTopLevel || !location) return;
      const browser = gBrowser.selectedBrowser;
      const ruta = location.spec.split("#")[0];
      if (browser._bookosRuta !== undefined && browser._bookosRuta !== ruta) {
        browser.bookosBarra = "visible";
        browser.bookosBarraProgreso = 0;
        window.bookosScrollBarra({ fase: "visible", progreso: 0, inmediato: false });
        try {
          browser.browsingContext?.currentWindowGlobal?.getActor("BookosScroll")?.sendAsyncMessage("reiniciar");
        } catch {}
      }
      browser._bookosRuta = ruta;
    },
    QueryInterface: ChromeUtils.generateQI(["nsIWebProgressListener", "nsISupportsWeakReference"]),
  });

  // Firefox 158 crea una vista dividida con Alt+clic en una pestaña. Alt sigue
  // pulsado al volver con Alt+Tab y la ventana se partía sin pedirlo. Con Alt
  // la pestaña solo se selecciona; dividir queda en el menú contextual.
  // Además, pulsar la pestaña ya activa revela la barra si estaba oculta.
  let pestanaYaActiva = null;
  gBrowser.tabContainer.addEventListener("mousedown", ev => {
    const pestana = ev.target.closest?.("tab.tabbrowser-tab");
    pestanaYaActiva =
      ev.button === 0 && !ev.altKey && pestana?.selected && !ev.target.closest(".tab-close-button")
        ? pestana
        : null;
  }, true);
  gBrowser.tabContainer.addEventListener("click", ev => {
    const pestana = ev.target.closest?.("tab.tabbrowser-tab");
    if (ev.button !== 0) return;
    if (ev.altKey) {
      if (!pestana || ev.target.closest(".tab-close-button")) return;
      ev.stopPropagation();
      gBrowser.selectedTab = pestana;
      return;
    }
    if (pestana && pestanaYaActiva === pestana && pestana.selected && ev.detail === 1 &&
        !ev.target.closest(".tab-close-button") && raiz.getAttribute("bookos-barra") === "oculta") {
      gBrowser.selectedBrowser.bookosBarra = "visible";
      gBrowser.selectedBrowser.bookosBarraProgreso = 0;
      window.bookosScrollBarra({ fase: "visible", progreso: 0, inmediato: false });
    }
    pestanaYaActiva = null;
  }, true);

  // ── Aviso de zoom con la barra oculta ────────────────────────────────────
  // Con la barra oculta, Ctrl+/Ctrl- no dejaban ver el porcentaje ni cómo
  // restablecerlo. Hacer asomar la barra entera era un parpadeo de toda la
  // fila; basta una cápsula arriba de la página con el valor y los controles.
  // Se queda mientras el puntero o el foco están encima.
  {
    const valor = el("span", { class: "bookos-zoom-valor" });
    const boton = (accion, etiqueta, contenido) => {
      const b = el("button", { class: "bookos-zoom-boton", "data-accion": accion, "aria-label": etiqueta }, contenido);
      b.addEventListener("click", () => {
        if (accion === "reducir") FullZoom.reduce();
        else if (accion === "ampliar") FullZoom.enlarge();
        else FullZoom.reset();
      });
      return b;
    };
    const icono = () => document.createXULElement("image");
    const restablecer = boton("restablecer", t("Restablecer zoom", "Reset zoom"), t("Restablecer", "Reset"));
    const aviso = el("div", { id: "bookos-zoom", hidden: "", role: "status" },
      boton("reducir", t("Reducir", "Zoom out"), icono()), valor,
      boton("ampliar", t("Ampliar", "Zoom in"), icono()), restablecer);
    document.getElementById("browser").append(aviso);
    let espera = 0;
    ocultarZoom = () => {
      clearTimeout(espera);
      aviso.removeAttribute("data-visible");
    };
    const retirar = () => {
      if (aviso.matches(":hover, :focus-within")) {
        espera = setTimeout(retirar, 800);
        return;
      }
      aviso.removeAttribute("data-visible");
    };
    aviso.addEventListener("transitionend", ev => {
      if (ev.propertyName === "opacity" && !aviso.hasAttribute("data-visible")) aviso.hidden = true;
    });
    window.addEventListener("FullZoomChange", () => {
      if (raiz.getAttribute("bookos-barra") !== "oculta" || raiz.hasAttribute("bookos-barra-fija")) return;
      const caja = gBrowser.selectedBrowser.getBoundingClientRect();
      aviso.style.left = `${caja.left + caja.width / 2}px`;
      aviso.style.top = `${caja.top + 12}px`;
      const zoom = Math.round(ZoomManager.zoom * 100);
      valor.textContent = `${zoom} %`;
      restablecer.disabled = zoom === 100;
      if (aviso.hidden) {
        aviso.hidden = false;
        // Un fotograma oculto antes de entrar: si no, la transición no parte
        // del estado de fuera y aparece de golpe.
        aviso.getBoundingClientRect();
      }
      aviso.setAttribute("data-visible", "");
      clearTimeout(espera);
      espera = setTimeout(retirar, 2500);
    });
    gBrowser.tabContainer.addEventListener("TabSelect", ocultarZoom);
  }

  // ── Arrastrar desde el borde superior para recargar ──────────────────────
  {
    const SVG = "http://www.w3.org/2000/svg";
    const svgEl = (etiqueta, atributos = {}, ...hijos) => {
      const nodo = document.createElementNS(SVG, etiqueta);
      for (const [k, v] of Object.entries(atributos)) nodo.setAttribute(k, v);
      nodo.append(...hijos);
      return nodo;
    };
    const texto = el("span", { class: "bookos-recarga-texto" });
    const anuncio = el("span", { class: "bookos-sr-only", role: "status", "aria-live": "polite" });
    const aro = svgEl(
      "svg",
      { class: "bookos-recarga-aro", viewBox: "0 0 28 28", "aria-hidden": "true" },
      svgEl("circle", { class: "bookos-recarga-pista", cx: "14", cy: "14", r: "12.5", pathLength: "100" }),
      svgEl("circle", { class: "bookos-recarga-anillo", cx: "14", cy: "14", r: "12.5", pathLength: "100" })
    );
    const icono = document.createXULElement("image");
    icono.classList.add("bookos-recarga-icono");
    const indicador = el("div", { class: "bookos-recarga-indicador" },
      el("span", { class: "bookos-recarga-simbolo", "aria-hidden": "true" }, aro, icono), texto);
    const capa = el("div", { id: "bookos-recarga", hidden: "" }, indicador, anuncio);
    document.getElementById("browser").append(capa);
    const reducido = window.matchMedia("(prefers-reduced-motion: reduce)");
    let actor = null;
    let cajaCache = null;
    let ultimoTexto = "";
    let estado = "reposo";
    let posicion = -56;
    let velocidad = 0;
    let destino = -56;
    let agarre = -56;
    let comprobacion = 0;
    let bloqueadoHasta = 0;
    // Forma: 0 es la bolita (solo el icono), 1 la cápsula con el texto.
    let forma = 0;
    let vForma = 0;
    let formaDestino = 0;
    let animandoPos = false;
    let animandoForma = false;
    let fotograma = 0;
    let ultimoTick = 0;

    const pintar = () => {
      capa.style.setProperty("--recarga-y", `${reducido.matches ? 12 : posicion}px`);
      capa.style.setProperty("--recarga-alfa", Math.max(0, Math.min(1, (posicion + 56) / 56)));
    };
    const pintarForma = () => {
      capa.style.setProperty("--recarga-forma", forma);
      // Conserva el «volumen»: al ensancharse deprisa se aplana un poco y al
      // recogerse se estira, que es lo que hace que parezca líquido.
      const estiramiento = Math.max(-0.08, Math.min(0.08, vForma * 0.03));
      capa.style.setProperty("--recarga-sx", 1 + estiramiento * 0.4);
      capa.style.setProperty("--recarga-sy", 1 - estiramiento);
    };
    const asentarReposo = () => {
      capa.hidden = true;
      capa.removeAttribute("data-girando");
      anuncio.textContent = "";
      estado = "reposo";
      animandoForma = false;
      forma = formaDestino = vForma = 0;
      pintarForma();
    };
    const tick = ahora => {
      const dt = Math.min((ahora - ultimoTick) / 1000, 0.032);
      ultimoTick = ahora;
      if (animandoPos) {
        // Muelle crítico de respuesta 0,26 s: conserva posición y velocidad al interrumpir.
        const w = 2 * Math.PI / 0.26;
        const d = posicion - destino;
        const a = velocidad + w * d;
        const e = Math.exp(-w * dt);
        posicion = destino + (d + a * dt) * e;
        velocidad = (velocidad - w * a * dt) * e;
        if (Math.abs(posicion - destino) < 0.1 && Math.abs(velocidad) < 0.5) {
          posicion = destino;
          velocidad = 0;
          animandoPos = false;
        }
        pintar();
      }
      if (animandoForma) {
        // Muelle amortiguado (ζ 0,72, periodo 0,32 s) en pasos ≤ 4 ms.
        const w = 2 * Math.PI / 0.32;
        for (let resto = dt; resto > 0; resto -= 0.004) {
          const h = Math.min(resto, 0.004);
          vForma += (-w * w * (forma - formaDestino) - 2 * 0.72 * w * vForma) * h;
          forma += vForma * h;
        }
        if (Math.abs(forma - formaDestino) < 0.002 && Math.abs(vForma) < 0.01) {
          forma = formaDestino;
          vForma = 0;
          animandoForma = false;
        }
        pintarForma();
      }
      if (!animandoPos && estado === "volviendo") {
        fotograma = 0;
        asentarReposo();
        return;
      }
      fotograma = animandoPos || animandoForma ? requestAnimationFrame(tick) : 0;
    };
    const arrancarBucle = () => {
      if (!fotograma) {
        ultimoTick = performance.now();
        fotograma = requestAnimationFrame(tick);
      }
    };
    const moldear = f => {
      formaDestino = f;
      if (reducido.matches) {
        animandoForma = false;
        forma = f;
        vForma = 0;
        pintarForma();
      } else {
        animandoForma = true;
        arrancarBucle();
      }
    };
    const llevar = y => {
      destino = y;
      if (reducido.matches) {
        cancelAnimationFrame(fotograma);
        fotograma = 0;
        animandoPos = false;
        posicion = destino;
        velocidad = 0;
        pintar();
        if (estado === "volviendo") asentarReposo();
      } else {
        animandoPos = true;
        arrancarBucle();
      }
    };
    const ocultar = () => {
      clearTimeout(comprobacion);
      actor = null;
      cajaCache = null;
      if (estado === "reposo") return;
      const veniaCargando = estado === "cargando";
      estado = "volviendo";
      capa.dataset.estado = estado;
      capa.toggleAttribute("data-girando", veniaCargando);
      capa.setAttribute("aria-hidden", "true");
      moldear(0);
      llevar(-56);
    };
    const cancelar = () => {
      if (actor?.manager && !actor.manager.isClosed) actor.sendAsyncMessage("cancelar");
      ocultar();
    };
    reducido.addEventListener("change", () => {
      if (reducido.matches) {
        cancelAnimationFrame(fotograma);
        fotograma = 0;
        animandoPos = animandoForma = false;
        posicion = destino;
        forma = formaDestino;
        velocidad = vForma = 0;
      }
      pintar();
      pintarForma();
      if (estado === "volviendo" && reducido.matches) asentarReposo();
    });
    window.bookosRecarga = {
      actualizar(origen, { progreso, recorrido, alto }) {
        if (estado === "cargando" || performance.now() < bloqueadoHasta ||
            gBrowser.selectedBrowser.webProgress?.isLoadingDocument) return;
        const browser = gBrowser.selectedBrowser;
        if (actor !== origen || !cajaCache) {
          actor = origen;
          agarre = posicion;
          cajaCache = browser.getBoundingClientRect();
          capa.style.left = `${cajaCache.left}px`;
          capa.style.width = `${cajaCache.width}px`;
        }
        capa.style.top = `${cajaCache.bottom - alto * browser.fullZoom}px`;
        capa.hidden = false;
        capa.removeAttribute("aria-hidden");
        const siguiente = progreso >= 1 ? "preparado" : "arrastrando";
        // Solo la cápsula lleva texto: al deshacer, mientras se recoge, debe
        // seguir diciendo lo que habría pasado, no cambiar a otro mensaje.
        if (siguiente === "preparado") {
          const etiqueta = t("Suelta para recargar", "Release to reload");
          if (ultimoTexto !== etiqueta) {
            ultimoTexto = etiqueta;
            texto.textContent = etiqueta;
            const extra = Math.max(88, Math.ceil(texto.scrollWidth) + 16);
            capa.style.setProperty("--recarga-extra", `${extra}px`);
          }
          if (estado !== "preparado") anuncio.textContent = etiqueta;
        }
        estado = siguiente;
        capa.dataset.estado = estado;
        capa.style.setProperty("--recarga-progreso", progreso);
        capa.style.setProperty("--recarga-giro", `${progreso * 270}deg`);
        // La cápsula es la señal de «al soltar, recarga»: solo existe pasado
        // el umbral. Si se retrocede, vuelve a bolita y soltar no hace nada;
        // un estiramiento gradual dejaba la duda de si ya estaba armado.
        moldear(estado === "preparado" ? 1 : 0);
        // El muelle sigue al dedo en vez de saltar a cada mensaje: los
        // mensajes del hijo llegan a saltos (IPC) y el indicador tartamudeaba.
        llevar(Math.min(24, agarre + recorrido));
      },
      soltar(origen, confirmar) {
        if (actor !== origen || !["arrastrando", "preparado"].includes(estado)) return;
        if (!confirmar || estado !== "preparado") {
          ocultar();
          return;
        }
        estado = "cargando";
        // La recarga destruye el actor de la página: la protección contra
        // su cola de inercia debe sobrevivir también en la ventana.
        bloqueadoHasta = performance.now() + 800;
        capa.dataset.estado = estado;
        anuncio.textContent = t("Recargando…", "Reloading…");
        // Se recoge otra vez en bolita sin cambiar el texto visible para no parpadear.
        moldear(0);
        llevar(12);
        BrowserCommands.reload();
        // Si beforeunload cancela la navegación, no habrá un STATE_STOP de
        // una carga nueva que quite el indicador.
        comprobacion = setTimeout(() => {
          if (estado === "cargando" && !gBrowser.selectedBrowser.webProgress.isLoadingDocument) ocultar();
        }, 1000);
      },
      cancelar(origen) {
        if (actor === origen && estado !== "cargando") ocultar();
      },
    };
    gBrowser.addProgressListener({
      onStateChange(webProgress, _peticion, flags) {
        if (webProgress.isTopLevel && flags & Ci.nsIWebProgressListener.STATE_STOP &&
            flags & Ci.nsIWebProgressListener.STATE_IS_NETWORK && estado === "cargando") ocultar();
      },
      onLocationChange() {
        if (estado !== "cargando") ocultar();
      },
      QueryInterface: ChromeUtils.generateQI(["nsIWebProgressListener", "nsISupportsWeakReference"]),
    });
    gBrowser.tabContainer.addEventListener("TabSelect", cancelar);
    window.addEventListener("blur", cancelar);
    window.addEventListener("resize", () => {
      cajaCache = null;
      cancelar();
    });
    window.addEventListener("keydown", ev => { if (ev.key === "Escape") cancelar(); });
  }

  // ── Paleta dinámica de BookOS Settings ────────────────────────────────────
  // Misma idea que bookos-palette.js en las apps Tauri: la hoja de Settings
  // se añade después de bookos.css, con los mismos selectores, y gana por
  // orden. Se recarga al recuperar el foco porque es cuando puede haber
  // cambiado el fondo de pantalla.
  const paleta = PathUtils.join(Services.dirsvc.get("Home", Ci.nsIFile).path, ".config", "bookos", "palette.css");
  let hojaPaleta = null;
  const aplicarPaleta = async () => {
    let nueva = null;
    if (Services.prefs.getBoolPref("bookos.dynamicPalette") && (await IOUtils.exists(paleta))) {
      // La marca de tiempo esquiva la caché de hojas: con la misma URI
      // Firefox devolvería la paleta anterior aunque el fichero cambiara.
      const { lastModified } = await IOUtils.stat(paleta);
      nueva = `${PathUtils.toFileURI(paleta)}?${lastModified}`;
    }
    if (nueva !== hojaPaleta) {
      if (hojaPaleta) windowUtils.removeSheetUsingURIString(hojaPaleta, windowUtils.AUTHOR_SHEET);
      if (nueva) windowUtils.loadSheetUsingURIString(nueva, windowUtils.AUTHOR_SHEET);
      hojaPaleta = nueva;
    }
    pintarBarrasDeScroll();
  };

  // Hojas globales con la paleta ya resuelta: las páginas (otros procesos) y
  // Ajustes de Firefox no ven las variables de esta ventana. Como son
  // globales, la última registrada de cada una se guarda en una pref para
  // poder retirarla al cambiar la paleta.
  const sss = Cc["@mozilla.org/content/style-sheet-service;1"].getService(Ci.nsIStyleSheetService);
  function registrarHoja(pref, tipo, css) {
    const nueva = Services.io.newURI(`data:text/css;charset=utf-8,${encodeURIComponent(css)}`);
    if (sss.sheetRegistered(nueva, tipo)) return;
    const anterior = Services.prefs.getStringPref(pref, "");
    if (anterior) {
      const uri = Services.io.newURI(anterior);
      if (sss.sheetRegistered(uri, tipo)) sss.unregisterSheet(uri, tipo);
    }
    sss.loadAndRegisterSheet(nueva, tipo);
    Services.prefs.setStringPref(pref, nueva.spec);
  }

  // Los tokens de la paleta tal como quedan en un esquema, claro u oscuro. Las
  // páginas tienen su propio esquema (Ajustes › Apariencia del sitio web), que
  // no tiene por qué ser el de la ventana: con solo los colores de la ventana,
  // elegir «Claro» dejaba Ajustes en oscuro. Se cambia un instante el esquema
  // de la ventana, se lee y se devuelve, todo en la misma tarea: no se llega
  // a pintar y no salta ningún aviso de cambio de tema (medido: 0 eventos
  // change en matchMedia).
  const tokensEn = esquema => {
    const bc = window.browsingContext;
    const antes = bc.prefersColorSchemeOverride;
    bc.prefersColorSchemeOverride = esquema;
    const estilo = getComputedStyle(raiz);
    const valores = new Map(
      [
        "bg",
        "card",
        "sbg",
        "tx",
        "tx2",
        "div",
        "brd",
        "hov",
        "act",
        "blue",
        "toff",
        "accent-container",
        "on-accent",
        "on-accent-container",
      ].map(n => [
        n,
        estilo.getPropertyValue(`--${n}`).trim(),
      ])
    );
    bc.prefersColorSchemeOverride = antes;
    return nombre => valores.get(nombre);
  };
  // La regla en claro y, dentro de una consulta de esquema, en oscuro.
  const porEsquema = css => `${css(tokensEn("light"))}
    @media (prefers-color-scheme: dark) { ${css(tokensEn("dark"))} }`;

  function pintarBarrasDeScroll() {
    registrarHoja(
      "bookos.hojaSuperficies",
      sss.USER_SHEET,
      `@import url("resource://bookos/superficies.css");
      @-moz-document url("about:downloads"),
                     url("chrome://browser/content/downloads/contentAreaDownloadsView.xhtml"),
                     url("chrome://browser/content/places/places.xhtml"),
                     url("chrome://global/content/commonDialog.xhtml") {
        ${porEsquema(t => `:root {
          ${["bg", "card", "sbg", "tx", "tx2", "div", "hov", "act", "blue", "accent-container", "on-accent-container"]
            .map(nombre => `--${nombre}: ${t(nombre)};`).join("\n")}
        }`)}
      }`
    );

    // Barras de desplazamiento de todas las webs, en hoja de agente: una web
    // que ponga su propio scrollbar-color sigue mandando.
    registrarHoja(
      "bookos.hojaScroll",
      sss.AGENT_SHEET,
      porEsquema(t => `:root { scrollbar-color: color-mix(in srgb, ${t("blue")} 55%, transparent) transparent; }
        /* La selección por defecto es Highlight del tema GTK: el acento sólido
         * (verde saturado en BookOS-Dark-Green) con texto blanco, que en
         * acentos claros dejaba la selección casi ilegible. Translúcido, el
         * texto conserva su color. Las webs con ::selection propio mandan. */
        ::selection {
          background-color: color-mix(in srgb, ${t("blue")} 35%, transparent);
          color: inherit;
        }`)
    );

    // Ajustes y Extensiones de Firefox con el aspecto de BookOS. Hoja de
    // usuario con !important: las de la página son de autor y, sin él,
    // ganarían. Se ocultan el aviso de «gestionado por tu organización» (son
    // nuestras propias políticas, no una empresa), la promo de navegador
    // predeterminado (defaultBrowser, defaultBrowserHome y defaultBrowserSync:
    // con el rediseño de Ajustes de Firefox 156 abre el panel Inicio y dejaba
    // «Abrir ventanas y pestañas anteriores» debajo de un anuncio), la casilla
    // de comprobar el predeterminado (siempre gris: DontCheckDefaultBrowser),
    // la cuenta de Firefox (desactivada por política: «accountDisabled»), la
    // copia de seguridad, los controles de IA, Firefox Labs, «Más de Mozilla»
    // y el enlace de soporte de Mozilla.
    registrarHoja(
      "bookos.hojaAjustes",
      sss.USER_SHEET,
      `@-moz-document url-prefix("about:preferences"), url-prefix("about:settings"), url-prefix("about:addons") {
        ${porEsquema(t => `:root {
          --background-color-canvas: ${t("bg")} !important;
          --background-color-box: ${t("card")} !important;
          --card-background-color: ${t("card")} !important;
          --card-border-color: transparent !important;
          --card-border-radius: 22px !important;
          --text-color: ${t("tx")} !important;
          --text-color-deemphasized: ${t("tx2")} !important;
          --border-color: ${t("brd")} !important;
          --color-accent-primary: ${t("blue")} !important;
          --color-accent-primary-hover: color-mix(in srgb, ${t("blue")}, ${t("tx")} 12%) !important;
          --color-accent-primary-active: color-mix(in srgb, ${t("blue")}, ${t("tx")} 22%) !important;
          --button-background-color-primary: ${t("blue")} !important;
          --button-background-color-primary-hover: color-mix(in srgb, ${t("blue")}, ${t("tx")} 12%) !important;
          --button-background-color-primary-active: color-mix(in srgb, ${t("blue")}, ${t("tx")} 22%) !important;
          --button-text-color-primary: ${t("on-accent") || "#fff"} !important;
          --button-background-color: ${t("hov")} !important;
          --button-background-color-hover: ${t("act")} !important;
          --button-border-radius: 12px !important;
          --border-radius-medium: 12px !important;
          --focus-outline-color: ${t("blue")} !important;
          --link-color: ${t("blue")} !important;
          background-color: ${t("bg")} !important;
          color: ${t("tx")} !important;
        }`)}
        #policies-container-content, setting-group[groupid="defaultBrowser"],
        setting-group:is([groupid="backup"], [groupid="defaultBrowserHome"], [groupid="defaultBrowserSync"], [groupid="accountDisabled"]),
        #setting-control-alwaysCheckDefault,
        #weavePrefsDeck, [data-srd-groupid="sync"],
        #category-ai-features, #category-experimental, #category-more-from-mozilla,
        #helpButton, #support-firefox {
          display: none !important;
        }
      }`
    );

    // Paneles laterales (Marcadores, Historial, Contraseñas, Personalizar barra
    // lateral, Pestañas abiertas): heredan tokens del sistema de diseño de
    // Firefox y el árbol XUL de Marcadores toma la paleta dinámica y radios HIG.
    registrarHoja(
      "bookos.hojaBarraLateral",
      sss.USER_SHEET,
      `@-moz-document url-prefix("chrome://browser/content/sidebar/"),
                      url-prefix("chrome://browser/content/places/bookmarksSidebar.xhtml"),
                      url-prefix("chrome://browser/content/places/historySidebar.xhtml"),
                      url-prefix("chrome://global/content/megalist/") {
        ${porEsquema(t => `:root {
          --background-color-canvas: ${t("bg")} !important;
          --sidebar-background-color: ${t("bg")} !important;
          --background-color-box: ${t("card")} !important;
          --card-background-color: ${t("card")} !important;
          --sidebar-box-background: ${t("card")} !important;
          --border-color: ${t("brd")} !important;
          --border-color-deemphasized: ${t("div")} !important;
          --panel-separator-color: ${t("div")} !important;
          --card-border-color: ${t("brd")} !important;
          --sidebar-box-border-color: ${t("brd")} !important;
          --sidebar-box-border: 1px solid ${t("brd")} !important;
          --border-radius-medium: 12px !important;
          --border-radius-large: 18px !important;
          --card-border-radius: 18px !important;
          --button-border-radius: 12px !important;
          --input-border-radius: 14px !important;
          --input-search-border-radius: 14px !important;
          --input-background-color: ${t("sbg")} !important;
          --input-text-color: ${t("tx")} !important;
          --input-border: 1px solid transparent !important;
          --input-min-height: 38px !important;
          --text-color: ${t("tx")} !important;
          --sidebar-text-color: ${t("tx")} !important;
          --text-color-deemphasized: ${t("tx2")} !important;
          --color-accent-primary: ${t("blue")} !important;
          --color-accent-primary-hover: color-mix(in srgb, ${t("blue")}, ${t("tx")} 12%) !important;
          --color-accent-primary-active: color-mix(in srgb, ${t("blue")}, ${t("tx")} 22%) !important;
          --color-accent-primary-selected: ${t("blue")} !important;
          --border-color-selected: ${t("blue")} !important;
          --focus-outline-color: ${t("blue")} !important;
          --link-color: ${t("blue")} !important;
          --link-color-hover: color-mix(in srgb, ${t("blue")}, ${t("tx")} 12%) !important;
          --link-color-active: color-mix(in srgb, ${t("blue")}, ${t("tx")} 22%) !important;
          --button-background-color: ${t("hov")} !important;
          --button-background-color-hover: ${t("act")} !important;
          --button-background-color-active: color-mix(in srgb, ${t("act")}, ${t("tx")} 8%) !important;
          --button-background-color-primary: ${t("blue")} !important;
          --button-text-color-primary: ${t("on-accent") || "#fff"} !important;
          background-color: ${t("bg")} !important;
          color: ${t("tx")} !important;
          accent-color: ${t("blue")} !important;
          /* Neutra y fina: en un panel estrecho la barra en acento al 55%
           * pesaba más que el título de cada fila. */
          scrollbar-color: color-mix(in srgb, ${t("tx")} 25%, transparent) transparent !important;
          scrollbar-width: thin !important;
        }
        #bookmarksPanel, #history-panel, .sidebar-placesTree {
          background-color: ${t("bg")} !important;
          color: ${t("tx")} !important;
        }
        #bookmarksPanel .sidebar-placesTreechildren::-moz-tree-row(selected),
        #history-panel .sidebar-placesTreechildren::-moz-tree-row(selected) {
          background-color: color-mix(in srgb, ${t("blue")} 14%, transparent) !important;
        }
        #bookmarksPanel .sidebar-placesTreechildren::-moz-tree-row(hover),
        #history-panel .sidebar-placesTreechildren::-moz-tree-row(hover) {
          background-color: ${t("hov")} !important;
        }`)}
        #sidebar-search-container { padding: 12px !important; }
        /* El árbol XUL de Marcadores llegaba al borde del panel mientras el
         * buscador tiene 12px a cada lado; filas de 36px como las de Historial. */
        #bookmarks-view { margin-inline: 12px !important; }
        #bookmarks-view treechildren::-moz-tree-row { min-height: 36px !important; border-radius: 10px; }
        moz-card, moz-fieldset { box-shadow: none !important; }
      }
      /* Historial ya va dentro de la tarjeta del panel: el grupo de cada día
       * era otra tarjeta con borde dentro de esa. Las variables cruzan el
       * shadow DOM de sidebar-history, las reglas no. */
      @-moz-document url("chrome://browser/content/sidebar/sidebar-history.html") {
        :root {
          --sidebar-box-border: none !important;
          --sidebar-box-background: transparent !important;
          --card-background-color: transparent !important;
        }
      }`
    );
  }
  window.addEventListener("activate", aplicarPaleta);
  Services.prefs.addObserver("bookos.dynamicPalette", aplicarPaleta);
  window.addEventListener("unload", () => Services.prefs.removeObserver("bookos.dynamicPalette", aplicarPaleta));
  aplicarPaleta();
})();
