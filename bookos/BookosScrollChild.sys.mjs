// Lado de contenido de la barra que se esconde al bajar (bookos.uc.js).
//
// El scroll de la página ocurre en el proceso de contenido y la interfaz no
// lo ve, así que este actor sigue el desplazamiento y manda al padre un
// progreso continuo (0 = visible, 1 = oculta) agrupado a lo sumo a uno por
// fotograma, para que la barra se repliegue pixel a pixel como en iOS Safari.
//
// Tres fases:
// - «visible» (0): la barra ocupa su franja y la web empieza debajo.
// - «moviendo» (0..1): la franja ya se cedió y la barra se desliza sobre el borde.
// - «oculta» (1): replegada tras las pestañas.

// Alto de la franja (--alto-barra en bookos.css: control de 38 + 20).
const ALTO_BARRA = 58;
// Píxeles de desplazamiento para completar la entrada o salida de la barra.
// Con su propio alto (58) una sola muesca de rueda (3 líneas) la llevaba del
// 0 al 90 % en 120 ms y parecía desaparecer de golpe; con 120 hacen falta
// unas dos muescas o un gesto de touchpad algo más largo.
const RECORRIDO = 120;
// Zona muerta al empezar a subir desde oculta: absorbe el micro-rebote de
// inercia del touchpad sin asomar la barra.
const MUERTO_MOSTRAR = 10;
// Pausa sin scroll tras la cual una barra a medio camino se asienta a 0 o 1.
const PAUSA_AJUSTE = 140;
// Arriba del todo la barra se ve siempre.
const ARRIBA = 8;
// No se oculta hasta haber bajado algo más que la franja: más arriba la
// barra solo taparía la cabecera de la web.
const MINIMO_PARA_OCULTAR = 80;

export class BookosScrollChild extends JSWindowActorChild {
  #ultimaY = 0;
  #progreso = 0;
  #franja = true;
  #fase = "visible";
  #muertoSubida = 0;
  #velocidad = 0;
  #ultimoScroll = 0;
  #timerAjuste = 0;
  #raf = 0;
  #pendiente = null;
  #bloqueado = false;
  #ultimosCambios = [];
  // Lo que se desplaza: el documento (null) o el contenedor de una web tipo
  // aplicación.
  #objetivo = null;

  #posicion() {
    if (this.#objetivo && !this.#objetivo.isConnected) this.#objetivo = null;
    return this.#objetivo ? this.#objetivo.scrollTop : this.contentWindow.scrollY;
  }

  // Lo que aún se puede bajar desde la posición actual.
  #restante() {
    if (this.#objetivo && !this.#objetivo.isConnected) this.#objetivo = null;
    const o = this.#objetivo;
    if (o) return o.scrollHeight - o.clientHeight - o.scrollTop;
    const win = this.contentWindow;
    return win.scrollMaxY - win.scrollY;
  }

