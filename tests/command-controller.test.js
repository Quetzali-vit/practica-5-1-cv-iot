import { ControladorComandos, ESTADOS } from "../js/command-controller.js";
import { CONFIG } from "../js/config.js";
import { Pruebas } from "./runner.js";

const G = "Controlador";

/** Lecturas de ambas manos con la forma que devuelve MotorGestos.interpretar. */
class Lecturas {
  static gesto(g, comando = null, extra = {}) {
    return { gesto: g, comando, ambiguo: false, mantener: false, score: 1, detalle: "", ...extra };
  }

  static vacia = { Izquierda: null, Derecha: null, duplicada: false };
  static neutra = { Izquierda: Lecturas.gesto("PUNO"), Derecha: Lecturas.gesto("MANO_ABIERTA"), duplicada: false };
  static ambosPunos = { Izquierda: Lecturas.gesto("PUNO"), Derecha: Lecturas.gesto("PUNO"), duplicada: false };
  static avanzar = { Izquierda: Lecturas.gesto("AVANZAR", "AVANZAR"), Derecha: null, duplicada: false };
  static girar = { Izquierda: Lecturas.gesto("GIRAR_IZQUIERDA", "GIRAR_IZQUIERDA"), Derecha: null, duplicada: false };
  static conflicto = { Izquierda: Lecturas.gesto("AVANZAR", "AVANZAR"), Derecha: Lecturas.gesto("INDICE_ARRIBA", "SUBIR_BRAZO"), duplicada: false };
  static ambigua = { Izquierda: Lecturas.gesto("AMBIGUO", null, { ambiguo: true }), Derecha: null, duplicada: false };
  static zonaMuerta = { Izquierda: Lecturas.gesto("ZONA_MUERTA", null, { mantener: true }), Derecha: null, duplicada: false };
  static sonido = { Izquierda: null, Derecha: Lecturas.gesto("V", "SONIDO"), duplicada: false };
}

/** Adaptador falso: registra envíos; responde solo (automático) o cuando se resuelve a mano. */
class AdaptadorFalso {
  constructor({ automatico = true, falla = null } = {}) {
    this.automatico = automatico;
    this.falla = falla;
    this.enviados = [];
    this.pendientes = [];
  }

  disponible() {
    return true;
  }

  enviar(comando, { signal } = {}) {
    this.enviados.push(comando);
    if (this.falla && this.falla(comando)) return Promise.reject(Object.assign(new Error("HTTP 500"), { status: 500 }));
    if (this.automatico) return Promise.resolve({ status: 201, comando });
    return new Promise((resolver, rechazar) => {
      this.pendientes.push({ comando, resolver: () => resolver({ status: 201, comando }) });
      signal?.addEventListener("abort", () => rechazar(new Error("abortado")));
    });
  }
}

/** Reloj simulado + controlador + adaptador falso. */
class EscenarioControl {
  constructor(opciones = {}) {
    this.ahora = 0;
    this.eventos = [];
    this.adaptador = new AdaptadorFalso(opciones);
    this.c = new ControladorComandos({
      adaptador: this.adaptador, alEvento: (e) => this.eventos.push(e), ahora: () => this.ahora,
    });
    const escenario = this;
    this.reloj = { get t() { return escenario.ahora; }, set t(v) { escenario.ahora = v; } };
    this.alimentar = this.alimentar.bind(this); // se usa desestructurado en las pruebas
  }

  /** Deja correr las promesas pendientes (microtareas), sin depender de temporizadores. */
  static async esperar() {
    for (let i = 0; i < 12; i += 1) await Promise.resolve();
  }

  static crear(opciones = {}) {
    return new EscenarioControl(opciones);
  }

  /** Controlador armado y ya con la postura neutra que libera el rearme. */
  static async armadoYNeutro(opciones) {
    const x = new EscenarioControl(opciones);
    x.c.iniciar();
    x.c.armar();
    await x.alimentar(Lecturas.neutra, 300);
    return x;
  }

