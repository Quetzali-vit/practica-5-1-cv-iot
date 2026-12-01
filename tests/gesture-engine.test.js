import { MotorGestos } from "../js/gesture-engine.js";
import { UMBRALES } from "../js/config.js";
import { ManoSintetica } from "./sinteticos.js";
import { Pruebas } from "./runner.js";

const G = "Motor de gestos";
/** Atajos para clasificar una mano izquierda o derecha. */
class Clasificar {
  static izq(landmarks, extra = {}) { return MotorGestos.clasificar(landmarks, "Izquierda", extra); }
  static der(landmarks, extra = {}) { return MotorGestos.clasificar(landmarks, "Derecha", extra); }
}

// ---------- Geometría básica ----------
Pruebas.prueba(G, "Palma 0→9 normaliza: el tamaño de la mano no cambia el resultado", () => {
  for (const escala of [0.05, 0.16, 0.35]) {
    Pruebas.igual(Clasificar.izq(ManoSintetica.abierta({ escala, inclinacion: 40 })).gesto, "GIRAR_IZQUIERDA", `escala ${escala}:`);
    Pruebas.igual(Clasificar.der(ManoSintetica.ele({ escala })).gesto, "PINZA_ABIERTA", `escala ${escala}:`);
  }
});

Pruebas.prueba(G, "Inclinación del vector 0→9 se mide en grados respecto a la vertical", () => {
  const m = MotorGestos.medir(ManoSintetica.abierta({ inclinacion: 30 }));
  Pruebas.verdadero(Math.abs(m.inclinacion - 30) < 0.01, `inclinación ${m.inclinacion}`);
});

Pruebas.prueba(G, "Pinza = distancia 4–8 / palma", () => {
  Pruebas.verdadero(MotorGestos.medir(ManoSintetica.ok()).pinza < UMBRALES.pinzaCerrada, "OK debe tener pinza cerrada");
  Pruebas.verdadero(MotorGestos.medir(ManoSintetica.ele()).pinza > UMBRALES.pinzaAbierta, "L debe tener pinza abierta");
});

Pruebas.prueba(G, "Relación de aspecto: la imagen 16:9 da el mismo gesto si se pasa el aspecto", () => {
  const aspecto = 16 / 9;
  Pruebas.igual(Clasificar.izq(ManoSintetica.abierta({ inclinacion: 40, aspecto }), { aspecto }).gesto, "GIRAR_IZQUIERDA");
  Pruebas.igual(Clasificar.izq(ManoSintetica.abierta({ inclinacion: 0, aspecto }), { aspecto }).gesto, "AVANZAR");
});

// ---------- Mano izquierda: desplazamiento ----------
Pruebas.prueba(G, "Izquierda abierta vertical → AVANZAR", () => Pruebas.igual(Clasificar.izq(ManoSintetica.abierta()).comando, "AVANZAR"));
Pruebas.prueba(G, "Izquierda inclinada 40° a su izquierda → GIRAR_IZQUIERDA", () => Pruebas.igual(Clasificar.izq(ManoSintetica.abierta({ inclinacion: 40 })).comando, "GIRAR_IZQUIERDA"));
Pruebas.prueba(G, "Izquierda inclinada 40° a su derecha → GIRAR_DERECHA", () => Pruebas.igual(Clasificar.izq(ManoSintetica.abierta({ inclinacion: -40 })).comando, "GIRAR_DERECHA"));
Pruebas.prueba(G, "Izquierda dos dedos arriba → RETROCEDER", () => Pruebas.igual(Clasificar.izq(ManoSintetica.ve({ espejo: true })).comando, "RETROCEDER"));
Pruebas.prueba(G, "Izquierda en puño → PUNO, sin comando", () => {
  const r = Clasificar.izq(ManoSintetica.puno());
  Pruebas.igual([r.gesto, r.comando, r.ambiguo], ["PUNO", null, false]);
});

Pruebas.prueba(G, "Zona muerta entre AVANZAR (15°) y GIRAR (28°): no ordena nada", () => {
  const r = Clasificar.izq(ManoSintetica.abierta({ inclinacion: 22 }));
  Pruebas.igual([r.gesto, r.comando, r.mantener], ["ZONA_MUERTA", null, true]);
});

