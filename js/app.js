// Orquestador: conecta cámara → detector → motor de gestos → controlador → REST,
// y WSS → interfaz. Es el ÚNICO módulo que conoce a todos los demás.

import { CONFIG, UMBRALES, nombreVisible } from "./config.js";
import { Camara } from "./camera.js";
import { DetectorManos } from "./hand-tracker.js";
import { MotorGestos } from "./gesture-engine.js";
import { ControladorComandos, ESTADOS } from "./command-controller.js";
import { AdaptadorComandos, ClienteApi, ErrorApi } from "./api-client.js";
import { ClienteWs, ESTADO_WS } from "./ws-client.js";
import { Interfaz } from "./ui.js";

const CLAVE_CALIBRACION = "cv-iot.calibracion.v1";

/**
 * Ayuda cuando no se detectan manos: distingue una imagen casi negra (tapa de la
 * cámara cerrada, tecla de privacidad, cuarto oscuro) de manos mal colocadas.
 * Mide el brillo en una copia diminuta del fotograma; la imagen no sale del navegador.
 */
class DiagnosticoEscena {
  constructor(video, config = CONFIG) {
    this.video = video;
    this.config = config;
    this.sinManosDesde = null;
    this.ultimaMedicion = -Infinity;
    this.brillo = null;
    this.muestra = document.createElement("canvas");
    this.muestra.width = 32;
    this.muestra.height = 24;
    this.ctx = this.muestra.getContext("2d", { willReadFrequently: true });
  }

  /** Devuelve el texto de ayuda a mostrar, o "" si todo va bien. */
  revisar(numManos, t) {
    if (numManos > 0) {
      this.sinManosDesde = null;
      return "";
    }
    if (this.sinManosDesde === null) this.sinManosDesde = t;
    if (t - this.sinManosDesde < this.config.AVISO_SIN_MANOS_MS) return "";
    if (t - this.ultimaMedicion > 1500) {
      this.ultimaMedicion = t;
      this.brillo = this.medirBrillo();
    }
    if (this.brillo !== null && this.brillo < this.config.BRILLO_MINIMO) {
      return `La imagen está casi negra (brillo ${this.brillo}/255): abre la tapa de la cámara o pulsa su tecla `
        + "(F8 en muchas Lenovo) y busca luz de frente.";
    }
    return "No se detectan manos: muestra la palma a la cámara, a 40–70 cm y con buena luz.";
  }

  medirBrillo() {
    try {
      this.ctx.drawImage(this.video, 0, 0, this.muestra.width, this.muestra.height);
      const { data } = this.ctx.getImageData(0, 0, this.muestra.width, this.muestra.height);
      let suma = 0;
      for (let i = 0; i < data.length; i += 4) suma += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      return Math.round(suma / (data.length / 4));
    } catch {
      return null;
    }
  }
}
const NIVEL_ESTADO = { DESARMADO: "apagado", LOCAL: "alerta", ARMADO: "ok", ENVIANDO: "ok", ERROR: "error" };

class AplicacionCV {
  constructor() {
    this.ui = new Interfaz();
    this.api = new ClienteApi();
    this.adaptador = new AdaptadorComandos(this.api);
    this.camara = new Camara(this.ui.el.video);
    this.detector = new DetectorManos();
    this.ws = new ClienteWs({
      alEvento: (e) => this.alEventoWs(e),
      alEstado: (e) => this.alEstadoWs(e),
    });
    this.controlador = new ControladorComandos({
      adaptador: this.adaptador,
      alEvento: (e) => this.alEventoControl(e),
    });

    this.calibracion = AplicacionCV.cargarCalibracion();
    this.detector.invertirLado = this.calibracion.invertirLado ?? CONFIG.INVERTIR_LATERALIDAD;
    this.previos = { Izquierda: null, Derecha: null };
    this.idVehiculo = null;
    this.catalogo = [];
    this.salud = { api: false, rds: null };
    this.solicitudes = [];        // para correlacionar con eventos WSS
    this.rafId = null;
    this.calibrando = null;
    this.ultimaDecision = "";
    this.escena = new DiagnosticoEscena(this.ui.el.video);
  }