  /** Alimenta la misma lectura cada 30 ms desde ahora hasta ahora + duracion. */
  async alimentar(lectura, duracion) {
    const fin = this.ahora + duracion;
    while (this.ahora <= fin) {
      this.c.actualizar(lectura, this.ahora);
      await EscenarioControl.esperar();
      this.ahora += 30;
    }
  }
}

Pruebas.prueba(G, "Inicia DESARMADO; iniciar() → LOCAL (simulación)", () => {
  const { c } = EscenarioControl.crear();
  Pruebas.igual(c.estado, ESTADOS.DESARMADO);
  c.iniciar();
  Pruebas.igual(c.estado, ESTADOS.LOCAL);
});

Pruebas.prueba(G, "LOCAL simula: no llama a la red", async () => {
  const { c, adaptador, eventos, alimentar } = EscenarioControl.crear();
  c.iniciar();
  await alimentar(Lecturas.neutra, 300);
  await alimentar(Lecturas.avanzar, 300);
  Pruebas.igual(adaptador.enviados, []);
  Pruebas.verdadero(eventos.some((e) => e.tipo === "solicitud" && e.simulada && e.comando === "AVANZAR"), "debía simular AVANZAR");
});

Pruebas.prueba(G, `Un gesto cuenta hasta estar estable ${CONFIG.ESTABLE_MS} ms`, async () => {
  const { adaptador, alimentar } = await EscenarioControl.armadoYNeutro();
  await alimentar(Lecturas.avanzar, CONFIG.ESTABLE_MS - 40);
  Pruebas.igual(adaptador.enviados, [], "antes de 250 ms:");
  await alimentar(Lecturas.avanzar, 90);
  Pruebas.igual(adaptador.enviados, ["AVANZAR"]);
});

Pruebas.prueba(G, "Sin ráfagas: un gesto sostenido 2 s se envía UNA vez", async () => {
  const { adaptador, alimentar } = await EscenarioControl.armadoYNeutro();
  await alimentar(Lecturas.avanzar, 2000);
  Pruebas.igual(adaptador.enviados, ["AVANZAR"]);
});

Pruebas.prueba(G, "Al armar exige postura neutra antes de mover (no arranca solo)", async () => {
  const { c, adaptador, alimentar } = EscenarioControl.crear();
  c.iniciar();
  c.armar();
  await alimentar(Lecturas.avanzar, 600);
  Pruebas.igual(adaptador.enviados, []);
});

Pruebas.prueba(G, `Pérdida de manos ${CONFIG.PERDIDA_MS} ms con movimiento → DETENER una vez`, async () => {
  const { adaptador, alimentar } = await EscenarioControl.armadoYNeutro();
  await alimentar(Lecturas.avanzar, 300);
  await alimentar(Lecturas.vacia, 150);
  Pruebas.igual(adaptador.enviados, ["AVANZAR"], "a los 150 ms aún no:");
  await alimentar(Lecturas.vacia, 400);
  Pruebas.igual(adaptador.enviados, ["AVANZAR", "DETENER"]);
});

Pruebas.prueba(G, "Gesto ambiguo 200 ms con movimiento → DETENER", async () => {
  const { adaptador, alimentar } = await EscenarioControl.armadoYNeutro();
  await alimentar(Lecturas.avanzar, 300);
  await alimentar(Lecturas.ambigua, 300);
  Pruebas.igual(adaptador.enviados, ["AVANZAR", "DETENER"]);
});

Pruebas.prueba(G, "Ambos puños → DETENER inmediato (mismo fotograma)", async () => {
  const { c, adaptador, alimentar, reloj } = await EscenarioControl.armadoYNeutro();
  await alimentar(Lecturas.avanzar, 300);
  c.actualizar(Lecturas.ambosPunos, reloj.t);
  await EscenarioControl.esperar();
  Pruebas.igual(adaptador.enviados, ["AVANZAR", "DETENER"]);
});

