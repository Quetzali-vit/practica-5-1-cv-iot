// Cliente REST modular de la API existente (FastAPI en AWS EC2 + RDS).
//
// · URL base y rutas centralizadas en config.js; Fetch con async/await.
// · GET solo consulta. Mover es POST /vehiculos/{id}/movimientos con JSON
//   {"codigo": n, "origen": "WEB-CV"}, nunca por GET.
// · Tiempo límite con AbortController. Abortar la espera NO garantiza que el
//   servidor no haya registrado la orden.
// · Valida la forma del JSON y rechaza datos inválidos antes de usarlos.
// · El token de sesión vive solo en memoria (no se guarda en el navegador).

import { CONFIG, RUTAS } from "./config.js";

export class ErrorApi extends Error {
  /**
   * @param {"red"|"timeout"|"http"|"json"|"respuesta"|"validacion"} tipo
   * @param {string} mensaje
   * @param {number|null} status
   */
  constructor(tipo, mensaje, status = null) {
    super(mensaje);
    this.name = "ErrorApi";
    this.tipo = tipo;
    this.status = status;
  }
}

export class ClienteApi {
  constructor({ baseUrl = CONFIG.API_BASE_URL, timeoutMs = CONFIG.HTTP_TIMEOUT_MS } = {}) {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
    this.timeoutMs = timeoutMs;
    this.token = null;
    this.usuario = null;
  }

  get conSesion() {
    return Boolean(this.token);
  }

  // =================================================================
  // Base
  // =================================================================
  async solicitar(ruta, { metodo = "GET", cuerpo, signal, sinSesion = false, timeoutMs = this.timeoutMs } = {}) {
    const tiempo = new AbortController();
    const limite = setTimeout(() => tiempo.abort(), timeoutMs);
    const senal = signal ? ClienteApi.unirSenales(signal, tiempo.signal) : tiempo.signal;
    const encabezados = { Accept: "application/json" };
    if (cuerpo !== undefined) encabezados["Content-Type"] = "application/json";
    if (!sinSesion && this.token) encabezados.Authorization = `Bearer ${this.token}`;

    let respuesta;
    try {
      respuesta = await fetch(this.baseUrl + ruta, {
        method: metodo,
        headers: encabezados,
        body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
        signal: senal,
        cache: "no-store",
      });
    } catch (error) {
      if (tiempo.signal.aborted) throw new ErrorApi("timeout", `Sin respuesta en ${timeoutMs / 1000} s`);
      if (signal?.aborted) throw new ErrorApi("red", "Solicitud abortada en el navegador");
      throw new ErrorApi("red", "Sin conexión con la API (red, DNS o CORS)");
    } finally {
      clearTimeout(limite);
    }

    let datos = null;
    const texto = await respuesta.text();
    if (texto) {
      try {
        datos = JSON.parse(texto);
      } catch {
        throw new ErrorApi("json", `La API respondió algo que no es JSON (HTTP ${respuesta.status})`, respuesta.status);
      }
    }
    if (!respuesta.ok) {
      const detalle = typeof datos?.detail === "string" ? datos.detail : `HTTP ${respuesta.status}`;
      throw new ErrorApi("http", detalle, respuesta.status);
    }
    return { status: respuesta.status, datos };
  }

  static unirSenales(a, b) {
    if (AbortSignal.any) return AbortSignal.any([a, b]);
    const c = new AbortController();
    for (const s of [a, b]) s.addEventListener("abort", () => c.abort(), { once: true });
    return c.signal;
  }

  static exigir(condicion, mensaje) {
    if (!condicion) throw new ErrorApi("respuesta", mensaje);
  }

  static validarId(id) {
    const n = Number(id);
    if (!Number.isInteger(n) || n < 1) throw new ErrorApi("validacion", `Identificador de vehículo inválido: ${id}`);
    return n;
  }

  // =================================================================
  // Diagnóstico
  // =================================================================
  /** GET / → {"api","estado":"Online","documentacion"} */
  async estadoServicio() {
    const { datos } = await this.solicitar(RUTAS.servicio(), { sinSesion: true, timeoutMs: 8000 });
    ClienteApi.exigir(datos?.estado === "Online", "La API no reportó estado Online");
    return datos;
  }

  /** GET /salud → 200 si Amazon RDS responde, 503 si no. */
  async saludRds() {
    const { datos } = await this.solicitar(RUTAS.salud(), { sinSesion: true, timeoutMs: 8000 });
    return datos;
  }

