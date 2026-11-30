// Interfaz: SOLO pinta. No decide nada del control ni habla con la red.
// Todo texto que viene del servidor se escribe con textContent (nunca innerHTML).

import { CONFIG } from "./config.js";
import { ManoSintetica } from "./mano-sintetica.js";

/**
 * Tabla de gestos de la leyenda. «ejemplo» describe la mano que se dibuja:
 * forma (atajo de ManoSintetica), lado e inclinación en grados.
 */
export const LEYENDA = Object.freeze([
  { mano: "izq", texto: "Izquierda", gesto: "Mano abierta, dedos hacia arriba", comando: "AVANZAR",
    ejemplo: [{ forma: "abierta", lado: "Izquierda", inclinacion: 0 }] },
  { mano: "izq", texto: "Izquierda", gesto: "Mano abierta inclinada a tu izquierda (≥35°)", comando: "GIRAR_IZQUIERDA",
    ejemplo: [{ forma: "abierta", lado: "Izquierda", inclinacion: 45 }] },
  { mano: "izq", texto: "Izquierda", gesto: "Mano abierta inclinada a tu derecha (≥35°)", comando: "GIRAR_DERECHA",
    ejemplo: [{ forma: "abierta", lado: "Izquierda", inclinacion: -45 }] },
  { mano: "izq", texto: "Izquierda", gesto: "Mano abierta, dedos hacia abajo (≥145°)", comando: "RETROCEDER",
    ejemplo: [{ forma: "abierta", lado: "Izquierda", inclinacion: 180 }] },
  { mano: "izq", texto: "Izquierda", gesto: "Puño", comando: null,
    ejemplo: [{ forma: "puno", lado: "Izquierda" }] },
  { mano: "der", texto: "Derecha", gesto: "Solo índice hacia arriba", comando: "SUBIR_BRAZO",
    ejemplo: [{ forma: "indice", lado: "Derecha" }] },
  { mano: "der", texto: "Derecha", gesto: "Solo índice hacia abajo", comando: "BAJAR_BRAZO",
    ejemplo: [{ forma: "indice", lado: "Derecha", inclinacion: 180 }] },
  { mano: "der", texto: "Derecha", gesto: "«L»: pulgar e índice separados", comando: "ABRIR_PALA",
    ejemplo: [{ forma: "ele", lado: "Derecha" }] },
  { mano: "der", texto: "Derecha", gesto: "«OK»: pulgar toca índice", comando: "CERRAR_PALA",
    ejemplo: [{ forma: "ok", lado: "Derecha" }] },
  { mano: "der", texto: "Derecha", gesto: "«V»: índice y medio", comando: "SONIDO",
    ejemplo: [{ forma: "ve", lado: "Derecha" }] },
  { mano: "der", texto: "Derecha", gesto: "Pulgar arriba (puño con el pulgar hacia arriba)", comando: "ENCENDER_APAGAR",
    ejemplo: [{ forma: "pulgarArriba", lado: "Derecha" }] },
  { mano: "der", texto: "Derecha", gesto: "Mano abierta o puño", comando: null,
    ejemplo: [{ forma: "abierta", lado: "Derecha" }] },
  { mano: "ambas", texto: "Ambas", gesto: "Ambos puños", comando: "DETENER",
    ejemplo: [{ forma: "puno", lado: "Izquierda" }, { forma: "puno", lado: "Derecha" }] },
]);

const COLOR = { Izquierda: "#38bdf8", Derecha: "#f472b6" };

export class Interfaz {
  /** Busca un elemento por id (atajo de document.getElementById). */
  static porId(id) {
    return document.getElementById(id);
  }

