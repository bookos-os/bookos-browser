// Lado de la interfaz: recibe el estado de BookosScrollChild y lo guarda en
// el <browser>, para que al cambiar de pestaña se recupere el de esa página.
export class BookosScrollParent extends JSWindowActorParent {
  receiveMessage({ data }) {
    const browser = this.browsingContext.top.embedderElement;
    if (!browser) return;
    const estado =
      typeof data === "string"
        ? { fase: data, progreso: data === "oculta" ? 1 : 0, inmediato: false }
        : data;
    browser.bookosBarra = estado.fase;
    browser.bookosBarraProgreso = estado.progreso;
    const win = browser.ownerDocument.defaultView;
    if (browser === win.gBrowser?.selectedBrowser) {
      if (win.bookosScrollBarra) win.bookosScrollBarra(estado);
      else win.bookosAplicarBarra?.(estado.inmediato);
    }
  }
}