Pruebas.prueba(G, "Histéresis: desde GIRAR_IZQUIERDA basta 22° para seguir; sin previo, 22° es zona muerta", () => {
  Pruebas.igual(Clasificar.izq(ManoSintetica.abierta({ inclinacion: 22 }), { previo: "GIRAR_IZQUIERDA" }).gesto, "GIRAR_IZQUIERDA");
  Pruebas.igual(Clasificar.izq(ManoSintetica.abierta({ inclinacion: 22 })).gesto, "ZONA_MUERTA");
  Pruebas.igual(Clasificar.izq(ManoSintetica.abierta({ inclinacion: 20 }), { previo: "AVANZAR" }).gesto, "AVANZAR");
});

Pruebas.prueba(G, "Calibración: la inclinación neutra se resta", () => {
  const calibracion = { inclinacionNeutra: 12 };
  Pruebas.igual(Clasificar.izq(ManoSintetica.abierta({ inclinacion: 12 }), { calibracion }).gesto, "AVANZAR");
  Pruebas.igual(Clasificar.izq(ManoSintetica.abierta({ inclinacion: 52 }), { calibracion }).gesto, "GIRAR_IZQUIERDA");
});

Pruebas.prueba(G, "Umbrales ajustables: con giro a 50° una inclinación de 40° ya no gira", () => {
  const umbrales = { ...UMBRALES, inclinacionGiro: 50, inclinacionAvance: 15 };
  Pruebas.igual(Clasificar.izq(ManoSintetica.abierta({ inclinacion: 40 }), { umbrales }).gesto, "ZONA_MUERTA");
});

// ---------- Mano derecha: mecanismos ----------
Pruebas.prueba(G, "Derecha un dedo arriba → SUBIR_BRAZO", () => Pruebas.igual(Clasificar.der(ManoSintetica.indice()).comando, "SUBIR_BRAZO"));
Pruebas.prueba(G, "Derecha dos dedos arriba → BAJAR_BRAZO", () => Pruebas.igual(Clasificar.der(ManoSintetica.ve()).comando, "BAJAR_BRAZO"));
Pruebas.prueba(G, "Derecha «L» → GIRAR_DERECHA", () => Pruebas.igual(Clasificar.der(ManoSintetica.ele()).comando, "GIRAR_DERECHA"));
Pruebas.prueba(G, "Derecha «OK» → GIRAR_IZQUIERDA", () => Pruebas.igual(Clasificar.der(ManoSintetica.ok()).comando, "GIRAR_IZQUIERDA"));
Pruebas.prueba(G, "Derecha tres dedos arriba → SONIDO", () => Pruebas.igual(Clasificar.der(ManoSintetica.tres()).comando, "SONIDO"));
Pruebas.prueba(G, "Derecha abierta o en puño → neutra", () => {
  Pruebas.igual(Clasificar.der(ManoSintetica.abierta()).gesto, "MANO_ABIERTA");
  Pruebas.igual(Clasificar.der(ManoSintetica.puno()).gesto, "PUNO");
  Pruebas.igual(Clasificar.der(ManoSintetica.abierta()).comando, null);
});
Pruebas.prueba(G, "Los gestos de la derecha no dependen de la dirección: un dedo de lado sigue siendo SUBIR_BRAZO", () => {
  Pruebas.igual(Clasificar.der(ManoSintetica.indice({ inclinacion: 60 })).comando, "SUBIR_BRAZO");
});

// ---------- Ambigüedad, datos inválidos y mano invertida ----------
Pruebas.prueba(G, "Un dedo dudoso: la izquierda lo tolera (sigue AVANZAR); la derecha lo marca ambiguo", () => {
  Pruebas.igual(Clasificar.izq(ManoSintetica.ambigua()).gesto, "AVANZAR");
  Pruebas.igual(Clasificar.izq(ManoSintetica.ambigua({ inclinacion: 45 })).gesto, "GIRAR_IZQUIERDA");
  Pruebas.igual(Clasificar.der(ManoSintetica.ambigua()).ambiguo, true);
});

Pruebas.prueba(G, "Datos inválidos (20 puntos) → SIN_DATOS, ambiguo", () => {
  const r = Clasificar.izq(ManoSintetica.abierta().slice(0, 20));
  Pruebas.igual([r.gesto, r.ambiguo], ["SIN_DATOS", true]);
});

