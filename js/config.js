// Configuración pública de la práctica 5.1 (visión por computadora para IoT).
//
// Aquí NO va ningún secreto: ni claves de AWS, ni de RDS, ni contraseñas, ni
// tokens. La sesión se obtiene en tiempo de ejecución con POST /auth/login y el
// token vive solo en memoria mientras la pestaña está abierta.
//
// Todos los umbrales de gestos son AJUSTABLES: los valores de abajo son los
// iniciales que pide la práctica (250 ms de estabilidad, 200 ms de pérdida).

export const CONFIG = Object.freeze({
  // ----- Contratos reales del backend (Swagger: /docs) -----
  API_BASE_URL: "https://quetzali-iot.duckdns.org",
  WS_BASE_URL: "wss://quetzali-iot.duckdns.org",
  SWAGGER_URL: "https://quetzali-iot.duckdns.org/docs",

  // Unidad de prueba por defecto (unidad 1, del cliente 2). Se puede elegir
  // otra después de iniciar sesión.
  VEHICULO_POR_DEFECTO: 1,
  // Unidades que tienen un ESP32 real. La práctica NO conecta el vehículo: el
  // ESP32 debe estar APAGADO. Al habilitar el envío se pide confirmarlo.
  VEHICULOS_CON_HARDWARE: Object.freeze([1]),

  // Se guarda en historial_comandos como «origen» (patrón ^[A-Za-z0-9_-]+$)
  ORIGEN: "WEB-CV",

  // ----- MediaPipe Hand Landmarker (versiones fijadas) -----
  MEDIAPIPE_VERSION: "1.2.3",
  MEDIAPIPE_BUNDLE: "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3/vision_bundle.mjs",
  MEDIAPIPE_WASM: "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3/wasm",
  MEDIAPIPE_MODELO:
    "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
  NUM_MANOS: 2,
  // MediaPipe 1.2.3 entrega Left/Right como la mano REAL de la persona cuando
  // la imagen NO está espejada. La calibración lo comprueba; si tu cámara ya
  // entrega la imagen espejada, la calibración lo invierte sola.
  INVERTIR_LATERALIDAD: false,
  // Vista tipo espejo (como selfie) para que mover la mano a la izquierda se vea
  // a la izquierda. Solo afecta al dibujo, NUNCA a la lateralidad.
  VISTA_ESPEJO: true,
  FPS_MAX_INFERENCIA: 30,

  // ----- Tiempos del control seguro (ms, ajustables) -----
  ESTABLE_MS: 250,        // un gesto debe mantenerse este tiempo para contar
  SUAVIZADO_MS: 150,      // la decisión es la MAYORÍA de los últimos 150 ms (quita parpadeos)
  PERDIDA_MS: 200,        // sin manos / ambiguo / conflicto este tiempo => DETENER
  DETENER_MIN_MS: 300,    // evita ráfagas de DETENER manual
  HTTP_TIMEOUT_MS: 6000,
  SALUD_INTERVALO_MS: 15000,

  // ----- WebSocket -----
  WS_PING_MS: 25000,                // el servidor responde "pong" al texto "ping"
  WS_RECONEXION_BASE_MS: 1000,      // espera creciente: 1 s, 2 s, 4 s, 8 s…
  WS_RECONEXION_MAX_MS: 15000,
  WS_RECONEXION_MAX_INTENTOS: 8,
  CORRELACION_MS: 15000,            // ventana para relacionar solicitud HTTP con evento WSS

  CONSOLA_MAX_LINEAS: 80,

  // Ayuda en pantalla cuando no se detectan manos
  AVISO_SIN_MANOS_MS: 2500,   // tiempo sin manos antes de mostrar el aviso
  BRILLO_MINIMO: 35,          // 0–255: por debajo, la imagen se considera «casi negra»
});

// Umbrales geométricos del motor de gestos (ver README, «Tabla de gestos»).
export const UMBRALES = Object.freeze({
  // Dedo extendido / doblado según la flexión en la articulación PIP (grados)
  flexionExtendido: 60,
  flexionDoblado: 72,
  // Pulgar: distancia 4–5 / longitud de palma (0–9)
  pulgarExtendido: 0.55,
  pulgarDoblado: 0.42,
  // Mano izquierda: inclinación del vector 0→9 respecto a la vertical (grados)
  inclinacionAvance: 15,      // |θ| ≤ 15 => AVANZAR
  inclinacionGiro: 28,        // θ ≥ 28 => GIRAR_IZQUIERDA, θ ≤ -28 => GIRAR_DERECHA
  histeresis: 8,              // grados extra para SALIR de la zona actual
  // Mano derecha
  pinzaAbierta: 0.85,         // distancia 4–8 / palma ≥ 0.85 => ABRIR_PALA
  pinzaCerrada: 0.3,          // distancia 4–8 / palma ≤ 0.30 => CERRAR_PALA
  pulgarVertical: 50,         // pulgar (2→4) a ≤ 50° de la vertical con puño => ENCENDER_APAGAR
});

// Gesto → nombre del comando en el catálogo real (GET /vehiculos/{id}/comandos).
// El código numérico NO se escribe aquí: se toma del catálogo de la unidad.
export const GESTO_A_COMANDO = Object.freeze({
  AVANZAR: "AVANZAR",
  RETROCEDER: "RETROCEDER",
  GIRAR_IZQUIERDA: "GIRAR_IZQUIERDA",
  GIRAR_DERECHA: "GIRAR_DERECHA",
  SUBIR_BRAZO: "SUBIR_BRAZO",
  BAJAR_BRAZO: "BAJAR_BRAZO",
  ABRIR_PALA: "ABRIR_PALA",
  CERRAR_PALA: "CERRAR_PALA",
  SONIDO: "SONIDO",
  ENCENDER_APAGAR: "ENCENDER_APAGAR",
  DETENER: "DETENER",
});

// Nombre que se muestra en pantalla. ABRIR_PALA / CERRAR_PALA siguen siendo los
// nombres del catálogo de la API; en la interfaz se llaman cabina derecha / izquierda.
const NOMBRES_VISIBLES = Object.freeze({
  ABRIR_PALA: "CABINA DERECHA",
  CERRAR_PALA: "CABINA IZQUIERDA",
});

/** Nombre del comando para mostrar (el nombre real del catálogo no cambia). */
export function nombreVisible(nombre) {
  return NOMBRES_VISIBLES[nombre] ?? nombre;
}

// Rutas reales de la API (Swagger /openapi.json). No inventar otras.
export const RUTAS = Object.freeze({
  servicio: () => "/",
  salud: () => "/salud",
  login: () => "/auth/login",
  logout: () => "/auth/logout",
  yo: () => "/auth/yo",
  misVehiculos: () => "/mis-vehiculos",
  unidadesAdmin: () => "/admin/unidades",
  comandos: (id) => `/vehiculos/${id}/comandos`,
  movimientos: (id) => `/vehiculos/${id}/movimientos`,
  websocket: (id) => `/ws/vehiculos/${id}`,
});
