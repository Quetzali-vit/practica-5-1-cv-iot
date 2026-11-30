// Generador de manos SINTÉTICAS (21 landmarks) para probar la geometría sin cámara.
//
// Se construye la mano en un marco propio (v = lateral, u = de la muñeca hacia
// los dedos; palma 0→9 = 1) y luego se rota por la inclinación, se escala y se
// traslada a coordenadas normalizadas de imagen (y crece hacia abajo), igual que
// las entrega MediaPipe.

export class ManoSintetica {
  static MCP = { indice: [0.3, 0.95], medio: [0, 1.0], anular: [-0.25, 0.95], menique: [-0.48, 0.85] };
  static DIRECCION = { indice: [0.08, 1], medio: [0, 1], anular: [-0.06, 1], menique: [-0.12, 1] };
  static LARGO = { indice: [0.42, 0.26, 0.2], medio: [0.45, 0.28, 0.22], anular: [0.42, 0.26, 0.2], menique: [0.34, 0.2, 0.18] };

  // ---------- Atajos con nombre de gesto ----------
  static abierta(o = {}) { return ManoSintetica.crear(o); }
  static puno(o = {}) { return ManoSintetica.crear({ ...o, dedos: { pulgar: "dob", indice: "dob", medio: "dob", anular: "dob", menique: "dob" } }); }
  static indice(o = {}) { return ManoSintetica.crear({ ...o, dedos: { pulgar: "dob", indice: "ext", medio: "dob", anular: "dob", menique: "dob" } }); }
  static ele(o = {}) { return ManoSintetica.crear({ ...o, dedos: { pulgar: "ext", indice: "ext", medio: "dob", anular: "dob", menique: "dob" } }); }
  static ok(o = {}) { return ManoSintetica.crear({ ...o, ok: true }); }
  static ve(o = {}) { return ManoSintetica.crear({ ...o, dedos: { pulgar: "dob", indice: "ext", medio: "ext", anular: "dob", menique: "dob" } }); }
  static ambigua(o = {}) { return ManoSintetica.crear({ ...o, dedos: { medio: "medio" } }); }

  /**
   * @param {object} o
   * @param {number} [o.inclinacion] grados; + = dedos hacia la derecha de la IMAGEN (izquierda de la persona)
   * @param {{pulgar?:string, indice?:string, medio?:string, anular?:string, menique?:string}} [o.dedos] "ext" | "dob" | "medio"
   * @param {boolean} [o.ok] gesto «OK»: punta del pulgar con punta del índice
   * @param {{x:number,y:number}} [o.centro]
   * @param {number} [o.escala] longitud de la palma en unidades normalizadas
   * @param {number} [o.aspecto] ancho/alto de la imagen (las x se dividen entre él)
   */
  static crear({ inclinacion = 0, dedos = {}, ok = false, centro = { x: 0.5, y: 0.65 }, escala = 0.16, aspecto = 1 } = {}) {
    const e = { pulgar: "ext", indice: "ext", medio: "ext", anular: "ext", menique: "ext", ...dedos };
    const puntos = new Array(21);
    puntos[0] = [0, 0];
    puntos[1] = [0.25, 0.2];
    puntos[2] = [0.45, 0.4];
    if (ok) {
      puntos[3] = [0.55, 0.75];
      puntos[4] = [0.5, 1.05];
    } else if (e.pulgar === "ext") {
      puntos[3] = [0.7, 0.55];
      puntos[4] = [0.95, 0.65];
    } else {
      puntos[3] = [0.35, 0.55];
      puntos[4] = [0.12, 0.68];
    }
    const indices = { indice: 5, medio: 9, anular: 13, menique: 17 };
    for (const [nombre, i0] of Object.entries(indices)) {
      let segmentos = ManoSintetica.#dedo(nombre, e[nombre]);
      if (ok && nombre === "indice") segmentos = [ManoSintetica.MCP.indice, [0.35, 1.3], [0.45, 1.25], [0.47, 1.08]];
      segmentos.forEach((p, k) => { puntos[i0 + k] = p; });
    }

    // Marco de la mano → imagen: u (hacia los dedos) apunta «arriba» rotado por la inclinación
    const r = (inclinacion * Math.PI) / 180;
    const ejeU = [Math.sin(r), -Math.cos(r)];
    const ejeV = [Math.cos(r), Math.sin(r)];
    return puntos.map(([v, u]) => {
      const x = centro.x + escala * (v * ejeV[0] + u * ejeU[0]);
      const y = centro.y + escala * (v * ejeV[1] + u * ejeU[1]);
      return { x: x / aspecto, y, z: 0 };
    });
  }

  static #normalizar([x, y]) {
    const n = Math.hypot(x, y);
    return [x / n, y / n];
  }

  static #rotar([x, y], grados) {
    const r = (grados * Math.PI) / 180;
    return [x * Math.cos(r) + y * Math.sin(r), -x * Math.sin(r) + y * Math.cos(r)];
  }

  static #sumar(a, b, k = 1) {
    return [a[0] + b[0] * k, a[1] + b[1] * k];
  }

  static #dedo(nombre, estado) {
    const base = ManoSintetica.MCP[nombre];
    const d = ManoSintetica.#normalizar(ManoSintetica.DIRECCION[nombre]);
    const [l1, l2, l3] = ManoSintetica.LARGO[nombre];
    const sumar = ManoSintetica.#sumar;
    if (estado === "ext") {
      const pip = sumar(base, d, l1);
      const dip = sumar(pip, d, l2);
      return [base, pip, dip, sumar(dip, d, l3)];
    }
    if (estado === "medio") {
      // A medio doblar: flexión de ~65° en la PIP (entre los umbrales 50 y 85)
      const pip = sumar(base, d, l1);
      const dip = sumar(pip, ManoSintetica.#rotar(d, 65), l2);
      return [base, pip, dip, sumar(dip, ManoSintetica.#rotar(d, 100), l3)];
    }
    // Doblado: la falange regresa hacia la palma (flexión ~180°)
    const pip = sumar(base, d, 0.35);
    const dip = sumar(pip, d, -0.22);
    return [base, pip, dip, sumar(dip, d, -0.15)];
  }
}
