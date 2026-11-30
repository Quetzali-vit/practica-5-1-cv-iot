import { ClienteWs } from "../js/ws-client.js";
import { AdaptadorComandos, ClienteApi, ErrorApi } from "../js/api-client.js";
import { igual, prueba, verdadero } from "./runner.js";

const G = "Clientes WSS y REST";

prueba(G, "WSS: acepta un evento «movimiento» del vehículo correcto", () => {
  const texto = JSON.stringify({ evento: "movimiento", id_vehiculo: 7, comando: "AVANZAR", codigo: 1,
    id_comando: 24, origen: "WEB-CV", conectado: false, timestamp: "2026-11-30T18:00:00.000+00:00" });
  const e = ClienteWs.analizar(texto, 7);
  igual([e.evento, e.comando, e.codigo, e.origen], ["movimiento", "AVANZAR", 1, "WEB-CV"]);
});

prueba(G, "WSS: descarta eventos de otro vehículo", () => {
  igual(ClienteWs.analizar(JSON.stringify({ evento: "movimiento", id_vehiculo: 1, codigo: 1 }), 7), null);
});

prueba(G, "WSS: descarta JSON inválido y tipos desconocidos", () => {
  igual(ClienteWs.analizar("<script>alert(1)</script>", 7), null);
  igual(ClienteWs.analizar(JSON.stringify({ evento: "inventado", id_vehiculo: 7 }), 7), null);
});

prueba(G, "WSS: campos con tipo incorrecto se descartan (no se inventan)", () => {
  const e = ClienteWs.analizar(JSON.stringify({ evento: "estado_actual", id_vehiculo: 7, comando: 5, codigo: "x" }), 7);
  igual([e.comando, e.codigo], [null, null]);
});

prueba(G, "REST: identificador de vehículo inválido se rechaza antes de llamar a la red", () => {
  for (const malo of [0, -1, 1.5, "abc", null]) {
    let error = null;
    try { ClienteApi.validarId(malo); } catch (e) { error = e; }
    verdadero(error instanceof ErrorApi && error.tipo === "validacion", `debía rechazar ${malo}`);
  }
});

prueba(G, "REST: el adaptador usa el CÓDIGO real del catálogo y nunca inventa comandos", async () => {
  const llamadas = [];
  const cliente = { conSesion: true, enviarMovimiento: async (id, codigo) => { llamadas.push([id, codigo]); return { status: 201 }; } };
  const a = new AdaptadorComandos(cliente);
  a.configurar(7, [{ nombre: "AVANZAR", codigo: 1 }, { nombre: "DETENER", codigo: 9 }]);
  await a.enviar("DETENER");
  igual(llamadas, [[7, 9]]);
  let error = null;
  try { await a.enviar("VOLAR"); } catch (e) { error = e; }
  verdadero(error?.tipo === "validacion", "VOLAR no está en el catálogo");
});