Pruebas.prueba(G, "Mano invertida (espejo): la FORMA no cambia; la inclinación cambia de signo", () => {
  Pruebas.igual(Clasificar.der(MotorGestos.espejar(ManoSintetica.ele())).gesto, "PINZA_ABIERTA");
  Pruebas.igual(Clasificar.der(MotorGestos.espejar(ManoSintetica.puno())).gesto, "PUNO");
  Pruebas.igual(Clasificar.izq(MotorGestos.espejar(ManoSintetica.abierta({ inclinacion: 40 }))).gesto, "GIRAR_DERECHA");
});

Pruebas.prueba(G, "Mano izquierda con forma de la derecha («L») → NO_RECONOCIDO, ambiguo", () => {
  Pruebas.igual(Clasificar.izq(ManoSintetica.ele()).ambiguo, true);
});

Pruebas.prueba(G, "Lateralidad viene de MediaPipe, no de la posición en pantalla", () => {
  // Misma mano, colocada a la izquierda o a la derecha de la imagen: mismo resultado
  const a = Clasificar.izq(ManoSintetica.abierta({ centro: { x: 0.2, y: 0.6 } }));
  const b = Clasificar.izq(ManoSintetica.abierta({ centro: { x: 0.8, y: 0.6 } }));
  Pruebas.igual(a.gesto, b.gesto);
});

Pruebas.prueba(G, "MotorGestos.interpretar: dos manos con la misma lateralidad se marcan como duplicada", () => {
  const r = MotorGestos.interpretar([
    { landmarks: ManoSintetica.abierta(), lado: "Izquierda" },
    { landmarks: ManoSintetica.puno(), lado: "Izquierda" },
  ]);
  Pruebas.igual(r.duplicada, true);
});

Pruebas.prueba(G, "MotorGestos.interpretar: ambas manos se clasifican por separado", () => {
  const r = MotorGestos.interpretar([
    { landmarks: ManoSintetica.abierta({ inclinacion: 40 }), lado: "Izquierda" },
    { landmarks: ManoSintetica.indice(), lado: "Derecha" },
  ]);
  Pruebas.igual([r.Izquierda.comando, r.Derecha.comando], ["GIRAR_IZQUIERDA", "SUBIR_BRAZO"]);
});

Pruebas.prueba(G, "Función pura: misma entrada → misma salida, sin modificar los landmarks", () => {
  const mano = ManoSintetica.ok();
  const copia = JSON.stringify(mano);
  const a = Clasificar.der(mano);
  const b = Clasificar.der(mano);
  Pruebas.igual(a, b);
  Pruebas.igual(JSON.stringify(mano), copia);
});

// ---------- Encender / apagar y ejemplos de la leyenda ----------
Pruebas.prueba(G, "Derecha «pulgar arriba» → ENCENDER_APAGAR", () => {
  Pruebas.igual(Clasificar.der(ManoSintetica.pulgarArriba()).comando, "ENCENDER_APAGAR");
});

Pruebas.prueba(G, "Puño con el pulgar de lado (no hacia arriba) sigue siendo PUNO", () => {
  // Pulgar extendido pero apuntando a un costado: girar la mano 90° deja el pulgar horizontal
  Pruebas.igual(Clasificar.der(ManoSintetica.pulgarArriba({ inclinacion: 90 })).gesto, "PUNO");
});

Pruebas.prueba(G, "«Pulgar arriba» con la mano izquierda no ordena nada (es puño)", () => {
  Pruebas.igual(Clasificar.izq(ManoSintetica.pulgarArriba()).gesto, "PUNO");
});

Pruebas.prueba(G, "Cada dibujo de la leyenda lo reconoce el motor como su propio comando", async () => {
  const { LEYENDA } = await import("../js/ui.js");
  for (const fila of LEYENDA) {
    for (const e of fila.ejemplo) {
      const mano = ManoSintetica[e.forma]({ inclinacion: e.inclinacion ?? 0, espejo: e.lado === "Izquierda" });
      const r = MotorGestos.clasificar(mano, e.lado);
      const esperado = fila.mano === "ambas" ? null : fila.comando;
      Pruebas.igual(r.comando, esperado, `${fila.texto} · ${fila.gesto}:`);
      if (fila.mano === "ambas") Pruebas.igual(r.gesto, "PUNO", `${fila.gesto}:`);
    }
  }
});
