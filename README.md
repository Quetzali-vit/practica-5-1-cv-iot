# Práctica 5.1 · Visión por computadora para IoT

Aplicación web **independiente** que detecta **21 puntos por mano** con MediaPipe Hand Landmarker,
interpreta gestos de **ambas manos** y los traduce a comandos del vehículo IoT. Valida cada
movimiento contra la **API existente en AWS** (REST) y lo confirma con el **evento WSS**.

- **No** modifica la aplicación CONTROL (práctica 4.1), ni el backend, ni RDS.
- **No** conecta el vehículo físico: la validación termina en el evento WSS.
- **No** graba ni transmite video: la imagen se procesa solo en el navegador.

| Recurso | URL |
|---|---|
| Aplicación (Vercel) | *pendiente de publicar* |
| API (Swagger) | https://quetzali-iot.duckdns.org/docs |
| WebSocket | `wss://quetzali-iot.duckdns.org/ws/vehiculos/{id}` |
| Pruebas unitarias | `/tests/index.html` |

## Arquitectura y flujo

```
Cámara ─► camera.js ─► hand-tracker.js ─► gesture-engine.js ─► command-controller.js ─► api-client.js ─► API AWS (EC2 + RDS)
 (getUserMedia)   (MediaPipe, 21 puntos)   (geometría PURA)     (filtro 250/200 ms,        (POST /movimientos)        │
                                                                 arbitraje, estados)                                   ▼
            ui.js ◄──────────────────────────── app.js (orquestador) ◄──────────── ws-client.js ◄─── evento WSS «movimiento»
```

Flujo: **Cámara → Detección de manos → Gesto → Comando → API AWS → Evento WSS**.

Distinción clave (se muestra por separado en la interfaz):

| Etapa | Qué significa |
|---|---|
| **Gesto** | El motor reconoció una postura en un fotograma |
| **Solicitud** | El gesto se mantuvo estable y el controlador pidió el comando |
| **Aceptación HTTP** | La API respondió **201**: validó y **registró** la orden en RDS |
| **Evento WSS** | La API **publicó** el movimiento a los clientes conectados |
| **Ejecución física** | **No existe en esta práctica.** Requiere el ESP32 y un watchdog propio |

## Árbol de archivos

```
practica-5-1-cv-iot/
├── index.html            Interfaz (Bootstrap 5, CSP, accesible)
├── favicon.svg
├── vercel.json           Cabeceras de seguridad para Vercel (cámara solo en este origen)
├── css/styles.css        Diseño responsivo, contraste y foco visible
├── js/
│   ├── config.js         URLs reales, tiempos, umbrales y mapa gesto→comando (sin secretos)
│   ├── camera.js         Camara: getUserMedia, metadatos y liberación de tracks
│   ├── hand-tracker.js   DetectorManos: MediaPipe en modo VIDEO, numHands 2, solo fotogramas nuevos
│   ├── gesture-engine.js Motor PURO: geometría de los 21 puntos → gesto candidato
│   ├── command-controller.js ControladorComandos: estabilidad, pérdida, arbitraje, estados (sin DOM ni red)
│   ├── api-client.js     ClienteApi (Fetch, timeout, validación) y AdaptadorComandos (nombre → código real)
│   ├── ws-client.js      ClienteWs: open/message/error/close, reconexión creciente, filtro por vehículo
│   ├── ui.js             Interfaz: pinta con textContent, dibuja puntos, conexiones y ejemplos
│   ├── mano-sintetica.js ManoSintetica: manos de 21 puntos para los ejemplos y las pruebas
│   └── app.js            AplicacionCV: conecta todos los módulos
├── tests/                Pruebas unitarias con landmarks sintéticos (67)
└── docs/
    ├── CONTRATOS.md      Contratos reales de la API (paso 1)
    ├── PRUEBAS.md        Tabla de resultados esperado/observado
    └── INTEGRACION_CONTROL.md  Guía de integración futura con CONTROL
```

Todos los módulos son **clases ES6** con una sola responsabilidad. `gesture-engine.js` es la clase
`MotorGestos` con métodos estáticos **puros** (`clasificar`, `interpretar`, `medir`) para poder
reutilizarlos en CONTROL.

## Programación orientada a objetos

