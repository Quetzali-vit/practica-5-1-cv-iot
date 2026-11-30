import { ControladorComandos, ESTADOS } from "../js/command-controller.js";
import { CONFIG } from "../js/config.js";
import { igual, prueba, verdadero } from "./runner.js";

const G = "Controlador";
// Deja correr las promesas pendientes (microtareas), sin depender de temporizadores
const esperar = async () => {
  for (let i = 0; i < 12; i += 1) await Promise.resolve();
};

// Lecturas de una mano, con la forma que devuelve el motor de gestos
const gesto = (g, comando = null, extra = {}) => ({ gesto: g, comando, ambiguo: false, mantener: false, score: 1, detalle: "", ...extra });
const L = {
  vacia: { Izquierda: null, Derecha: null, duplicada: false },
  neutra: { Izquierda: gesto("PUNO"), Derecha: gesto("MANO_ABIERTA"), duplicada: false },
  ambosPunos: { Izquierda: gesto("PUNO"), Derecha: gesto("PUNO"), duplicada: false },
  avanzar: { Izquierda: gesto("AVANZAR", "AVANZAR"), Derecha: null, duplicada: false },
  girar: { Izquierda: gesto("GIRAR_IZQUIERDA", "GIRAR_IZQUIERDA"), Derecha: null, duplicada: false },
  conflicto: { Izquierda: gesto("AVANZAR", "AVANZAR"), Derecha: gesto("INDICE_ARRIBA", "SUBIR_BRAZO"), duplicada: false },
  ambigua: { Izquierda: gesto("AMBIGUO", null, { ambiguo: true }), Derecha: null, duplicada: false },
  zonaMuerta: { Izquierda: gesto("ZONA_MUERTA", null, { mantener: true }), Derecha: null, duplicada: false },
  sonido: { Izquierda: null, Derecha: gesto("V", "SONIDO"), duplicada: false },
};

/** Adaptador falso: registra envíos; cada envío se resuelve al llamar a resolver(i) o automáticamente. */
function adaptadorFalso({ automatico = true, falla = null } = {}) {
  const enviados = [];
  const pendientes = [];
  return {
    enviados,
    pendientes,
    disponible: () => true,
    enviar(comando, { signal } = {}) {
      enviados.push(comando);
      if (falla && falla(comando)) return Promise.reject(Object.assign(new Error("HTTP 500"), { status: 500 }));
      if (automatico) return Promise.resolve({ status: 201, comando });
      return new Promise((resolver, rechazar) => {
        pendientes.push({ comando, resolver: () => resolver({ status: 201, comando }) });
        signal?.addEventListener("abort", () => rechazar(new Error("abortado")));
      });
    },
  };
}

function crear(opciones = {}) {
  let ahora = 0;
  const eventos = [];
  const adaptador = adaptadorFalso(opciones);
  const c = new ControladorComandos({ adaptador, alEvento: (e) => eventos.push(e), ahora: () => ahora });
  const reloj = { get t() { return ahora; }, set t(v) { ahora = v; } };
  /** Alimenta la misma lectura cada 30 ms desde t hasta t + duracion. */
  const alimentar = async (lectura, duracion) => {
    const fin = ahora + duracion;
    while (ahora <= fin) {
      c.actualizar(lectura, ahora);
      await esperar();
      ahora += 30;
    }
  };
  return { c, adaptador, eventos, reloj, alimentar };
}

async function armadoYNeutro(opciones) {
  const x = crear(opciones);
  x.c.iniciar();
  x.c.armar();
  await x.alimentar(L.neutra, 300); // postura neutra: libera el rearme
  return x;
}

prueba(G, "Inicia DESARMADO; iniciar() → LOCAL (simulación)", () => {
  const { c } = crear();
  igual(c.estado, ESTADOS.DESARMADO);
  c.iniciar();
  igual(c.estado, ESTADOS.LOCAL);
});