  constructor() {
    this.el = {
      escenario: Interfaz.porId("escenario"), video: Interfaz.porId("video"), lienzo: Interfaz.porId("lienzo"),
      avisoCalibracion: Interfaz.porId("aviso-calibracion"),
      btnCamara: Interfaz.porId("btn-camara"), btnCerrarCamara: Interfaz.porId("btn-cerrar-camara"), btnCalibrar: Interfaz.porId("btn-calibrar"),
      swEnvio: Interfaz.porId("sw-envio"), btnDetener: Interfaz.porId("btn-detener"), motivoArmado: Interfaz.porId("motivo-armado"),
      formLogin: Interfaz.porId("form-login"), correo: Interfaz.porId("correo"), contrasena: Interfaz.porId("contrasena"),
      btnLogin: Interfaz.porId("btn-login"), btnLogout: Interfaz.porId("btn-logout"), usuarioActual: Interfaz.porId("usuario-actual"),
      selVehiculo: Interfaz.porId("sel-vehiculo"), infoCatalogo: Interfaz.porId("info-catalogo"),
      gestoIzq: Interfaz.porId("gesto-izq"), gestoDer: Interfaz.porId("gesto-der"), decision: Interfaz.porId("decision"),
      comandoSolicitado: Interfaz.porId("comando-solicitado"), aceptacionHttp: Interfaz.porId("aceptacion-http"), eventoWss: Interfaz.porId("evento-wss"),
      tablaLeyenda: Interfaz.porId("tabla-leyenda"), consola: Interfaz.porId("consola"), btnLimpiar: Interfaz.porId("btn-limpiar"),
    };
    this.ctx = this.el.lienzo.getContext("2d");
    this.el.escenario.classList.toggle("espejo", CONFIG.VISTA_ESPEJO);
  }

  // ----------------------------------------------------------------
  // Indicadores
  // ----------------------------------------------------------------
  /** @param {"camara"|"api"|"rds"|"wss"|"control"} nombre @param {"ok"|"alerta"|"error"|"apagado"} nivel */
  indicador(nombre, nivel, texto) {
    const punto = document.querySelector(`[data-indicador="${nombre}"]`);
    if (punto) punto.dataset.nivel = nivel;
    const etiqueta = Interfaz.porId(`ind-${nombre}`);
    if (etiqueta) etiqueta.textContent = texto;
  }

  // ----------------------------------------------------------------
  // Estado del gesto y del comando
  // ----------------------------------------------------------------
  gestos(lectura) {
    const describir = (g) => {
      if (!g) return "Sin detectar";
      const partes = [g.gesto];
      if (g.comando) partes.push(`→ ${g.comando}`);
      if (g.detalle) partes.push(`(${g.detalle})`);
      if (g.comando) partes.push(`· score heurístico ${g.score}`);
      return partes.join(" ");
    };
    this.texto(this.el.gestoIzq, describir(lectura?.Izquierda), lectura?.Izquierda?.ambiguo ? "alerta" : "");
    this.texto(this.el.gestoDer, describir(lectura?.Derecha), lectura?.Derecha?.ambiguo ? "alerta" : "");
  }

  decision(texto, nivel = "") {
    this.texto(this.el.decision, texto, nivel);
  }

  comandoSolicitado(texto, nivel = "") {
    this.texto(this.el.comandoSolicitado, texto, nivel);
  }

  aceptacion(texto, nivel = "") {
    this.texto(this.el.aceptacionHttp, texto, nivel);
  }

  eventoWss(texto, nivel = "") {
    this.texto(this.el.eventoWss, texto, nivel);
  }

  texto(elemento, texto, nivel = "") {
    elemento.textContent = texto;
    if (nivel) elemento.dataset.nivel = nivel;
    else delete elemento.dataset.nivel;
  }

  // ----------------------------------------------------------------
  // Consola acotada con hora
  // ----------------------------------------------------------------
  log(mensaje, nivel = "") {
    const li = document.createElement("li");
    if (nivel) li.className = nivel;
    const hora = document.createElement("time");
    const ahora = new Date();
    hora.dateTime = ahora.toISOString();
    hora.textContent = ahora.toLocaleTimeString("es-MX", { hour12: false }) + "." + String(ahora.getMilliseconds()).padStart(3, "0");
    li.append(hora, document.createTextNode(mensaje));
    this.el.consola.append(li);
    while (this.el.consola.children.length > CONFIG.CONSOLA_MAX_LINEAS) this.el.consola.firstElementChild.remove();
    this.el.consola.scrollTop = this.el.consola.scrollHeight;
  }

  limpiarConsola() {
    this.el.consola.replaceChildren();
  }

  // ----------------------------------------------------------------
  // Sesión, vehículos y leyenda
  // ----------------------------------------------------------------
  sesion(usuario) {
    const con = Boolean(usuario);
    this.el.btnLogin.hidden = con;
    this.el.btnLogout.hidden = !con;
    this.el.correo.disabled = con;
    this.el.contrasena.disabled = con;
    this.el.usuarioActual.textContent = con ? `${usuario.nombre} · ${usuario.rol}` : "Sin sesión";
    if (!con) this.vehiculos([], null);
  }