  // =================================================================
  // Sesión (autenticación existente del backend)
  // =================================================================
  async iniciarSesion(correo, contrasena) {
    const correoLimpio = String(correo || "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correoLimpio)) throw new ErrorApi("validacion", "Correo inválido");
    if (!contrasena) throw new ErrorApi("validacion", "Escribe la contraseña");
    const { datos } = await this.solicitar(RUTAS.login(), {
      metodo: "POST", cuerpo: { correo: correoLimpio, contrasena }, sinSesion: true,
    });
    ClienteApi.exigir(typeof datos?.token === "string" && datos.token.length > 20, "La API no devolvió un token válido");
    ClienteApi.exigir(datos.usuario && typeof datos.usuario.rol === "string", "La API no devolvió el usuario");
    this.token = datos.token;
    this.usuario = datos.usuario;
    return datos.usuario;
  }

  async cerrarSesion() {
    try {
      if (this.token) await this.solicitar(RUTAS.logout(), { metodo: "POST" });
    } finally {
      this.token = null;
      this.usuario = null;
    }
  }

  // =================================================================
  // Vehículos y catálogo
  // =================================================================
  /** Unidades que la sesión puede usar: las propias (comprador) o las operables (admin). */
  async vehiculosDisponibles() {
    ClienteApi.exigir(this.conSesion, "Inicia sesión primero");
    if (this.usuario?.rol === "ADMIN") {
      const { datos } = await this.solicitar(RUTAS.unidadesAdmin());
      ClienteApi.exigir(Array.isArray(datos), "El inventario no es una lista");
      // El admin solo opera unidades sin dueño o con soporte autorizado
      return datos.filter((u) => u.activo && (!u.id_propietario || u.soporte_segundos > 0));
    }
    const { datos } = await this.solicitar(RUTAS.misVehiculos());
    ClienteApi.exigir(Array.isArray(datos), "La lista de vehículos no es válida");
    return datos;
  }

  /** GET /vehiculos/{id}/comandos → catálogo real de la unidad. */
  async catalogo(idVehiculo) {
    const id = ClienteApi.validarId(idVehiculo);
    const { datos } = await this.solicitar(RUTAS.comandos(id));
    ClienteApi.exigir(Array.isArray(datos), "El catálogo no es una lista");
    return datos.filter((c) =>
      c && Number.isInteger(c.codigo) && typeof c.nombre === "string" && c.id_vehiculo === id && c.activo === true);
  }

  /**
   * POST /vehiculos/{id}/movimientos → 201 MovimientoRespuesta.
   * Respuesta documentada: {mensaje, evento, id_vehiculo, id_comando, comando, codigo, origen, conectado, timestamp}
   */
  async enviarMovimiento(idVehiculo, codigo, { signal } = {}) {
    const id = ClienteApi.validarId(idVehiculo);
    if (!Number.isInteger(codigo) || codigo < 0 || codigo > 9999) throw new ErrorApi("validacion", `Código inválido: ${codigo}`);
    const { status, datos } = await this.solicitar(RUTAS.movimientos(id), {
      metodo: "POST", cuerpo: { codigo, origen: CONFIG.ORIGEN }, signal,
    });
    ClienteApi.exigir(status === 201, `Se esperaba HTTP 201 y llegó ${status}`);
    ClienteApi.exigir(datos?.id_vehiculo === id && datos?.codigo === codigo, "La respuesta no corresponde a la solicitud");
    return { status, ...datos };
  }
}

/**
 * Adaptador de comandos: traduce NOMBRE de comando → CÓDIGO real del catálogo y
 * lo envía con el cliente REST. En CONTROL se puede crear con el cliente REST de
 * CONTROL (cualquier objeto con enviarMovimiento(id, codigo, {signal})).
 */
export class AdaptadorComandos {
  constructor(cliente) {
    this.cliente = cliente;
    this.idVehiculo = null;
    this.codigos = new Map();
  }

  configurar(idVehiculo, catalogo) {
    this.idVehiculo = ClienteApi.validarId(idVehiculo);
    this.codigos = new Map(catalogo.map((c) => [c.nombre, c.codigo]));
  }

  limpiar() {
    this.idVehiculo = null;
    this.codigos = new Map();
  }

  tiene(nombre) {
    return this.codigos.has(nombre);
  }

  disponible() {
    return Boolean(this.cliente?.conSesion && this.idVehiculo && this.codigos.size);
  }

  async enviar(nombre, { signal } = {}) {
    const codigo = this.codigos.get(nombre);
    if (codigo === undefined) throw new ErrorApi("validacion", `${nombre} no está en el catálogo de la unidad`);
    return this.cliente.enviarMovimiento(this.idVehiculo, codigo, { signal });
  }
}