  #limpiarTemporizadores() {
    const win = this.contentWindow;
    win.clearTimeout(this.#timerAjuste);
    win.cancelAnimationFrame(this.#raf);
    this.#timerAjuste = 0;
    this.#raf = 0;
    this.#pendiente = null;
  }

  handleEvent(ev) {
    const win = this.contentWindow;
    if (ev.type === "pageshow") {
      this.#limpiarTemporizadores();
      this.#fase = null;
      this.#progreso = 0;
      this.#franja = true;
      this.#muertoSubida = 0;
      this.#velocidad = 0;
      this.#ultimoScroll = 0;
      this.#bloqueado = false;
      this.#ultimosCambios = [];
      this.#objetivo = null;
      if (win.location.protocol === "about:" || win.location.hostname === "gemini.google.com") {
        this.#emitir("visible", 0, true);
        return;
      }
      win.addEventListener("scroll", this, { passive: true, capture: true });
      this.#ultimaY = win.scrollY;
      if (win.scrollY > MINIMO_PARA_OCULTAR) {
        this.#progreso = 1;
        this.#franja = false;
        this.#emitir("oculta", 1, true);
      } else {
        this.#emitir("visible", 0, true);
      }
      return;
    }
    if (ev.type === "pagehide") {
      this.#limpiarTemporizadores();
      return;
    }
    // El scroll del documento o el de un contenedor que ocupa casi toda la
    // ventana: las webs tipo aplicación desplazan un <main> con overflow en
    // vez del documento.
    const t = ev.target;
    const esDocumento = t === win.document;
    if (!esDocumento && !(t.clientHeight > win.innerHeight * 0.6)) return;
    if (!esDocumento && t.scrollHeight <= t.clientHeight + 1) return;
    const objetivo = esDocumento ? null : t;
    if (objetivo !== this.#objetivo) {
      this.#objetivo = objetivo;
      this.#ultimaY = this.#posicion();
    }
    const y = this.#posicion();
    const delta = y - this.#ultimaY;
    this.#ultimaY = y;
    if (!delta) return;
    win.clearTimeout(this.#timerAjuste);
    this.#timerAjuste = 0;

    if (y <= ARRIBA) {
      this.#progreso = 0;
      this.#muertoSubida = 0;
      this.#velocidad = 0;
      this.#emitir("visible", 0, false);
      return;
    }
    if (this.#bloqueado) return;

    const ahora = win.performance.now();
    const dt = this.#ultimoScroll ? Math.max(0.008, Math.min(0.2, (ahora - this.#ultimoScroll) / 1000)) : 0.1;
    this.#ultimoScroll = ahora;

    if (delta > 0) {
      this.#muertoSubida = 0;
      if (this.#franja && !(y > MINIMO_PARA_OCULTAR && this.#restante() >= ALTO_BARRA)) return;
      const inicio = this.#progreso === 0;
      this.#progreso = Math.min(1, this.#progreso + delta / RECORRIDO);
      this.#velocidad = inicio ? 0 : Math.min(8, (delta / RECORRIDO) / dt);
      if (this.#progreso >= 1) {
        this.#progreso = 1;
        this.#emitir("oculta", 1, false);
      } else {
        this.#emitir("moviendo", this.#progreso, false);
        this.#timerAjuste = win.setTimeout(() => this.#ajustar(), PAUSA_AJUSTE);
      }
      return;
    }

    let paso = -delta;
    if (this.#progreso === 1) {
      this.#muertoSubida += -delta;
      if (this.#muertoSubida < MUERTO_MOSTRAR) return;
      paso = this.#muertoSubida - MUERTO_MOSTRAR;
    }
    this.#progreso = Math.max(0, this.#progreso - paso / RECORRIDO);
    if (y < RECORRIDO + ARRIBA) {
      this.#progreso = Math.min(this.#progreso, Math.max(0, (y - ARRIBA) / RECORRIDO));
    }
    this.#velocidad = Math.max(-8, -(paso / RECORRIDO) / dt);
    if (this.#progreso <= 0) {
      this.#progreso = 0;
      this.#emitir("visible", 0, false);
    } else {
      this.#emitir("moviendo", this.#progreso, false);
      this.#timerAjuste = win.setTimeout(() => this.#ajustar(), PAUSA_AJUSTE);
    }
  }

  #ajustar() {
    this.#timerAjuste = 0;
    if (this.#progreso <= 0 || this.#progreso >= 1) return;
    const proyeccion = this.#progreso + this.#velocidad * 0.15;
    this.#velocidad = 0;
    if (proyeccion >= 0.5 && this.#posicion() > MINIMO_PARA_OCULTAR && this.#restante() >= ALTO_BARRA) {
      this.#progreso = 1;
      this.#emitir("oculta", 1, false);
    } else {
      this.#progreso = 0;
      this.#emitir("visible", 0, false);
    }
  }

  receiveMessage({ name }) {
    if (name !== "reiniciar") return;
    const win = this.contentWindow;
    this.#limpiarTemporizadores();
    this.#objetivo = null;
    this.#progreso = 0;
    this.#franja = true;
    this.#fase = "visible";
    this.#muertoSubida = 0;
    this.#velocidad = 0;
    this.#ultimoScroll = 0;
    this.#bloqueado = false;
    this.#ultimosCambios = [];
    this.#ultimaY = win.scrollY;
  }

  #emitir(fase, progreso, inmediato) {
    const win = this.contentWindow;
    const ahora = win.performance.now();
    let nuevaFranja = fase === "visible";
    if (nuevaFranja !== this.#franja) {
      if (this.#fase !== null) {
        this.#ultimosCambios.push(ahora);
        this.#ultimosCambios = this.#ultimosCambios.filter(t => ahora - t <= 1500);
        if (this.#ultimosCambios.length >= 4) {
          this.#bloqueado = true;
          fase = "visible";
          progreso = 0;
          nuevaFranja = true;
          this.#progreso = 0;
        }
      }
      this.#franja = nuevaFranja;
    }
    const cambioFase = fase !== this.#fase;
    this.#fase = fase;
    const mensaje = { fase, progreso, inmediato };
    if (cambioFase || inmediato) {
      win.cancelAnimationFrame(this.#raf);
      this.#raf = 0;
      this.#pendiente = null;
      this.sendAsyncMessage("estado", mensaje);
      return;
    }
    this.#pendiente = mensaje;
    if (!this.#raf) {
      this.#raf = win.requestAnimationFrame(() => {
        this.#raf = 0;
        const datos = this.#pendiente;
        this.#pendiente = null;
        if (datos) this.sendAsyncMessage("estado", datos);
      });
    }
  }
}
