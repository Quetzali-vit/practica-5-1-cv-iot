import { DetectorManos } from "../js/hand-tracker.js";
import { ManoSintetica } from "./sinteticos.js";
import { Pruebas } from "./runner.js";

const G = "Lateralidad por posición";
const mano = (x) => ManoSintetica.abierta({ centro: { x, y: 0.6 }, escala: 0.12 });

Pruebas.prueba(G, "Dos manos: la de la derecha de la imagen es la IZQUIERDA de la persona", () => {
  // Imagen sin espejo: la mano izquierda de la persona sale a la derecha (x mayor)
  Pruebas.igual(DetectorManos.ladosPorPosicion([mano(0.25), mano(0.75)]), ["Right", "Left"]);
  Pruebas.igual(DetectorManos.ladosPorPosicion([mano(0.75), mano(0.25)]), ["Left", "Right"]);
});

Pruebas.prueba(G, "Dos manos cerca del centro: igual se separan por su posición relativa", () => {
  Pruebas.igual(DetectorManos.ladosPorPosicion([mano(0.45), mano(0.55)]), ["Right", "Left"]);
});

Pruebas.prueba(G, "Una mano: por la mitad de la imagen", () => {
  Pruebas.igual(DetectorManos.ladosPorPosicion([mano(0.8)]), ["Left"]);
  Pruebas.igual(DetectorManos.ladosPorPosicion([mano(0.2)]), ["Right"]);
});

Pruebas.prueba(G, "Una mano en el centro conserva la etiqueta anterior (sin parpadeo)", () => {
  Pruebas.igual(DetectorManos.ladosPorPosicion([mano(0.47)], "Left"), ["Left"]);
  Pruebas.igual(DetectorManos.ladosPorPosicion([mano(0.53)], "Right"), ["Right"]);
});

Pruebas.prueba(G, "Calibración invertida (cámara que ya espeja) cambia la traducción", () => {
  const d = new DetectorManos();
  Pruebas.igual([d.traducirLado("Left"), d.traducirLado("Right")], ["Izquierda", "Derecha"]);
  d.invertirLado = true;
  Pruebas.igual([d.traducirLado("Left"), d.traducirLado("Right")], ["Derecha", "Izquierda"]);
});

Pruebas.prueba(G, "Sin manos → lista vacía", () => {
  Pruebas.igual(DetectorManos.ladosPorPosicion([]), []);
});
