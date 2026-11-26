import { test } from "node:test";
import assert from "node:assert/strict";

globalThis.JSWindowActorChild = class {
  mensajes = [];
  sendAsyncMessage(nombre, datos) {
    this.mensajes.push({ nombre, datos });
  }
};
const { BookosScrollChild } = await import("../bookos/BookosScrollChild.sys.mjs");
globalThis.JSWindowActorParent = class {};
const { BookosScrollParent } = await import("../bookos/BookosScrollParent.sys.mjs");

function preparar({
  protocol = "https:",
  hostname = "example.com",
  scrollY = 0,
  scrollMaxY = 2000,
  innerHeight = 800,
} = {}) {
  let ahora = 1000;
  let id = 0;
  const tareas = new Map();
  const programar = (fn, demora) => {
    tareas.set(++id, { fn, cuando: ahora + demora });
    return id;
  };
  const listeners = new Map();
  const scrollByCalls = [];
  const doc = {};
  const win = {
    location: { protocol, hostname },
    document: doc,
    scrollY,
    scrollMaxY,
    innerHeight,
    performance: { now: () => ahora },
    addEventListener(tipo, fn) {
      listeners.set(tipo, fn);
    },
    setTimeout: programar,
    clearTimeout: clave => tareas.delete(clave),
    requestAnimationFrame: fn => programar(fn, 16),
    cancelAnimationFrame: clave => tareas.delete(clave),
    scrollBy(opts) {
      scrollByCalls.push(opts);
      win.scrollY = Math.max(0, Math.min(win.scrollMaxY, win.scrollY + opts.top));
    },
  };
  const actor = new BookosScrollChild();
  actor.contentWindow = win;
  actor.handleEvent({ type: "pageshow" });

  const avanzar = ms => {
    const hasta = ahora + ms;
    while (true) {
      const siguiente = [...tareas].filter(([, t]) => t.cuando <= hasta).sort((a, b) => a[1].cuando - b[1].cuando)[0];
      if (!siguiente) break;
      const [clave, tarea] = siguiente;
      tareas.delete(clave);
      ahora = tarea.cuando;
      tarea.fn(ahora);
    }
    ahora = hasta;
  };
  const scrollDoc = nuevaY => {
    win.scrollY = nuevaY;
    actor.handleEvent({ type: "scroll", target: doc });
  };
  const ultimo = () => actor.mensajes.at(-1)?.datos;
  return { actor, win, doc, avanzar, scrollDoc, scrollByCalls, listeners, ultimo };
}

test("repliega y despliega la barra de forma gradual al hacer scroll", () => {
  const p = preparar();
  assert.deepEqual(p.ultimo(), { fase: "visible", progreso: 0, inmediato: true });

  // Por debajo de MINIMO_PARA_OCULTAR (80) sigue en visible.
  p.scrollDoc(50);
  assert.equal(p.actor.mensajes.length, 1);

  // Pasado 80, cada incremento mueve el progreso entre 0 y 1.
  p.scrollDoc(100);
  const primero = p.ultimo();
  assert.equal(primero.fase, "moviendo");
  assert.ok(primero.progreso > 0 && primero.progreso < 1);

  // Completando el recorrido (120 px) alcanza oculta (1).
  p.scrollDoc(190);
  assert.deepEqual(p.ultimo(), { fase: "oculta", progreso: 1, inmediato: false });

  // Al subir por encima de la zona muerta vuelve gradualmente.
  p.avanzar(1600);
  p.scrollDoc(150); // -40 px -> -30 px útiles (< 120)
  const volviendo = p.ultimo();
  assert.equal(volviendo.fase, "moviendo");
  assert.ok(volviendo.progreso > 0 && volviendo.progreso < 1);

  p.scrollDoc(40); // -110 px: llega a 0
  assert.deepEqual(p.ultimo(), { fase: "visible", progreso: 0, inmediato: false });
});

test("ajuste magnético tras pausa: vuelve a visible si queda < 0.5 o completa a oculta si >= 0.5", () => {
  const p = preparar();
  p.scrollDoc(80);  // justo en MINIMO_PARA_OCULTAR, aún visible
  p.avanzar(20);
  p.scrollDoc(100); // delta = 20 -> progreso ~0.17 (< 0.5)
  p.avanzar(16);
  assert.equal(p.ultimo().fase, "moviendo");
  p.avanzar(150); // vence PAUSA_AJUSTE (140 ms) sin velocidad fuerte
  assert.deepEqual(p.ultimo(), { fase: "visible", progreso: 0, inmediato: false });

  p.avanzar(1600);
  p.scrollDoc(80);
  p.avanzar(20);
  p.scrollDoc(150); // delta = 70 -> progreso ~0.58 (>= 0.5)
  p.avanzar(150);
  assert.deepEqual(p.ultimo(), { fase: "oculta", progreso: 1, inmediato: false });
});

