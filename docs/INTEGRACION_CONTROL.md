# Guía de integración futura con CONTROL

En esta práctica **CONTROL no se modifica** (repositorio
[control-iot-vehiculo](https://github.com/Quetzali-vit/control-iot-vehiculo)). Esta guía explica cómo
se incorporará el módulo de visión después, **sin duplicar contratos ni lógica**.

## Qué se reutiliza tal cual

| Módulo | Depende de | Se copia a CONTROL |
|---|---|---|
| `js/gesture-engine.js` | Solo `config.js` (umbrales y nombres de comando) | Sí, sin cambios |
| `js/command-controller.js` | Solo `config.js` | Sí, sin cambios |
| `js/hand-tracker.js` | MediaPipe (CDN fijado) | Sí, sin cambios |
| `js/camera.js` | API del navegador | Sí, sin cambios |
| `js/api-client.js` | **No se copia**: CONTROL ya tiene su cliente REST (`assets/js/api/servicios.js`) | Solo `AdaptadorComandos` |
| `js/ws-client.js` | **No se copia**: CONTROL ya tiene su conexión WSS | No |
| `js/ui.js`, `js/app.js` | DOM de esta práctica | No: CONTROL tiene su propia interfaz |

El motor de gestos es la clase `MotorGestos`, con métodos estáticos **puros**:
`MotorGestos.clasificar(landmarks, lado, {umbrales, calibracion, previo, aspecto})` → gesto candidato.
El controlador no toca el DOM ni la red: expone `iniciar()`, `armar()`, `desarmar()`, `detener()`,
`actualizar(lectura, t)` y `vigilar(t)`, y recibe un **adaptador** con `enviar(comando, {signal})`.

## Adaptador con el cliente REST de CONTROL

CONTROL ya envía movimientos con `servicios.ejecutarMovimiento(codigo, _, { signal })` sobre el
vehículo seleccionado. Basta un objeto con la forma que espera `AdaptadorComandos`:

```js
import { servicios } from "./api/servicios.js";
import { vehiculoActual } from "./estado/contexto.js";
import { AdaptadorComandos } from "./cv/api-client.js";      // solo la clase del adaptador
import { ControladorComandos } from "./cv/command-controller.js";

const clienteControl = {
  conSesion: true, // CONTROL ya exige sesión antes de mostrar el joystick
  async enviarMovimiento(_id, codigo, { signal } = {}) {
    const { status, datos } = await servicios.ejecutarMovimiento(codigo, null, { signal });
    return { status, ...datos };
  },
};
const adaptador = new AdaptadorComandos(clienteControl);
adaptador.configurar(vehiculoActual(), await servicios.comandos()); // mismo catálogo que el joystick

const controladorCV = new ControladorComandos({ adaptador, alEvento: mostrarEnRegistro });
```

Así los gestos usan **el mismo contrato** `POST /vehiculos/{id}/movimientos` que los botones y el
joystick, y el mismo catálogo. No se escribe ninguna ruta nueva.

## Selección exclusiva de la fuente de control

CONTROL tendrá un selector **Fuente: Joystick | Gestos (CV)**. Solo una fuente manda a la vez:

1. Al cambiar de fuente se ejecuta **STOP** primero:
   `await controladorCV.desarmar("cambio de fuente")` (si venía de gestos) o el DETENER del joystick
   (si venía del joystick).
2. Con **Joystick** activo: la cámara puede seguir mostrando los puntos, pero `controladorCV` queda
   en LOCAL (simulación). El joystick envía como hoy.
3. Con **Gestos** activo: el joystick se deshabilita visualmente y `controladorCV.armar()` solo se
   permite si se cumplen las mismas condiciones de esta app (sesión, catálogo, API, WSS, cámara,
   calibración).
4. El botón **DETENER** de CONTROL llama a `controladorCV.detener()` cuando la fuente es Gestos;
   sigue siendo prioritario en ambas fuentes.
5. Al ocultar la página, cerrar la cámara o perder el WSS: `desarmar()` y exigir rearme, igual que
   aquí.

## Pasos de integración

1. Copiar `camera.js`, `hand-tracker.js`, `gesture-engine.js` y `command-controller.js` a
   `assets/js/cv/`, junto con los umbrales de `config.js`.
2. Crear el adaptador con el cliente de CONTROL (arriba).
3. Agregar el `<video>`/`<canvas>` y el selector de fuente en la vista de CONTROL.
4. Repetir las pruebas unitarias (`tests/`) dentro de CONTROL: deben dar el mismo resultado.
5. Antes de mover el vehículo **físico**: agregar un *watchdog* en el ESP32 (si deja de recibir
   órdenes N ms, se detiene solo). Ni esta app ni CONTROL pueden garantizar la detención física
   desde el navegador.

## Prueba local de los módulos

`tests/index.html` ejecuta las pruebas del motor de gestos, del controlador y de los clientes sin
cámara, red ni hardware. Es la prueba de que los módulos funcionan aislados y se pueden trasladar.