prueba(G, "LOCAL simula: no llama a la red", async () => {
  const { c, adaptador, eventos, alimentar } = crear();
  c.iniciar();
  await alimentar(L.neutra, 300);
  await alimentar(L.avanzar, 300);
  igual(adaptador.enviados, []);
  verdadero(eventos.some((e) => e.tipo === "solicitud" && e.simulada && e.comando === "AVANZAR"), "debía simular AVANZAR");
});

prueba(G, `Un gesto cuenta hasta estar estable ${CONFIG.ESTABLE_MS} ms`, async () => {
  const { adaptador, alimentar } = await armadoYNeutro();
  await alimentar(L.avanzar, CONFIG.ESTABLE_MS - 40);
  igual(adaptador.enviados, [], "antes de 250 ms:");
  await alimentar(L.avanzar, 90);
  igual(adaptador.enviados, ["AVANZAR"]);
});

prueba(G, "Sin ráfagas: un gesto sostenido 2 s se envía UNA vez", async () => {
  const { adaptador, alimentar } = await armadoYNeutro();
  await alimentar(L.avanzar, 2000);
  igual(adaptador.enviados, ["AVANZAR"]);
});

prueba(G, "Al armar exige postura neutra antes de mover (no arranca solo)", async () => {
  const { c, adaptador, alimentar } = crear();
  c.iniciar();
  c.armar();
  await alimentar(L.avanzar, 600);
  igual(adaptador.enviados, []);
});

prueba(G, `Pérdida de manos ${CONFIG.PERDIDA_MS} ms con movimiento → DETENER una vez`, async () => {
  const { adaptador, alimentar } = await armadoYNeutro();
  await alimentar(L.avanzar, 300);
  await alimentar(L.vacia, 150);
  igual(adaptador.enviados, ["AVANZAR"], "a los 150 ms aún no:");
  await alimentar(L.vacia, 400);
  igual(adaptador.enviados, ["AVANZAR", "DETENER"]);
});

prueba(G, "Gesto ambiguo 200 ms con movimiento → DETENER", async () => {
  const { adaptador, alimentar } = await armadoYNeutro();
  await alimentar(L.avanzar, 300);
  await alimentar(L.ambigua, 300);
  igual(adaptador.enviados, ["AVANZAR", "DETENER"]);
});

prueba(G, "Ambos puños → DETENER inmediato (mismo fotograma)", async () => {
  const { c, adaptador, alimentar, reloj } = await armadoYNeutro();
  await alimentar(L.avanzar, 300);
  c.actualizar(L.ambosPunos, reloj.t);
  await esperar();
  igual(adaptador.enviados, ["AVANZAR", "DETENER"]);
});

prueba(G, "Conflicto izquierda + derecha → DETENER", async () => {
  const { adaptador, alimentar } = await armadoYNeutro();
  await alimentar(L.avanzar, 300);
  await alimentar(L.conflicto, 300);
  igual(adaptador.enviados, ["AVANZAR", "DETENER"]);
});

prueba(G, "Cambio de dirección: DETENER y luego el nuevo movimiento", async () => {
  const { adaptador, alimentar } = await armadoYNeutro();
  await alimentar(L.avanzar, 300);
  await alimentar(L.girar, 600);
  igual(adaptador.enviados, ["AVANZAR", "DETENER", "GIRAR_IZQUIERDA"]);
});

prueba(G, "Tras un STOP de seguridad no reanuda solo: pide postura neutra", async () => {
  const { adaptador, alimentar } = await armadoYNeutro();
  await alimentar(L.avanzar, 300);
  await alimentar(L.vacia, 300);   // pérdida → DETENER
  await alimentar(L.avanzar, 600); // la mano vuelve con el mismo gesto
  igual(adaptador.enviados, ["AVANZAR", "DETENER"]);
  await alimentar(L.neutra, 300);
  await alimentar(L.avanzar, 300);
  igual(adaptador.enviados, ["AVANZAR", "DETENER", "AVANZAR"]);
});