Pruebas.prueba(G, "Conflicto izquierda + derecha → DETENER", async () => {
  const { adaptador, alimentar } = await EscenarioControl.armadoYNeutro();
  await alimentar(Lecturas.avanzar, 300);
  await alimentar(Lecturas.conflicto, 300);
  Pruebas.igual(adaptador.enviados, ["AVANZAR", "DETENER"]);
});

Pruebas.prueba(G, "Cambio de dirección: DETENER y luego el nuevo movimiento", async () => {
  const { adaptador, alimentar } = await EscenarioControl.armadoYNeutro();
  await alimentar(Lecturas.avanzar, 300);
  await alimentar(Lecturas.girar, 600);
  Pruebas.igual(adaptador.enviados, ["AVANZAR", "DETENER", "GIRAR_IZQUIERDA"]);
});

Pruebas.prueba(G, "Tras un STOP de seguridad no reanuda solo: pide postura neutra", async () => {
  const { adaptador, alimentar } = await EscenarioControl.armadoYNeutro();
  await alimentar(Lecturas.avanzar, 300);
  await alimentar(Lecturas.vacia, 300);   // pérdida → DETENER
  await alimentar(Lecturas.avanzar, 600); // la mano vuelve con el mismo gesto
  Pruebas.igual(adaptador.enviados, ["AVANZAR", "DETENER"]);
  await alimentar(Lecturas.neutra, 300);
  await alimentar(Lecturas.avanzar, 300);
  Pruebas.igual(adaptador.enviados, ["AVANZAR", "DETENER", "AVANZAR"]);
});

Pruebas.prueba(G, "Zona muerta mantiene: no cuenta como pérdida ni detiene", async () => {
  const { adaptador, alimentar } = await EscenarioControl.armadoYNeutro();
  await alimentar(Lecturas.avanzar, 300);
  await alimentar(Lecturas.zonaMuerta, 600);
  Pruebas.igual(adaptador.enviados, ["AVANZAR"]);
});

Pruebas.prueba(G, "Acción puntual (SONIDO) se envía una vez por aparición", async () => {
  const { adaptador, alimentar } = await EscenarioControl.armadoYNeutro();
  await alimentar(Lecturas.sonido, 1500);
  Pruebas.igual(adaptador.enviados, ["SONIDO"]);
});

Pruebas.prueba(G, "Respuesta tardía tras STOP se ignora", async () => {
  const { c, adaptador, eventos, alimentar, reloj } = await EscenarioControl.armadoYNeutro({ automatico: false });
  await alimentar(Lecturas.avanzar, 300);              // AVANZAR queda pendiente
  Pruebas.igual(adaptador.enviados, ["AVANZAR"]);
  c.actualizar(Lecturas.ambosPunos, reloj.t);          // DETENER aborta la espera
  await EscenarioControl.esperar();
  adaptador.pendientes.forEach((p) => p.resolver());
  await EscenarioControl.esperar();
  Pruebas.igual(adaptador.enviados, ["AVANZAR", "DETENER"]);
  Pruebas.verdadero(eventos.some((e) => e.tipo === "tardia" && e.comando === "AVANZAR"), "debía marcar AVANZAR como tardía");
  Pruebas.verdadero(c.activo !== "AVANZAR", "AVANZAR no debe quedar activo");
});

Pruebas.prueba(G, "Error HTTP → estado ERROR, intenta STOP y exige rearme", async () => {
  const { c, adaptador, alimentar } = await EscenarioControl.armadoYNeutro({ falla: (cmd) => cmd === "AVANZAR" });
  await alimentar(Lecturas.avanzar, 300);
  await EscenarioControl.esperar();
  Pruebas.igual(c.estado, ESTADOS.ERROR);
  Pruebas.igual(adaptador.enviados, ["AVANZAR", "DETENER"]);
  await alimentar(Lecturas.avanzar, 600); // en ERROR no se envía nada más
  Pruebas.igual(adaptador.enviados, ["AVANZAR", "DETENER"]);
});