Todo el código está en **clases ES6**; no hay funciones sueltas (18 clases entre la app y las pruebas).

| Clase | Archivo | Responsabilidad |
|---|---|---|
| `Camara`, `ErrorCamara` | `camera.js` | Permiso, MediaStream, metadatos y liberación de la cámara |
| `DetectorManos` | `hand-tracker.js` | MediaPipe Hand Landmarker en modo VIDEO |
| `GeometriaMano` | `gesture-engine.js` | Distancias, ángulos y normalización |
| `MotorGestos` | `gesture-engine.js` | Clasificación de gestos (métodos estáticos **puros**) |
| `ControladorComandos` | `command-controller.js` | Estados, filtro temporal y arbitraje (sin DOM ni red) |
| `ClienteApi`, `ErrorApi`, `AdaptadorComandos` | `api-client.js` | REST, errores y traducción nombre → código real |
| `ClienteWs` | `ws-client.js` | WebSocket con reconexión |
| `Interfaz` | `ui.js` | Pintar la pantalla y los ejemplos de la leyenda |
| `ManoSintetica` | `mano-sintetica.js` | Manos de 21 puntos para ejemplos y pruebas |
| `DiagnosticoEscena` | `app.js` | Avisa si la imagen está casi negra o no hay manos |
| `AplicacionCV` | `app.js` | Orquestar los módulos |
| `Pruebas`, `ManoSintetica`, `AdaptadorFalso`, `EscenarioControl`, … | `tests/` | Pruebas unitarias |

- **Encapsulamiento:** cada clase guarda su estado (`ControladorComandos.pendiente`,
  `ClienteApi.token` en memoria, campos privados `#` en `MotorGestos`, `Pruebas` y `ManoSintetica`).
- **Herencia:** `ErrorApi` y `ErrorCamara` heredan de `Error`.
- **Polimorfismo / inyección de dependencias:** `ControladorComandos` recibe cualquier objeto con
  `enviar()`: el `AdaptadorComandos` real, el `AdaptadorFalso` de las pruebas o, en el futuro, el
  cliente REST de CONTROL. El mismo código funciona con los tres.
- **Abstracción:** `AplicacionCV` solo conoce métodos como `camara.iniciar()` o
  `controlador.detener()`, no cómo los hacen.

## Dependencias y versiones (fijadas)

| Dependencia | Versión | Origen |
|---|---|---|
| `@mediapipe/tasks-vision` (HandLandmarker, FilesetResolver) | **1.2.3** | `cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3` |
| WASM de visión | 1.2.3 (mismo paquete) | `…@1.2.3/wasm` |
| Modelo `hand_landmarker.task` | float16 / 1 (oficial) | `storage.googleapis.com/mediapipe-models/…` |
| Bootstrap (solo CSS) | 5.3.3 con SRI | `cdn.jsdelivr.net/npm/bootstrap@5.3.3` |

Sin frameworks ni proceso de compilación: HTML, CSS y JavaScript ES6+ (módulos nativos).

## Los 21 puntos y la geometría