  vehiculos(lista, seleccionado) {
    const sel = this.el.selVehiculo;
    sel.replaceChildren();
    if (!lista.length) {
      sel.append(new Option("Sin vehículos disponibles para esta sesión", ""));
      sel.disabled = true;
      return;
    }
    sel.append(new Option("Elige un vehículo…", ""));
    for (const v of lista) {
      const hardware = CONFIG.VEHICULOS_CON_HARDWARE.includes(v.id_vehiculo) ? " · tiene ESP32 (mantenlo apagado)" : "";
      const opcion = new Option(`${v.id_vehiculo} · ${v.nombre}${v.modelo ? " · " + v.modelo : ""}${hardware}`, String(v.id_vehiculo));
      sel.append(opcion);
    }
    sel.disabled = false;
    sel.value = seleccionado ? String(seleccionado) : "";
  }

  catalogo(texto, nivel = "") {
    this.texto(this.el.infoCatalogo, texto, nivel);
  }

  leyenda(codigosPorNombre = new Map()) {
    const filas = LEYENDA.map((fila) => {
      const tr = document.createElement("tr");
      const enCatalogo = fila.comando === null || codigosPorNombre.has(fila.comando);
      if (!enCatalogo) tr.className = "no-catalogo";
      const celda = (texto, clase = "") => {
        const td = document.createElement("td");
        td.textContent = texto;
        if (clase) td.className = clase;
        return td;
      };
      const dibujo = document.createElement("td");
      dibujo.className = "celda-ejemplo";
      dibujo.append(Interfaz.dibujarEjemplo(fila));
      tr.append(
        dibujo,
        celda(fila.texto, `mano-${fila.mano}`),
        celda(fila.gesto),
        celda(fila.comando ?? "Neutra (sin comando)"),
        celda(fila.comando === null ? "—" : codigosPorNombre.has(fila.comando)
          ? String(codigosPorNombre.get(fila.comando)) : (codigosPorNombre.size ? "No está en el catálogo" : "?")),
      );
      return tr;
    });
    this.el.tablaLeyenda.replaceChildren(...filas);
  }

  /**
   * Dibuja la mano de ejemplo de una fila de la leyenda (21 puntos y conexiones),
   * vista como en el espejo de la cámara: la mano izquierda queda a tu izquierda.
   */
  static dibujarEjemplo(fila) {
    const lado = 84;
    const lienzo = document.createElement("canvas");
    lienzo.width = lado * 2; // nitidez en pantallas de alta densidad
    lienzo.height = lado * 2;
    lienzo.style.width = `${lado}px`;
    lienzo.style.height = `${lado}px`;
    lienzo.setAttribute("role", "img");
    lienzo.setAttribute("aria-label", `Ejemplo: ${fila.texto}, ${fila.gesto}`);
    const ctx = lienzo.getContext("2d");

    // En la imagen cruda de la cámara la mano izquierda de la persona sale a la derecha
    const manos = fila.ejemplo.map((e) => ({
      lado: e.lado,
      puntos: ManoSintetica[e.forma]({
        inclinacion: e.inclinacion ?? 0,
        espejo: e.lado === "Izquierda",
        centro: { x: fila.ejemplo.length > 1 ? (e.lado === "Izquierda" ? 0.72 : 0.28) : 0.5, y: 0.5 },
      }).map((p) => ({ x: CONFIG.VISTA_ESPEJO ? 1 - p.x : p.x, y: p.y })),
    }));

    // Encajar todas las manos en el lienzo conservando proporciones
    const todos = manos.flatMap((m) => m.puntos);
    const minX = Math.min(...todos.map((p) => p.x));
    const maxX = Math.max(...todos.map((p) => p.x));
    const minY = Math.min(...todos.map((p) => p.y));
    const maxY = Math.max(...todos.map((p) => p.y));
    const margen = 14;
    const escala = (lienzo.width - margen * 2) / Math.max(maxX - minX, maxY - minY);
    const dx = (lienzo.width - (maxX - minX) * escala) / 2;
    const dy = (lienzo.height - (maxY - minY) * escala) / 2;
    const px = (p) => ({ x: dx + (p.x - minX) * escala, y: dy + (p.y - minY) * escala });

    ctx.fillStyle = "#070c17";
    ctx.fillRect(0, 0, lienzo.width, lienzo.height);
    for (const mano of manos) {
      const pts = mano.puntos.map(px);
      ctx.strokeStyle = COLOR[mano.lado];
      ctx.lineWidth = 4;
      ctx.lineCap = "round";
      ctx.beginPath();
      for (const [a, b] of ManoSintetica.CONEXIONES) {
        ctx.moveTo(pts[a].x, pts[a].y);
        ctx.lineTo(pts[b].x, pts[b].y);
      }
      ctx.stroke();
      pts.forEach((p, i) => {
        ctx.beginPath();
        ctx.fillStyle = i === 0 || i === 9 ? "#fde047" : "#ffffff";
        ctx.arc(p.x, p.y, i === 0 ? 5 : 3.2, 0, Math.PI * 2);
        ctx.fill();
      });
    }
    return lienzo;
  }