Pruebas.prueba(G, "desarmar() con movimiento: pide STOP y vuelve a LOCAL", async () => {
  const { c, adaptador, alimentar } = await EscenarioControl.armadoYNeutro();
  await alimentar(Lecturas.avanzar, 300);
  await c.desarmar("página oculta");
  Pruebas.igual(c.estado, ESTADOS.LOCAL);
  Pruebas.igual(adaptador.enviados, ["AVANZAR", "DETENER"]);
});

Pruebas.prueba(G, "apagar() (cámara cerrada) → DESARMADO y STOP si había movimiento", async () => {
  const { c, adaptador, alimentar } = await EscenarioControl.armadoYNeutro();
  await alimentar(Lecturas.avanzar, 300);
  await c.apagar("cámara cerrada");
  Pruebas.igual(c.estado, ESTADOS.DESARMADO);
  Pruebas.igual(adaptador.enviados, ["AVANZAR", "DETENER"]);
});

Pruebas.prueba(G, "Botón DETENER repetido muy rápido no genera ráfaga", async () => {
  const { c, adaptador, reloj } = await EscenarioControl.armadoYNeutro();
  await c.detener("botón");
  reloj.t += 50;
  await c.detener("botón");
  Pruebas.igual(adaptador.enviados, ["DETENER"]);
});

Pruebas.prueba(G, "vigilar(): si la detección se congela con movimiento → DETENER", async () => {
  const { c, adaptador, alimentar, reloj } = await EscenarioControl.armadoYNeutro();
  await alimentar(Lecturas.avanzar, 300);
  reloj.t += CONFIG.PERDIDA_MS + 10;
  c.vigilar(reloj.t);
  await EscenarioControl.esperar();
  Pruebas.igual(adaptador.enviados, ["AVANZAR", "DETENER"]);
});

Pruebas.prueba(G, "resolver() es puro: ambos puños gana a todo", () => {
  Pruebas.igual(ControladorComandos.resolver(Lecturas.ambosPunos).tipo, "INMEDIATO");
  Pruebas.igual(ControladorComandos.resolver(Lecturas.vacia).tipo, "PERDIDA");
  Pruebas.igual(ControladorComandos.resolver({ ...Lecturas.avanzar, duplicada: true }).tipo, "PERDIDA");
});

Pruebas.prueba(G, "ENCENDER_APAGAR (pulgar arriba) se envía una vez por aparición", async () => {
  const { adaptador, alimentar } = await EscenarioControl.armadoYNeutro();
  const pulgar = { Izquierda: null, Derecha: Lecturas.gesto("PULGAR_ARRIBA", "ENCENDER_APAGAR"), duplicada: false };
  await alimentar(pulgar, 1500);
  Pruebas.igual(adaptador.enviados, ["ENCENDER_APAGAR"]);
});

Pruebas.prueba(G, "Suavizado: un fotograma dudoso suelto NO detiene un giro en curso", async () => {
  const { adaptador, alimentar } = await EscenarioControl.armadoYNeutro();
  await alimentar(Lecturas.girar, 300);                 // se envía GIRAR_IZQUIERDA
  for (let i = 0; i < 10; i += 1) {                      // 1 s con 1 de cada 4 fotogramas ambiguo
    await alimentar(Lecturas.girar, 60);
    await alimentar(Lecturas.ambigua, 0);
  }
  Pruebas.igual(adaptador.enviados, ["GIRAR_IZQUIERDA"]);
});

Pruebas.prueba(G, "Suavizado: un fotograma suelto de otro gesto NO cambia la orden", async () => {
  const { adaptador, alimentar } = await EscenarioControl.armadoYNeutro();
  await alimentar(Lecturas.avanzar, 300);
  for (let i = 0; i < 8; i += 1) {
    await alimentar(Lecturas.avanzar, 60);
    await alimentar(Lecturas.girar, 0);
  }
  Pruebas.igual(adaptador.enviados, ["AVANZAR"]);
});
