import { clasificarGesto, espejar, interpretarManos, medirMano } from "../js/gesture-engine.js";
import { UMBRALES } from "../js/config.js";
import { MANOS } from "./sinteticos.js";
import { igual, prueba, verdadero } from "./runner.js";

const G = "Motor de gestos";
const izq = (landmarks, extra = {}) => clasificarGesto(landmarks, "Izquierda", extra);
const der = (landmarks, extra = {}) => clasificarGesto(landmarks, "Derecha", extra);

// ---------- Geometría básica ----------
prueba(G, "Palma 0→9 normaliza: el tamaño de la mano no cambia el resultado", () => {
  for (const escala of [0.05, 0.16, 0.35]) {
    igual(izq(MANOS.abierta({ escala, inclinacion: 40 })).gesto, "GIRAR_IZQUIERDA", `escala ${escala}:`);
    igual(der(MANOS.ele({ escala })).gesto, "PINZA_ABIERTA", `escala ${escala}:`);
  }
});

prueba(G, "Inclinación del vector 0→9 se mide en grados respecto a la vertical", () => {
  const m = medirMano(MANOS.abierta({ inclinacion: 30 }));
  verdadero(Math.abs(m.inclinacion - 30) < 0.01, `inclinación ${m.inclinacion}`);
});

prueba(G, "Pinza = distancia 4–8 / palma", () => {
  verdadero(medirMano(MANOS.ok()).pinza < UMBRALES.pinzaCerrada, "OK debe tener pinza cerrada");
  verdadero(medirMano(MANOS.ele()).pinza > UMBRALES.pinzaAbierta, "L debe tener pinza abierta");
});

prueba(G, "Relación de aspecto: la imagen 16:9 da el mismo gesto si se pasa el aspecto", () => {
  const aspecto = 16 / 9;
  igual(izq(MANOS.abierta({ inclinacion: 40, aspecto }), { aspecto }).gesto, "GIRAR_IZQUIERDA");
  igual(izq(MANOS.abierta({ inclinacion: 0, aspecto }), { aspecto }).gesto, "AVANZAR");
});

// ---------- Mano izquierda: desplazamiento ----------
prueba(G, "Izquierda abierta vertical → AVANZAR", () => igual(izq(MANOS.abierta()).comando, "AVANZAR"));
prueba(G, "Izquierda inclinada 40° a su izquierda → GIRAR_IZQUIERDA", () => igual(izq(MANOS.abierta({ inclinacion: 40 })).comando, "GIRAR_IZQUIERDA"));
prueba(G, "Izquierda inclinada 40° a su derecha → GIRAR_DERECHA", () => igual(izq(MANOS.abierta({ inclinacion: -40 })).comando, "GIRAR_DERECHA"));
prueba(G, "Izquierda con dedos hacia abajo (170°) → RETROCEDER", () => igual(izq(MANOS.abierta({ inclinacion: 170 })).comando, "RETROCEDER"));
prueba(G, "Izquierda en puño → PUNO, sin comando", () => {
  const r = izq(MANOS.puno());
  igual([r.gesto, r.comando, r.ambiguo], ["PUNO", null, false]);
});

prueba(G, "Zona muerta entre AVANZAR (20°) y GIRAR (35°): no ordena nada", () => {
  const r = izq(MANOS.abierta({ inclinacion: 27 }));
  igual([r.gesto, r.comando, r.mantener], ["ZONA_MUERTA", null, true]);
});

prueba(G, "Histéresis: desde GIRAR_IZQUIERDA basta 30° para seguir; sin previo, 30° es zona muerta", () => {
  igual(izq(MANOS.abierta({ inclinacion: 30 }), { previo: "GIRAR_IZQUIERDA" }).gesto, "GIRAR_IZQUIERDA");
  igual(izq(MANOS.abierta({ inclinacion: 30 })).gesto, "ZONA_MUERTA");
  igual(izq(MANOS.abierta({ inclinacion: 25 }), { previo: "AVANZAR" }).gesto, "AVANZAR");
});

prueba(G, "Calibración: la inclinación neutra se resta", () => {
  const calibracion = { inclinacionNeutra: 12 };
  igual(izq(MANOS.abierta({ inclinacion: 12 }), { calibracion }).gesto, "AVANZAR");
  igual(izq(MANOS.abierta({ inclinacion: 52 }), { calibracion }).gesto, "GIRAR_IZQUIERDA");
});