  // ----------------------------------------------------------------
  // Controles
  // ----------------------------------------------------------------
  controles({ camaraActiva, calibrando, estadoControl }) {
    this.el.escenario.classList.toggle("activa", camaraActiva);
    this.el.btnCamara.disabled = camaraActiva;
    this.el.btnCerrarCamara.disabled = !camaraActiva;
    this.el.btnCalibrar.disabled = !camaraActiva || calibrando || estadoControl === "ARMADO" || estadoControl === "ENVIANDO";
    this.el.swEnvio.disabled = !camaraActiva || calibrando;
    this.el.swEnvio.checked = estadoControl === "ARMADO" || estadoControl === "ENVIANDO";
  }

  motivoArmado(texto) {
    this.el.motivoArmado.textContent = texto;
  }

  avisoCalibracion(texto) {
    if ((this.el.avisoCalibracion.textContent || "") === (texto || "") && this.el.avisoCalibracion.hidden === !texto) return;
    this.el.avisoCalibracion.hidden = !texto;
    this.el.avisoCalibracion.textContent = texto || "";
  }

  // ----------------------------------------------------------------
  // Dibujo de los 21 puntos por mano
  // ----------------------------------------------------------------
  ajustarLienzo(ancho, alto) {
    this.el.lienzo.width = ancho;
    this.el.lienzo.height = alto;
  }

  limpiarLienzo() {
    this.ctx.clearRect(0, 0, this.el.lienzo.width, this.el.lienzo.height);
  }

  /**
   * @param {Array<{landmarks, lado}>} manos
   * @param {Array<[number, number]>} conexiones
   * @param {object} interpretacion salida de MotorGestos.interpretar (para la etiqueta)
   */
  dibujar(manos, conexiones, interpretacion) {
    const { ctx } = this;
    const w = this.el.lienzo.width;
    const h = this.el.lienzo.height;
    ctx.clearRect(0, 0, w, h);
    // El video se ve espejado; los puntos se espejan aquí para que coincidan.
    // La lateralidad NO cambia: viene de MediaPipe, no de la posición en pantalla.
    const px = (p) => ({ x: (CONFIG.VISTA_ESPEJO ? 1 - p.x : p.x) * w, y: p.y * h });
    const grosor = Math.max(2, w / 320);

    for (const mano of manos) {
      const color = COLOR[mano.lado] || "#ffffff";
      const pts = mano.landmarks.map(px);
      ctx.strokeStyle = color;
      ctx.lineWidth = grosor;
      ctx.beginPath();
      for (const [a, b] of conexiones) {
        ctx.moveTo(pts[a].x, pts[a].y);
        ctx.lineTo(pts[b].x, pts[b].y);
      }
      ctx.stroke();
      pts.forEach((p, i) => {
        ctx.beginPath();
        ctx.fillStyle = i === 0 || i === 9 ? "#fde047" : "#ffffff";
        ctx.arc(p.x, p.y, grosor * (i === 0 ? 2.2 : 1.5), 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = color;
        ctx.lineWidth = 1;
        ctx.stroke();
      });
      // Vector 0→9 (inclinación) resaltado
      ctx.strokeStyle = "#fde047";
      ctx.lineWidth = grosor;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      ctx.lineTo(pts[9].x, pts[9].y);
      ctx.stroke();

      const g = interpretacion?.[mano.lado];
      const etiqueta = `${mano.lado}${g ? " · " + g.gesto : ""}`;
      const fuente = Math.max(14, w / 45);
      ctx.font = `600 ${fuente}px system-ui, sans-serif`;
      const ancho = ctx.measureText(etiqueta).width + 12;
      const x = Math.min(Math.max(pts[0].x - ancho / 2, 4), w - ancho - 4);
      const y = Math.min(pts[0].y + fuente * 1.6, h - 6);
      ctx.fillStyle = "rgba(11,18,32,.82)";
      ctx.fillRect(x, y - fuente, ancho, fuente * 1.35);
      ctx.fillStyle = color;
      ctx.fillText(etiqueta, x + 6, y);
    }
  }
}