test("zona muerta de 10 px ignora micro-rebotes al subir y despliega al llegar arriba", () => {
  const p = preparar();
  p.scrollDoc(200);
  assert.equal(p.ultimo().fase, "oculta");

  p.avanzar(1600);
  p.scrollDoc(192); // -8 px (< 10 px zona muerta)
  assert.equal(p.ultimo().fase, "oculta");

  p.scrollDoc(162); // -38 px total (-28 px útiles)
  assert.equal(p.ultimo().fase, "moviendo");
  assert.ok(p.ultimo().progreso > 0 && p.ultimo().progreso < 1);

  p.scrollDoc(5); // <= ARRIBA
  assert.deepEqual(p.ultimo(), { fase: "visible", progreso: 0, inmediato: false });
});

test("no toca el scroll de la página al ceder o recuperar la franja", () => {
  // La página se dibuja desplazada (bookos.css) en vez de compensarse con
  // scrollBy, que era lo que la hacía saltar.
  const p = preparar({ innerHeight: 800 });
  p.scrollDoc(100);
  p.scrollDoc(220);
  assert.equal(p.ultimo().fase, "oculta");
  p.avanzar(1600);
  p.scrollDoc(5);
  assert.equal(p.ultimo().fase, "visible");
  assert.equal(p.scrollByCalls.length, 0);
  assert.equal(p.listeners.has("resize"), false);
});

test("el cortacircuitos bloquea la barra en visible ante oscilaciones rápidas", () => {
  const p = preparar();
  p.scrollDoc(260); // franja: true -> false (1)
  p.avanzar(100);
  p.scrollDoc(20);  // franja: false -> true (2)
  p.avanzar(100);
  p.scrollDoc(270); // franja: true -> false (3)
  p.avanzar(100);
  p.scrollDoc(30);  // franja: false -> true (4 -> bloqueado)

  const total = p.actor.mensajes.length;
  assert.deepEqual(p.ultimo(), { fase: "visible", progreso: 0, inmediato: false });

  p.avanzar(200);
  p.scrollDoc(300);
  assert.equal(p.actor.mensajes.length, total);
});

test("reiniciar SPA desbloquea el estado y descarta contenedores desconectados", () => {
  const p = preparar();
  const contenedor = {
    isConnected: true,
    clientHeight: 700,
    scrollHeight: 2000,
    scrollTop: 0,
    scrollBy(opts) {
      this.scrollTop += opts.top;
    },
  };
  p.actor.handleEvent({ type: "scroll", target: contenedor });
  contenedor.scrollTop = 200;
  p.actor.handleEvent({ type: "scroll", target: contenedor });
  assert.equal(p.ultimo().fase, "oculta");

  contenedor.isConnected = false;
  p.actor.receiveMessage({ name: "reiniciar" });
  p.scrollDoc(180);
  assert.equal(p.ultimo().fase, "oculta");
});

test("mantiene la barra visible en páginas about: y gemini.google.com", () => {
  for (const opts of [
    { protocol: "about:", hostname: "" },
    { protocol: "https:", hostname: "gemini.google.com" },
  ]) {
    const p = preparar(opts);
    assert.deepEqual(p.actor.mensajes, [{ nombre: "estado", datos: { fase: "visible", progreso: 0, inmediato: true } }]);
    assert.equal(p.listeners.has("scroll"), false);
  }
});

test("BookosScrollParent reenvía progreso y fase a la ventana activa", () => {
  const recibidos = [];
  const win = { bookosScrollBarra: estado => recibidos.push(estado) };
  const browser = { ownerDocument: { defaultView: win } };
  win.gBrowser = { selectedBrowser: browser };
  const padre = new BookosScrollParent();
  padre.browsingContext = { top: { embedderElement: browser } };
  padre.receiveMessage({ data: { fase: "moviendo", progreso: 0.42, inmediato: false } });
  assert.equal(browser.bookosBarra, "moviendo");
  assert.equal(browser.bookosBarraProgreso, 0.42);
  assert.deepEqual(recibidos, [{ fase: "moviendo", progreso: 0.42, inmediato: false }]);
});
