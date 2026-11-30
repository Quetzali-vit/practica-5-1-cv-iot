// Cliente WebSocket (WSS) del vehículo.
//
// · Maneja open / message / error / close.
// · Reconexión con espera creciente (1 s, 2 s, 4 s… hasta 15 s) y límite de intentos.
// · Mantiene viva la sesión con "ping" (el servidor responde un evento "pong").
// · Filtra por vehículo y por tipo de evento; nunca reenvía comandos al reconectar.
// · Un evento "movimiento" significa que la API REGISTRÓ y PUBLICÓ la orden.
//   NO es una confirmación del dispositivo físico.

import { CONFIG, RUTAS } from "./config.js";

export const ESTADO_WS = Object.freeze({
  CERRADO: "CERRADO",
  CONECTANDO: "CONECTANDO",
  ABIERTO: "ABIERTO",
  RECONECTANDO: "RECONECTANDO",
  FALLIDO: "FALLIDO",
});

const EVENTOS_CONOCIDOS = new Set([
  "estado_actual", "movimiento", "demo_inicio", "demo_movimiento", "demo_fin",
  "demo_cancelada", "demo_error", "pong", "error",
]);

export class ClienteWs {
  constructor({ baseUrl = CONFIG.WS_BASE_URL, config = CONFIG, alEvento = () => {}, alEstado = () => {} } = {}) {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
    this.config = config;
    this.alEvento = alEvento;
    this.alEstado = alEstado;
    this.socket = null;
    this.idVehiculo = null;
    this.estado = ESTADO_WS.CERRADO;
    this.intentos = 0;
    this.temporizador = null;
    this.latido = null;
    this.cerradoAPropósito = false;
  }

  get abierto() {
    return this.estado === ESTADO_WS.ABIERTO;
  }

  conectar(idVehiculo) {
    this.cerrar();
    this.idVehiculo = idVehiculo;
    this.cerradoAPropósito = false;
    this.intentos = 0;
    this.abrir();
  }

  abrir() {
    const url = this.baseUrl + RUTAS.websocket(this.idVehiculo);
    this.cambiarEstado(this.intentos ? ESTADO_WS.RECONECTANDO : ESTADO_WS.CONECTANDO, url);
    let socket;
    try {
      socket = new WebSocket(url);
    } catch {
      this.programarReconexion("URL de WebSocket inválida");
      return;
    }
    this.socket = socket;

    socket.addEventListener("open", () => {
      if (socket !== this.socket) return;
      this.intentos = 0;
      this.cambiarEstado(ESTADO_WS.ABIERTO, url);
      this.latido = setInterval(() => this.enviarTexto("ping"), this.config.WS_PING_MS);
    });

    socket.addEventListener("message", (e) => {
      if (socket !== this.socket) return;
      const evento = ClienteWs.analizar(e.data, this.idVehiculo);
      if (evento) this.alEvento(evento);
    });

    socket.addEventListener("error", () => {
      /* el detalle llega en "close"; el navegador no expone la causa */
    });

    socket.addEventListener("close", (e) => {
      if (socket !== this.socket) return;
      clearInterval(this.latido);
      this.socket = null;
      if (this.cerradoAPropósito) {
        this.cambiarEstado(ESTADO_WS.CERRADO, "cerrado por la aplicación");
        return;
      }
      if (e.code === 4404) {
        this.cambiarEstado(ESTADO_WS.FALLIDO, "El vehículo no existe o está inactivo (4404)");
        return;
      }
      this.programarReconexion(`conexión cerrada (código ${e.code})`);
    });
  }

  programarReconexion(motivo) {
    if (this.intentos >= this.config.WS_RECONEXION_MAX_INTENTOS) {
      this.cambiarEstado(ESTADO_WS.FALLIDO, `${motivo}; se agotaron ${this.intentos} reintentos`);
      return;
    }
    const espera = Math.min(this.config.WS_RECONEXION_BASE_MS * 2 ** this.intentos, this.config.WS_RECONEXION_MAX_MS);
    this.intentos += 1;
    this.cambiarEstado(ESTADO_WS.RECONECTANDO, `${motivo}; reintento ${this.intentos} en ${espera / 1000} s`);
    this.temporizador = setTimeout(() => this.abrir(), espera);
  }

  enviarTexto(texto) {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(texto);
  }

  cerrar() {
    this.cerradoAPropósito = true;
    clearTimeout(this.temporizador);
    clearInterval(this.latido);
    if (this.socket) {
      const s = this.socket;
      this.socket = null;
      s.close(1000, "cierre normal");
    }
    if (this.estado !== ESTADO_WS.CERRADO) this.cambiarEstado(ESTADO_WS.CERRADO, "cerrado por la aplicación");
  }

  cambiarEstado(estado, detalle) {
    this.estado = estado;
    this.alEstado({ estado, detalle, intentos: this.intentos });
  }

  /**
   * Valida y filtra un mensaje. Función pura (estática).
   * Descarta lo que no sea JSON, de otro vehículo o de un tipo desconocido.
   */
  static analizar(texto, idVehiculo) {
    let datos;
    try {
      datos = JSON.parse(texto);
    } catch {
      return null;
    }
    if (!datos || typeof datos !== "object" || typeof datos.evento !== "string") return null;
    if (!EVENTOS_CONOCIDOS.has(datos.evento)) return null;
    if (datos.id_vehiculo !== idVehiculo) return null;
    return {
      evento: datos.evento,
      idVehiculo: datos.id_vehiculo,
      comando: typeof datos.comando === "string" ? datos.comando : null,
      codigo: Number.isInteger(datos.codigo) ? datos.codigo : null,
      idComando: Number.isInteger(datos.id_comando) ? datos.id_comando : null,
      origen: typeof datos.origen === "string" ? datos.origen : null,
      conectado: typeof datos.conectado === "boolean" ? datos.conectado : null,
      timestamp: typeof datos.timestamp === "string" ? datos.timestamp : null,
      mensaje: typeof datos.mensaje === "string" ? datos.mensaje : null,
    };
  }
}