  // =================================================================
  // Arranque
  // =================================================================
  iniciar() {
    const { el } = this.ui;
    el.btnCamara.addEventListener("click", () => this.encenderCamara());
    el.btnCerrarCamara.addEventListener("click", () => this.apagarCamara("cámara cerrada por el usuario"));
    el.btnCalibrar.addEventListener("click", () => this.calibrar());
    el.swEnvio.addEventListener("change", () => this.alternarEnvio(el.swEnvio.checked));
    el.btnDetener.addEventListener("click", () => this.controlador.detener("botón DETENER"));
    el.formLogin.addEventListener("submit", (e) => { e.preventDefault(); this.iniciarSesion(); });
    el.btnLogout.addEventListener("click", () => this.cerrarSesion());
    el.selVehiculo.addEventListener("change", () => this.seleccionarVehiculo(el.selVehiculo.value));
    el.btnLimpiar.addEventListener("click", () => this.ui.limpiarConsola());

    // DETENER por teclado desde cualquier parte de la página
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        this.controlador.detener("tecla Esc");
      }
    });
    // No se confía en el cierre de página para detener hardware, pero sí se desarma
    document.addEventListener("visibilitychange", () => {
      if (document.hidden && this.armado()) this.controlador.desarmar("página oculta: envío deshabilitado");
    });
    window.addEventListener("pagehide", () => {
      this.controlador.apagar("cierre de página");
      this.ws.cerrar();
    });

    this.ui.leyenda();
    this.refrescarControles();
    const compat = Camara.compatibilidad();
    this.ui.log(compat.ok ? "Navegador compatible con cámara (contexto seguro)." : compat.motivo, compat.ok ? "ok" : "error");
    this.ui.log(this.calibracion.fecha
      ? `Calibración guardada del ${new Date(this.calibracion.fecha).toLocaleString("es-MX")}.`
      : "Sin calibración: usa «Calibrar» antes de habilitar el envío.", this.calibracion.fecha ? "" : "alerta");
    this.comprobarSalud();
    setInterval(() => this.comprobarSalud(), CONFIG.SALUD_INTERVALO_MS);
  }

  armado() {
    return this.controlador.estado === ESTADOS.ARMADO || this.controlador.estado === ESTADOS.ENVIANDO;
  }

  refrescarControles() {
    this.ui.controles({
      camaraActiva: this.camara.activa,
      calibrando: Boolean(this.calibrando),
      estadoControl: this.controlador.estado,
    });
  }

  // =================================================================
  // Salud real de API y RDS
  // =================================================================
  async comprobarSalud() {
    try {
      await this.api.estadoServicio();
      this.salud.api = true;
      this.ui.indicador("api", "ok", "En línea");
    } catch (error) {
      this.salud.api = false;
      this.ui.indicador("api", "error", error.tipo === "timeout" ? "Sin respuesta" : "No disponible");
      if (this.armado()) this.fallaCanal(`API no disponible (${error.message})`);
    }
    try {
      await this.api.saludRds();
      this.salud.rds = true;
      this.ui.indicador("rds", "ok", "Verificado");
    } catch (error) {
      this.salud.rds = error instanceof ErrorApi && error.status === 503 ? false : null;
      this.ui.indicador("rds", this.salud.rds === false ? "error" : "apagado",
        this.salud.rds === false ? "Caído (503)" : "Sin verificar");
    }
  }

  fallaCanal(motivo) {
    this.ui.log(`${motivo}: se desarma y se exige rearme.`, "error");
    this.controlador.bajar(ESTADOS.ERROR, motivo);
  }

  // =================================================================
  // Sesión, vehículo y catálogo
  // =================================================================
  async iniciarSesion() {
    const { el } = this.ui;
    el.btnLogin.disabled = true;
    try {
      const usuario = await this.api.iniciarSesion(el.correo.value, el.contrasena.value);
      el.contrasena.value = ""; // no se conserva la contraseña
      this.ui.sesion(usuario);
      this.ui.log(`Sesión iniciada: ${usuario.nombre} (${usuario.rol}). El token vive solo en memoria.`, "ok");
      await this.cargarVehiculos();
    } catch (error) {
      this.ui.log(`No se pudo iniciar sesión: ${error.message}`, "error");
    } finally {
      el.btnLogin.disabled = false;
    }
  }

  async cerrarSesion() {
    await this.controlador.desarmar("cierre de sesión");
    this.ws.cerrar();
    try {
      await this.api.cerrarSesion();
    } catch {
      /* el token se borra igual */
    }
    this.idVehiculo = null;
    this.catalogo = [];
    this.adaptador.limpiar();
    this.ui.sesion(null);
    this.ui.leyenda();
    this.ui.catalogo("Catálogo sin cargar.");
    this.ui.log("Sesión cerrada.");
    this.refrescarControles();
  }

  async cargarVehiculos() {
    try {
      const lista = await this.api.vehiculosDisponibles();
      const porDefecto = lista.find((v) => v.id_vehiculo === CONFIG.VEHICULO_POR_DEFECTO);
      this.ui.vehiculos(lista, porDefecto?.id_vehiculo ?? null);
      this.ui.log(`${lista.length} vehículo(s) disponible(s) para esta sesión.`);
      if (porDefecto) await this.seleccionarVehiculo(porDefecto.id_vehiculo);
    } catch (error) {
      this.ui.log(`No se pudo leer la lista de vehículos: ${error.message}`, "error");
    }
  }

  async seleccionarVehiculo(valor) {
    if (this.armado()) await this.controlador.desarmar("cambio de vehículo");
    this.ws.cerrar();
    this.catalogo = [];
    this.idVehiculo = null;
    this.adaptador.limpiar();
    if (!valor) {
      this.ui.leyenda();
      this.ui.catalogo("Elige un vehículo.");
      return;
    }
    let id;
    try {
      id = ClienteApi.validarId(valor);
      this.catalogo = await this.api.catalogo(id);
      this.adaptador.configurar(id, this.catalogo);
      this.idVehiculo = id;
    } catch (error) {
      this.ui.catalogo(`No se pudo cargar el catálogo: ${error.message}`, "error");
      this.ui.log(`Catálogo de la unidad ${valor}: ${error.message}`, "error");
      return;
    }
    const codigos = new Map(this.catalogo.map((c) => [c.nombre, c.codigo]));
    this.ui.leyenda(codigos);
    this.ui.catalogo(`Unidad ${id}: ${this.catalogo.map((c) => `${c.codigo} ${nombreVisible(c.nombre)}`).join(" · ")}`, "ok");
    this.ui.log(`Catálogo real de la unidad ${id} cargado (${this.catalogo.length} comandos activos).`, "ok");
    if (CONFIG.VEHICULOS_CON_HARDWARE.includes(id)) {
      this.ui.log(`La unidad ${id} tiene un ESP32: mantenlo APAGADO durante las pruebas (la práctica no conecta el vehículo).`, "alerta");
    }
    this.ws.conectar(id);
  }

  // =================================================================
  // Cámara y ciclo de detección
  // =================================================================
  async encenderCamara() {
    const { el } = this.ui;
    el.btnCamara.disabled = true;
    try {
      if (!this.detector.listo) {
        this.ui.log(`Cargando MediaPipe Hand Landmarker ${CONFIG.MEDIAPIPE_VERSION} (WASM + modelo)…`);
        await this.detector.inicializar();
        this.ui.log(`Modelo listo (delegado ${this.detector.delegado}).`, "ok");
      }
      const { ancho, alto } = await this.camara.iniciar();
      this.ui.ajustarLienzo(ancho, alto);
      this.ui.indicador("camara", "ok", `Activa ${ancho}×${alto}`);
      this.ui.log(`Cámara activa (${ancho}×${alto}). No se graba ni se transmite video.`, "ok");
      this.controlador.iniciar();
      this.ciclo();
    } catch (error) {
      this.ui.indicador("camara", "error", "Error");
      this.ui.log(error.message || String(error), "error");
      this.camara.cerrar();
    } finally {
      this.refrescarControles();
    }
  }

  async apagarCamara(motivo) {
    cancelAnimationFrame(this.rafId);
    this.rafId = null;
    this.calibrando = null;
    this.ui.avisoCalibracion("");
    await this.controlador.apagar(motivo);
    this.camara.cerrar();
    this.ui.limpiarLienzo();
    this.ui.gestos(null);
    this.ui.decision("—");
    this.ui.indicador("camara", "apagado", "Apagada");
    this.ui.log(`${motivo}: cámara liberada y control desarmado.`);
    this.refrescarControles();
  }

  ciclo() {
    const paso = () => {
      this.rafId = requestAnimationFrame(paso);
      const t = performance.now();
      let resultado = null;
      try {
        resultado = this.detector.detectar(this.ui.el.video);
      } catch (error) {
        this.ui.log(`Fallo de detección: ${error.message}`, "error");
        this.apagarCamara("fallo del detector");
        return;
      }
      if (resultado) this.procesarFotograma(resultado.manos, t);
      else this.controlador.vigilar(t);
    };
    cancelAnimationFrame(this.rafId);
    this.rafId = requestAnimationFrame(paso);
  }

  procesarFotograma(manos, t) {
    const { video } = this.ui.el;
    const aspecto = video.videoWidth / video.videoHeight || 1;

    if (this.calibrando) {
      this.recolectarCalibracion(manos, t, aspecto);
      this.ui.dibujar(manos, this.detector.conexiones, null);
      return;
    }

    const lectura = MotorGestos.interpretar(manos, {
      umbrales: UMBRALES,
      calibracion: this.calibracion,
      previos: this.previos,
      aspecto,
    });
    this.previos = { Izquierda: lectura.Izquierda?.gesto ?? null, Derecha: lectura.Derecha?.gesto ?? null };
    this.ui.avisoCalibracion(this.escena.revisar(manos.length, t));
    this.ui.gestos(lectura);
    this.ui.dibujar(manos, this.detector.conexiones, lectura);

    this.controlador.actualizar(lectura, t);
    // Se muestra la decisión ya SUAVIZADA (la que realmente usa el controlador)
    const decision = this.controlador.decisionEfectiva || ControladorComandos.resolver(lectura);
    const texto = `${decision.tipo}${decision.comando ? " → " + decision.comando : ""} · ${decision.motivo}`;
    if (texto !== this.ultimaDecision) {
      this.ultimaDecision = texto;
      this.ui.decision(texto, decision.tipo === "PERDIDA" ? "alerta" : decision.tipo === "INMEDIATO" ? "error" : "");
    }
  }

  // =================================================================
  // Calibración: lateralidad + inclinación neutra de cada mano
  // =================================================================
  calibrar() {
    if (this.armado()) return;
    const pasos = [
      { lado: "Izquierda", texto: "Muestra SOLO tu mano IZQUIERDA abierta, dedos hacia arriba y quieta" },
      { lado: "Derecha", texto: "Ahora SOLO tu mano DERECHA abierta, dedos hacia arriba y quieta" },
    ];
    this.calibrando = { pasos, indice: 0, inicio: performance.now(), muestras: [[], []] };
    this.ui.log("Calibración iniciada (3 s por mano).");
    this.refrescarControles();
  }

  recolectarCalibracion(manos, t, aspecto) {
    const c = this.calibrando;
    const paso = c.pasos[c.indice];
    const transcurrido = t - c.inicio;
    const restante = Math.max(0, Math.ceil((3000 - transcurrido) / 1000));
    this.ui.avisoCalibracion(`${paso.texto} · ${restante} s`);

    // El primer segundo es para acomodar la mano; luego se toman muestras
    if (transcurrido > 1000 && manos.length === 1) {
      const m = MotorGestos.medir(manos[0].landmarks, UMBRALES, aspecto);
      const abierta = m.valida && Object.values(m.dedos).every((d) => d.estado === "extendido");
      if (abierta) c.muestras[c.indice].push({ crudo: manos[0].ladoCrudo, inclinacion: MotorGestos.inclinacion(manos[0].landmarks, aspecto) });
    }
    if (transcurrido < 3000) return;

    if (c.indice === 0) {
      c.indice = 1;
      c.inicio = t;
      return;
    }
    this.terminarCalibracion();
  }

  terminarCalibracion() {
    const [izq, der] = this.calibrando.muestras;
    this.calibrando = null;
    this.ui.avisoCalibracion("");
    const mayoria = (lista) => {
      const left = lista.filter((m) => m.crudo === "Left").length;
      return left >= lista.length / 2 ? "Left" : "Right";
    };
    const mediana = (lista) => {
      const v = lista.map((m) => m.inclinacion).sort((a, b) => a - b);
      return v[Math.floor(v.length / 2)];
    };
    if (izq.length < 8 || der.length < 8) {
      this.ui.log(`Calibración fallida: pocas muestras con la mano abierta (izq ${izq.length}, der ${der.length}). Repite con buena luz.`, "error");
      this.refrescarControles();
      return;
    }
    const crudoIzq = mayoria(izq);
    const crudoDer = mayoria(der);
    if (crudoIzq === crudoDer) {
      this.ui.log("Calibración fallida: MediaPipe dio la misma lateralidad a ambas manos. Repite mostrando una mano a la vez.", "error");
      this.refrescarControles();
      return;
    }
    this.calibracion = {
      invertirLado: crudoIzq !== "Left",
      Izquierda: { inclinacionNeutra: mediana(izq) },
      Derecha: { inclinacionNeutra: mediana(der) },
      fecha: Date.now(),
    };
    this.detector.invertirLado = this.calibracion.invertirLado;
    AplicacionCV.guardarCalibracion(this.calibracion);
    this.ui.log(
      `Calibración lista: lateralidad ${this.calibracion.invertirLado ? "INVERTIDA (cámara espejada)" : "directa"}; ` +
      `inclinación neutra izq ${this.calibracion.Izquierda.inclinacionNeutra.toFixed(1)}°, ` +
      `der ${this.calibracion.Derecha.inclinacionNeutra.toFixed(1)}°.`, "ok");
    this.refrescarControles();
  }

  static cargarCalibracion() {
    try {
      return JSON.parse(localStorage.getItem(CLAVE_CALIBRACION)) || {};
    } catch {
      return {};
    }
  }

  static guardarCalibracion(calibracion) {
    try {
      localStorage.setItem(CLAVE_CALIBRACION, JSON.stringify(calibracion));
    } catch {
      /* sin almacenamiento: la calibración dura lo que dure la pestaña */
    }
  }

  // =================================================================
  // Armado del envío real
  // =================================================================
  razonesParaNoArmar() {
    const r = [];
    if (!this.api.conSesion) r.push("inicia sesión");
    if (!this.idVehiculo) r.push("elige un vehículo");
    if (!this.adaptador.disponible()) r.push("carga el catálogo");
    if (!this.salud.api) r.push("la API no está disponible");
    if (!this.ws.abierto) r.push("el WSS no está conectado");
    if (!this.camara.activa) r.push("enciende la cámara");
    if (!this.calibracion.fecha) r.push("calibra las manos");
    return r;
  }

  async alternarEnvio(activar) {
    if (!activar) {
      await this.controlador.desarmar("envío deshabilitado por el usuario");
      this.ui.motivoArmado("");
      this.refrescarControles();
      return;
    }
    const razones = this.razonesParaNoArmar();
    if (razones.length) {
      this.ui.motivoArmado(`No se puede habilitar el envío: ${razones.join(", ")}.`);
      this.ui.log(`Envío no habilitado: ${razones.join(", ")}.`, "alerta");
      this.refrescarControles();
      return;
    }
    // La práctica no conecta el vehículo: con una unidad que tiene ESP32 se exige confirmarlo apagado
    if (CONFIG.VEHICULOS_CON_HARDWARE.includes(this.idVehiculo)
        && !window.confirm(`La unidad ${this.idVehiculo} tiene un ESP32. La práctica exige que esté APAGADO.

¿Confirmas que el ESP32 está apagado?`)) {
      this.ui.motivoArmado("Envío no habilitado: confirma que el ESP32 está apagado.");
      this.ui.log("Envío no habilitado: no se confirmó que el ESP32 esté apagado.", "alerta");
      this.refrescarControles();
      return;
    }
    this.ui.log(`Envío habilitado para la unidad ${this.idVehiculo}${CONFIG.VEHICULOS_CON_HARDWARE.includes(this.idVehiculo) ? " (ESP32 confirmado apagado)" : ""}.`, "ok");
    const { ok, motivo } = this.controlador.armar();
    this.ui.motivoArmado(ok ? "" : motivo);
    this.refrescarControles();
  }

  // =================================================================
  // Eventos del controlador
  // =================================================================
  alEventoControl(e) {
    const codigo = (nombre) => this.catalogo.find((c) => c.nombre === nombre)?.codigo;
    switch (e.tipo) {
      case "estado":
        this.ui.indicador("control", NIVEL_ESTADO[e.estado] || "apagado", e.estado);
        this.ui.log(`Control ${e.anterior} → ${e.estado}: ${e.motivo}`, e.estado === "ERROR" ? "error" : "");
        if (e.estado !== ESTADOS.ARMADO && e.estado !== ESTADOS.ENVIANDO) this.ui.el.swEnvio.checked = false;
        this.refrescarControles();
        break;
      case "solicitud": {
        const cod = codigo(e.comando);
        const etiqueta = `${nombreVisible(e.comando)}${cod !== undefined ? ` (código ${cod})` : ""} · #${e.seq}${e.simulada ? " · SIMULADO" : ""}`;
        this.ui.comandoSolicitado(etiqueta, e.simulada ? "alerta" : "");
        this.ui.log(`Solicitud #${e.seq} ${nombreVisible(e.comando)}${e.simulada ? " (simulada, no se envía)" : " → POST /movimientos"} · ${e.motivo}`);
        if (!e.simulada) {
          this.solicitudes.push({ seq: e.seq, comando: e.comando, codigo: cod, hora: Date.now(), correlacionada: false });
          this.solicitudes = this.solicitudes.slice(-20);
        }
        break;
      }
      case "respuesta":
        if (e.simulada) {
          this.ui.aceptacion("Simulado en modo local (sin HTTP)", "alerta");
        } else {
          const d = e.datos || {};
          this.ui.aceptacion(`HTTP ${d.status} aceptado · ${nombreVisible(d.comando)} (código ${d.codigo}) · origen ${d.origen} · ${AplicacionCV.hora(d.timestamp)}`, "ok");
          this.ui.log(`Respuesta #${e.seq}: HTTP ${d.status} ${nombreVisible(d.comando)} registrado por la API (no confirma movimiento físico).`, "ok");
        }
        break;
      case "tardia":
        this.ui.log(`#${e.seq} ${nombreVisible(e.comando)}: ${e.mensaje}`, "alerta");
        break;
      case "error": {
        const err = e.error;
        const estado = err?.status ? `HTTP ${err.status}` : err?.tipo || "error";
        this.ui.aceptacion(`${estado}: ${err?.message || e.mensaje}`, "error");
        this.ui.log(`#${e.seq} ${nombreVisible(e.comando)} falló (${estado}): ${e.mensaje || err?.message}`, "error");
        if (err?.status === 401) this.ui.log("La sesión expiró: vuelve a iniciar sesión.", "error");
        break;
      }
      case "info":
        this.ui.log(e.mensaje, "alerta");
        break;
      default:
        break;
    }
  }

  // =================================================================
  // Eventos del WebSocket
  // =================================================================
  alEstadoWs({ estado, detalle }) {
    const nivel = { ABIERTO: "ok", CONECTANDO: "alerta", RECONECTANDO: "alerta", FALLIDO: "error", CERRADO: "apagado" }[estado];
    const texto = { ABIERTO: "Conectado", CONECTANDO: "Conectando", RECONECTANDO: "Reconectando", FALLIDO: "Falló", CERRADO: "Cerrado" }[estado];
    this.ui.indicador("wss", nivel, texto);
    this.ui.log(`WSS ${estado}: ${detalle}`, nivel === "error" ? "error" : nivel === "ok" ? "ok" : "");
    if (estado !== ESTADO_WS.ABIERTO && this.armado()) this.fallaCanal("WSS desconectado");
  }

  alEventoWs(e) {
    if (e.evento === "pong") return;
    if (e.evento === "estado_actual") {
      this.ui.eventoWss(`estado_actual · ${e.comando ? nombreVisible(e.comando) : "sin comando"} · conectado=${e.conectado}`);
      this.ui.log(`WSS estado_actual de la unidad ${e.idVehiculo}: ${e.comando ? nombreVisible(e.comando) : "sin comando"} (conectado=${e.conectado}).`);
      return;
    }
    if (e.evento === "movimiento") {
      const limite = Date.now() - CONFIG.CORRELACION_MS;
      const s = [...this.solicitudes].reverse()
        .find((x) => !x.correlacionada && x.codigo === e.codigo && x.hora >= limite);
      if (s) s.correlacionada = true;
      const origen = s ? `correlacionado con solicitud #${s.seq}` : "externo (no salió de esta pestaña)";
      this.ui.eventoWss(`movimiento ${nombreVisible(e.comando)} (código ${e.codigo}) · origen ${e.origen} · ${AplicacionCV.hora(e.timestamp)} · ${origen}`, s ? "ok" : "");
      this.ui.log(`WSS movimiento ${nombreVisible(e.comando)} cód ${e.codigo} id_comando ${e.idComando} origen ${e.origen} · ${origen}. Es un evento de la API, no una confirmación del dispositivo.`, s ? "ok" : "");
      return;
    }
    this.ui.eventoWss(`${e.evento}${e.comando ? " · " + nombreVisible(e.comando) : ""}${e.mensaje ? " · " + e.mensaje : ""}`);
    this.ui.log(`WSS ${e.evento}${e.mensaje ? ": " + e.mensaje : ""}`);
  }

  static hora(iso) {
    const d = iso ? new Date(iso) : null;
    return d && !Number.isNaN(d.getTime()) ? d.toLocaleTimeString("es-MX", { hour12: false }) : "sin hora";
  }
}

new AplicacionCV().iniciar();
