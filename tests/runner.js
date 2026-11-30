// Mini ejecutor de pruebas para el navegador (sin dependencias).
export class Pruebas {
  static #lista = [];

  /** Registra una prueba. */
  static prueba(grupo, nombre, fn) {
    Pruebas.#lista.push({ grupo, nombre, fn });
  }

  static igual(obtenido, esperado, mensaje = "") {
    const a = JSON.stringify(obtenido);
    const b = JSON.stringify(esperado);
    if (a !== b) throw new Error(`${mensaje} esperado ${b}, obtenido ${a}`.trim());
  }

  static verdadero(valor, mensaje = "debía ser verdadero") {
    if (!valor) throw new Error(mensaje);
  }

  /** Ejecuta todas las pruebas registradas y pinta la tabla de resultados. */
  static async ejecutar(destino) {
    const resultados = [];
    for (const p of Pruebas.#lista) {
      try {
        await p.fn();
        resultados.push({ ...p, ok: true });
      } catch (error) {
        resultados.push({ ...p, ok: false, error: error.message });
      }
    }
    const buenos = resultados.filter((r) => r.ok).length;
    window.__resultadosPruebas = {
      total: resultados.length, buenos,
      fallas: resultados.filter((r) => !r.ok).map((r) => `${r.grupo} · ${r.nombre}: ${r.error}`),
    };
    destino.replaceChildren(Pruebas.#resumen(buenos, resultados.length), Pruebas.#tabla(resultados));
    return window.__resultadosPruebas;
  }

  static #resumen(buenos, total) {
    const p = document.createElement("p");
    p.className = buenos === total ? "ok" : "falla";
    p.textContent = `${buenos}/${total} pruebas correctas`;
    return p;
  }

  static #tabla(resultados) {
    const tabla = document.createElement("table");
    const cab = tabla.insertRow();
    for (const t of ["Grupo", "Prueba", "Resultado", "Detalle"]) {
      const th = document.createElement("th");
      th.textContent = t;
      cab.append(th);
    }
    for (const r of resultados) {
      const fila = tabla.insertRow();
      fila.className = r.ok ? "ok" : "falla";
      for (const t of [r.grupo, r.nombre, r.ok ? "APROBADA" : "FALLIDA", r.error || ""]) {
        fila.insertCell().textContent = t;
      }
    }
    return tabla;
  }
}