prueba(G, "Zona muerta mantiene: no cuenta como pérdida ni detiene", async () => {
  const { adaptador, alimentar } = await armadoYNeutro();
  await alimentar(L.avanzar, 300);
  await alimentar(L.zonaMuerta, 600);
  igual(adaptador.enviados, ["AVANZAR"]);
});

prueba(G, "Acción puntual (SONIDO) se envía una vez por aparición", async () => {
  const { adaptador, alimentar } = await armadoYNeutro();
  await alimentar(L.sonido, 1500);
  igual(adaptador.enviados, ["SONIDO"]);
});

prueba(G, "Respuesta tardía tras STOP se ignora", async () => {
  const { c, adaptador, eventos, alimentar, reloj } = await armadoYNeutro({ automatico: false });
  await alimentar(L.avanzar, 300);              // AVANZAR queda pendiente
  igual(adaptador.enviados, ["AVANZAR"]);
  c.actualizar(L.ambosPunos, reloj.t);          // DETENER aborta la espera
  await esperar();
  adaptador.pendientes.forEach((p) => p.resolver());
  await esperar();
  igual(adaptador.enviados, ["AVANZAR", "DETENER"]);
  verdadero(eventos.some((e) => e.tipo === "tardia" && e.comando === "AVANZAR"), "debía marcar AVANZAR como tardía");
  verdadero(c.activo !== "AVANZAR", "AVANZAR no debe quedar activo");
});

prueba(G, "Error HTTP → estado ERROR, intenta STOP y exige rearme", async () => {
  const { c, adaptador, alimentar } = await armadoYNeutro({ falla: (cmd) => cmd === "AVANZAR" });
  await alimentar(L.avanzar, 300);
  await esperar();
  igual(c.estado, ESTADOS.ERROR);
  igual(adaptador.enviados, ["AVANZAR", "DETENER"]);
  await alimentar(L.avanzar, 600); // en ERROR no se envía nada más
  igual(adaptador.enviados, ["AVANZAR", "DETENER"]);
});

prueba(G, "desarmar() con movimiento: pide STOP y vuelve a LOCAL", async () => {
  const { c, adaptador, alimentar } = await armadoYNeutro();
  await alimentar(L.avanzar, 300);
  await c.desarmar("página oculta");
  igual(c.estado, ESTADOS.LOCAL);
  igual(adaptador.enviados, ["AVANZAR", "DETENER"]);
});

prueba(G, "apagar() (cámara cerrada) → DESARMADO y STOP si había movimiento", async () => {
  const { c, adaptador, alimentar } = await armadoYNeutro();
  await alimentar(L.avanzar, 300);
  await c.apagar("cámara cerrada");
  igual(c.estado, ESTADOS.DESARMADO);
  igual(adaptador.enviados, ["AVANZAR", "DETENER"]);
});

prueba(G, "Botón DETENER repetido muy rápido no genera ráfaga", async () => {
  const { c, adaptador, reloj } = await armadoYNeutro();
  await c.detener("botón");
  reloj.t += 50;
  await c.detener("botón");
  igual(adaptador.enviados, ["DETENER"]);
});

prueba(G, "vigilar(): si la detección se congela con movimiento → DETENER", async () => {
  const { c, adaptador, alimentar, reloj } = await armadoYNeutro();
  await alimentar(L.avanzar, 300);
  reloj.t += CONFIG.PERDIDA_MS + 10;
  c.vigilar(reloj.t);
  await esperar();
  igual(adaptador.enviados, ["AVANZAR", "DETENER"]);
});

prueba(G, "resolver() es puro: ambos puños gana a todo", () => {
  igual(ControladorComandos.resolver(L.ambosPunos).tipo, "INMEDIATO");
  igual(ControladorComandos.resolver(L.vacia).tipo, "PERDIDA");
  igual(ControladorComandos.resolver({ ...L.avanzar, duplicada: true }).tipo, "PERDIDA");
});