prueba(G, "Umbrales ajustables: con giro a 50° una inclinación de 40° ya no gira", () => {
  const umbrales = { ...UMBRALES, inclinacionGiro: 50, inclinacionAvance: 15 };
  igual(izq(MANOS.abierta({ inclinacion: 40 }), { umbrales }).gesto, "ZONA_MUERTA");
});

// ---------- Mano derecha: mecanismos ----------
prueba(G, "Derecha índice arriba → SUBIR_BRAZO", () => igual(der(MANOS.indice()).comando, "SUBIR_BRAZO"));
prueba(G, "Derecha índice abajo → BAJAR_BRAZO", () => igual(der(MANOS.indice({ inclinacion: 180 })).comando, "BAJAR_BRAZO"));
prueba(G, "Derecha «L» → ABRIR_PALA", () => igual(der(MANOS.ele()).comando, "ABRIR_PALA"));
prueba(G, "Derecha «OK» → CERRAR_PALA", () => igual(der(MANOS.ok()).comando, "CERRAR_PALA"));
prueba(G, "Derecha «V» → SONIDO", () => igual(der(MANOS.ve()).comando, "SONIDO"));
prueba(G, "Derecha abierta o en puño → neutra", () => {
  igual(der(MANOS.abierta()).gesto, "MANO_ABIERTA");
  igual(der(MANOS.puno()).gesto, "PUNO");
  igual(der(MANOS.abierta()).comando, null);
});
prueba(G, "Índice a 90° (horizontal) → ambiguo, no sube ni baja", () => {
  igual(der(MANOS.indice({ inclinacion: 90 })).ambiguo, true);
});

// ---------- Ambigüedad, datos inválidos y mano invertida ----------
prueba(G, "Dedo a medio doblar → AMBIGUO (en ambas manos)", () => {
  igual(izq(MANOS.ambigua()).gesto, "AMBIGUO");
  igual(der(MANOS.ambigua()).ambiguo, true);
});

prueba(G, "Datos inválidos (20 puntos) → SIN_DATOS, ambiguo", () => {
  const r = izq(MANOS.abierta().slice(0, 20));
  igual([r.gesto, r.ambiguo], ["SIN_DATOS", true]);
});

prueba(G, "Mano invertida (espejo): la FORMA no cambia; la inclinación cambia de signo", () => {
  igual(der(espejar(MANOS.ele())).gesto, "PINZA_ABIERTA");
  igual(der(espejar(MANOS.puno())).gesto, "PUNO");
  igual(izq(espejar(MANOS.abierta({ inclinacion: 40 }))).gesto, "GIRAR_DERECHA");
});

prueba(G, "Mano izquierda con forma de la derecha («L») → NO_RECONOCIDO, ambiguo", () => {
  igual(izq(MANOS.ele()).ambiguo, true);
});

prueba(G, "Lateralidad viene de MediaPipe, no de la posición en pantalla", () => {
  // Misma mano, colocada a la izquierda o a la derecha de la imagen: mismo resultado
  const a = izq(MANOS.abierta({ centro: { x: 0.2, y: 0.6 } }));
  const b = izq(MANOS.abierta({ centro: { x: 0.8, y: 0.6 } }));
  igual(a.gesto, b.gesto);
});

prueba(G, "interpretarManos: dos manos con la misma lateralidad se marcan como duplicada", () => {
  const r = interpretarManos([
    { landmarks: MANOS.abierta(), lado: "Izquierda" },
    { landmarks: MANOS.puno(), lado: "Izquierda" },
  ]);
  igual(r.duplicada, true);
});

prueba(G, "interpretarManos: ambas manos se clasifican por separado", () => {
  const r = interpretarManos([
    { landmarks: MANOS.abierta({ inclinacion: 40 }), lado: "Izquierda" },
    { landmarks: MANOS.indice(), lado: "Derecha" },
  ]);
  igual([r.Izquierda.comando, r.Derecha.comando], ["GIRAR_IZQUIERDA", "SUBIR_BRAZO"]);
});

prueba(G, "Función pura: misma entrada → misma salida, sin modificar los landmarks", () => {
  const mano = MANOS.ok();
  const copia = JSON.stringify(mano);
  const a = der(mano);
  const b = der(mano);
  igual(a, b);
  igual(JSON.stringify(mano), copia);
});
