// Mini ejecutor de pruebas para el navegador (sin dependencias).
const pruebas = [];

export function prueba(grupo, nombre, fn) {
  pruebas.push({ grupo, nombre, fn });
}

export function igual(obtenido, esperado, mensaje = "") {
  const a = JSON.stringify(obtenido);
  const b = JSON.stringify(esperado);
  if (a !== b) throw new Error(`${mensaje} esperado ${b}, obtenido ${a}`.trim());
}

export function verdadero(valor, mensaje = "debía ser verdadero") {
  if (!valor) throw new Error(mensaje);
}

export async function ejecutar(destino) {
  const resultados = [];
  for (const p of pruebas) {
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

  const resumen = document.createElement("p");
  resumen.className = buenos === resultados.length ? "ok" : "falla";
  resumen.textContent = `${buenos}/${resultados.length} pruebas correctas`;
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
  destino.replaceChildren(resumen, tabla);
  return window.__resultadosPruebas;
}