MediaPipe entrega por mano 21 puntos con `x, y` normalizados (0–1, `y` hacia abajo) y `z`
(profundidad relativa a la muñeca): **0** muñeca · **1–4** pulgar · **5–8** índice · **9–12** medio ·
**13–16** anular · **17–20** meñique. Referencia oficial:
[Hand landmarks](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker#models).

| Medida | Cálculo | Uso |
|---|---|---|
| Longitud de palma | `|0→9|` | Normaliza todo: no importa la distancia a la cámara |
| Inclinación θ | ángulo del vector `0→9` respecto a la vertical (con calibración neutra restada) | Desplazamiento (mano izquierda) |
| Flexión de un dedo | `180° − ángulo(MCP, PIP, DIP)` en 3D | Dedo extendido (≤ 60°) / doblado (≥ 72°) / dudoso |
| Pulgar | `|4→5| / palma` | Extendido (≥ 0.55) / doblado (≤ 0.42) |
| Pinza | `|4→8| / palma` | Abrir (≥ 0.85) / cerrar (≤ 0.30) la pala |

La **lateralidad** (Izquierda/Derecha) se decide por la **posición de la mano en la imagen**: con la
cámara de frente, la mano izquierda de la persona aparece a su izquierda en la vista espejo. Con dos
manos se separan por su posición relativa; con una sola, por la mitad de la imagen, con un margen
central de ±0.08 donde se conserva la etiqueta anterior para que no parpadee. Se dejó de usar la
etiqueta «Left/Right» de MediaPipe porque con algunas cámaras sale invertida: una mano derecha haciendo
«OK» se tomaba por izquierda inclinada y el carrito giraba. La calibración comprueba si la cámara ya
entrega la imagen espejada y, en ese caso, invierte la regla. La vista se espeja solo **al dibujar**,
nunca en los datos. El **score** que se muestra junto al gesto es **heurístico** (margen respecto al
umbral) y está etiquetado así.

## Tabla de gestos (umbrales ajustables en `js/config.js`)

| Mano | Gesto | Regla geométrica | Comando | Código (unidad 1) |
|---|---|---|---|---|
| Izquierda | Mano abierta, dedos arriba | ≥ 3 dedos extendidos, `|θ| ≤ 15°` | AVANZAR | 1 |
| Izquierda | Mano abierta inclinada a su izquierda | `θ ≥ 28°` | GIRAR_IZQUIERDA | 3 |
| Izquierda | Mano abierta inclinada a su derecha | `θ ≤ −28°` | GIRAR_DERECHA | 4 |
| Izquierda | Dos dedos arriba | índice y medio extendidos, anular y meñique doblados | RETROCEDER | 2 |
| Izquierda | Entre avanzar y girar | `15° < |θ| < 28°` | Zona muerta: no cambia nada | — |
| Derecha | Un dedo arriba | solo el índice extendido | SUBIR_BRAZO | 5 |
| Derecha | Dos dedos arriba | índice y medio | BAJAR_BRAZO | 6 |
| Derecha | «L» | índice extendido y pulgar separado, pinza ≥ 0.85 | ABRIR_PALA | 7 |
| Derecha | «OK» | pinza ≤ 0.30 con medio, anular y meñique extendidos | CERRAR_PALA | 8 |
| Derecha | Tres dedos arriba | índice, medio y anular | SONIDO (una vez por gesto) | 12 |
| Derecha | Pulgar arriba | puño con el pulgar extendido y `|2→4| ≤ 50°` de la vertical | ENCENDER_APAGAR (una vez por gesto) | 10 |
| **Ambas** | **Ambos puños** | — | **DETENER inmediato**; también es la postura para empezar o reanudar | 9 |

Todos los gestos se hacen **con la mano hacia arriba** (nada apunta hacia abajo). La mano derecha
abierta o en puño, y el puño izquierdo solo, son posturas neutras: no ordenan nada.
La mano izquierda **tolera un dedo dudoso** (con 3 de 4 dedos extendidos ya cuenta como abierta),
porque al inclinarla MediaPipe a veces ve un dedo a medias.

La leyenda de la app **dibuja cada gesto** con los 21 puntos (columna «Ejemplo»), generado con el
mismo modelo de mano que usan las pruebas; una prueba comprueba que el motor reconoce cada dibujo
como su propio comando.

Histéresis: para **salir** de una zona se piden 8° más que para **entrar**. Los códigos se leen del
catálogo real de la unidad elegida; si un comando no existe, su gesto queda deshabilitado.

## Control seguro

| Regla | Valor inicial |
|---|---|
| Inicio | **DESARMADO** y luego **LOCAL** (simulación): interpreta pero no envía |
| Suavizado | la decisión es la **mayoría de los últimos 150 ms**: un fotograma dudoso suelto no reinicia nada |
| Confirmación de gesto | estable **250 ms** |
| Pérdida de seguimiento, gesto ambiguo o conflicto izquierda+derecha | **200 ms** → DETENER |
| Ambos puños, botón DETENER o tecla `Esc` | DETENER **inmediato** |
| Movimientos | **uno solo activo**; cambio de dirección = DETENER y luego el nuevo |
| Envío | solo en **transiciones estables**, nunca por fotograma; sin duplicados |
| Tras STOP de seguridad o al armar | exige **ambos puños** (postura neutra) antes de mover; no se reanuda solo |
| Respuestas tardías tras un STOP | se ignoran |
| Cerrar cámara, ocultar la página, error HTTP/WSS o desconexión | desarma y pide STOP si hay canal; exige **rearme manual** |
| Reconexión WSS | 1 s, 2 s, 4 s… hasta 15 s, máximo 8 intentos; **no** reenvía comandos |
| Sin manos 2.5 s | Aviso en pantalla; si el brillo medio es < 35/255 pide revisar la tapa o la tecla de la cámara |

Estados: `DESARMADO`, `LOCAL`, `ARMADO`, `ENVIANDO`, `ERROR`. Los indicadores de **Cámara, API AWS,
RDS y WSS** se muestran por separado y son reales (RDS = `GET /salud`; si no se puede consultar,
dice «Sin verificar»). El envío solo se habilita con sesión, vehículo de prueba, catálogo, API y WSS
disponibles, cámara activa y calibración.

## Instalación y uso local

1. Clona el repositorio y ábrelo en VS Code.
2. Sirve la carpeta en **localhost** (la cámara exige contexto seguro):
   - Live Server: clic derecho en `index.html` → *Open with Live Server* (puerto 5500), o
   - `py -m http.server 5500 --bind 127.0.0.1`
3. Abre `http://127.0.0.1:5500` y permite la cámara.
4. **Iniciar cámara** → **Calibrar** (3 s mano izquierda, 3 s mano derecha) → prueba los gestos en
   modo local.
5. Inicia sesión con la cuenta del **dueño de la unidad de prueba** y elige la unidad 1. **El ESP32 debe estar
   apagado**: la práctica no conecta el vehículo.
6. Abre el WSS en Postman (*New → WebSocket*) con `wss://quetzali-iot.duckdns.org/ws/vehiculos/1`.
7. **Habilitar envío**, muestra una postura neutra y haz los gestos.

> Para que el navegador pueda llamar a la API desde `127.0.0.1:5500` o desde Vercel, el origen debe
> estar en `CORS_ORIGINS` del servidor (ver `docs/CONTRATOS.md`, bloqueo 1).

## Pruebas

- **Unitarias:** abre `/tests/index.html` (local o en Vercel). 67 pruebas de geometría con
  landmarks sintéticos, controlador con reloj simulado y validación de mensajes. Resultado actual:
  **67/67**.
- **Funcionales:** tabla en [`docs/PRUEBAS.md`](docs/PRUEBAS.md) (A–E), con evidencia por prueba.

## Despliegue en Vercel

1. Vercel → **Add New → Project** → importa este repositorio de GitHub.
2. Framework Preset: **Other**. Build Command: vacío. Output Directory: vacío (raíz).
3. **Deploy**. Abre la URL `https://…vercel.app`, autoriza la cámara y comprueba en la consola que
   el modelo cargó.
4. Agrega esa URL a `CORS_ORIGINS` del backend y reinicia la API.
5. Verifica desde la URL publicada: REST, WSS, gestos, STOP, estados y consola.

## Checklist de seguridad

- [x] HTTPS para la página y la API; **WSS** para eventos; sin contenido mixto.
- [x] CORS del origen autorizado en el backend; **CORS no se usa como autenticación**.
- [x] Autenticación existente (`POST /auth/login`, Bearer). El token vive **solo en memoria**.
- [x] Sin claves AWS, RDS, contraseñas ni tokens en el código o el repositorio (`.gitignore`).
- [x] Sin acceso directo a MySQL; sin enviar imágenes; video nunca sale del navegador.
- [x] `textContent` para todo dato remoto; nunca `innerHTML`.
- [x] Content-Security-Policy restringida a la API, jsDelivr y el modelo oficial.
- [x] `Permissions-Policy`: cámara solo en este origen (Vercel).
- [x] IDs de vehículo y códigos validados antes de llamar a la red.
- [x] No se habilita el envío si la API o el WSS no están disponibles.
- [x] Si la unidad tiene ESP32 (unidad 1), habilitar el envío exige confirmar que está **apagado**.

## Integración futura con CONTROL

Ver [`docs/INTEGRACION_CONTROL.md`](docs/INTEGRACION_CONTROL.md).

---
Desarrollado por **Quetzali Vite Cruz** · Implementación de soluciones IoT · TecNM campus Pachuca · 2026.
Detección de manos: MediaPipe Hand Landmarker (Google, Apache 2.0).
