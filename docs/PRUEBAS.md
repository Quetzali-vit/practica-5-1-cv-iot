# Plan y resultados de pruebas

Regla: **solo se marca «Aprobada» lo que se ejecutó y se observó.** Lo que requiere cámara real,
WSS externo (Postman) o la URL de Vercel queda «Pendiente» hasta que se haga y se capture.

## Pruebas unitarias (landmarks sintéticos) — `tests/index.html`

Ejecutadas en el navegador (Chromium) sobre `http://127.0.0.1:5500/tests/index.html`:
**67/67 aprobadas**. Cubren:

| Grupo | Qué se comprueba |
|---|---|
| Motor de gestos (32) | Normalización por palma (3 escalas), ángulo 0→9, pinza 4–8, relación de aspecto 16:9, los 4 desplazamientos, puño, zona muerta, histéresis (entrar/permanecer), calibración neutra, umbrales ajustables, los 5 mecanismos, índice horizontal ambiguo, dedo a medio doblar, datos inválidos (20 puntos), **mano invertida (espejo)**, forma de la otra mano, lateralidad independiente de la posición, manos duplicadas, función pura, pulgar arriba, puño con pulgar de lado, **cada dibujo de la leyenda se reconoce como su comando** |
| Controlador (23) | Estados DESARMADO→LOCAL→ARMADO, simulación sin red, estabilidad 250 ms, sin ráfagas (1 envío en 2 s), rearme con postura neutra, pérdida 200 ms → DETENER, ambiguo → DETENER, ambos puños inmediato, conflicto → DETENER, cambio de dirección (DETENER y nuevo), no reanuda tras STOP, zona muerta, acción puntual única, **respuesta tardía ignorada**, error HTTP → ERROR + STOP, desarmar/apagar con STOP, DETENER sin ráfaga, detección congelada, **suavizado: un fotograma dudoso o de otro gesto no detiene ni cambia la orden** |
| Lateralidad (6) | Dos manos se separan por posición, cerca del centro también, una mano por su mitad de imagen, margen central sin parpadeo, calibración invertida, sin manos |
| Clientes WSS/REST (6) | Filtro por vehículo, JSON inválido o tipo desconocido descartado, campos mal tipados no se inventan, ID inválido rechazado, adaptador usa el código real del catálogo y rechaza comandos inexistentes |

## Pruebas funcionales obligatorias (12.1 – 12.5)

| # | Prueba | Esperado | Observado | Estado | Evidencia |
|---|---|---|---|---|---|
| A | Modo local, ambas manos | 21 puntos por mano, etiquetas Izquierda/Derecha correctas con la vista espejo | | Pendiente | Captura 2 |
| B1 | AVANZAR (izq. abierta, dedos arriba) | Solicitud → HTTP 201 → evento WSS `movimiento` código 1 en la app y en Postman | | Pendiente | Captura 3/4 |
| B2 | GIRAR_IZQUIERDA | código 3 | | Pendiente | |
| B3 | GIRAR_DERECHA | código 4 | | Pendiente | |
| B4 | RETROCEDER (izq. dos dedos) | código 2 | | Pendiente | |
| B5 | SUBIR_BRAZO (der. un dedo) | código 5 | | Pendiente | |
| B6 | BAJAR_BRAZO (der. dos dedos) | código 6 | | Pendiente | |
| B7 | ABRIR_PALA («L») | código 7 | | Pendiente | |
| B8 | CERRAR_PALA («OK») | código 8 | | Pendiente | |
| B9 | SONIDO (der. tres dedos) | código 12, una sola vez | | Pendiente | |
| B9b | ENCENDER_APAGAR (pulgar arriba) | código 10, una sola vez | | Pendiente | |
| B10 | DETENER (ambos puños y botón) | código 9 | | Pendiente | |
| C1 | Cambio de dirección | DETENER y después el nuevo comando; sin ráfagas | | Pendiente | Captura 5 |
| C2 | Se pierde una mano con movimiento | DETENER a los ~200 ms | | Pendiente | |
| C3 | Cerrar cámara con movimiento | DETENER y estado DESARMADO | | Pendiente | |
| D1 | Desconexión WSS (desactivar red) | Desarme, ERROR, sin reenvío; rearme manual | | Pendiente | Captura 5 |
| D2 | Error HTTP (p. ej. sesión cerrada en otra pestaña) | ERROR, intento de STOP, rearme manual | | Pendiente | |
| D3 | Sin red | No se afirma STOP remoto («STOP no confirmado») | | Pendiente | |
| E | Escritorio y móvil, permisos, HTTPS Vercel | Diseño correcto, cámara permitida, sin contenido mixto | Diseño móvil 375 px sin desborde y escritorio comprobados en local | Parcial | Captura 2/7 |

## Comprobaciones ya hechas en local (127.0.0.1:5500)

- La página carga sus módulos ES6 sin errores.
- MediaPipe Hand Landmarker 1.2.3 (WASM + modelo float16) se inicializa con la política de
  seguridad (CSP) activa, con delegado GPU.
- Si se deniega la cámara, la app muestra «Permiso de cámara denegado…» y no se rompe.
- Mientras la API no autorice el origen local (CORS), los indicadores muestran «No disponible» y
  «Sin verificar»: no se simula éxito.
