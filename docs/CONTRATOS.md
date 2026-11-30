# Contratos reales del backend (paso 1)

Fuente: Swagger/OpenAPI de la API publicada, `https://quetzali-iot.duckdns.org/docs` y
`/openapi.json`, más el código del repositorio
[api_vehiculo_iot_2_6](https://github.com/Quetzali-vit/api_vehiculo_iot_2_6). **No se inventó
ninguna ruta ni se modificó el backend.**

## 1.1 Recursos

| Recurso | Valor |
|---|---|
| API HTTPS | `https://quetzali-iot.duckdns.org` |
| WebSocket WSS | `wss://quetzali-iot.duckdns.org/ws/vehiculos/{id_vehiculo}` |
| Swagger | `https://quetzali-iot.duckdns.org/docs` |
| Vehículo de prueba | Unidad **1** (serie UNI-0001, del cliente 2). Tiene el ESP32 real, que se mantiene **apagado** durante toda la práctica. Las unidades 7 y 9 del cliente 2 están dadas de baja (el WSS las cierra con 4404). |

## 1.2 Operaciones que usa la aplicación

| Método y ruta | Autenticación | Cuerpo | Respuesta correcta | Errores |
|---|---|---|---|---|
| `GET /` | Pública | — | 200 `{"api","estado":"Online","documentacion"}` | — |
| `GET /salud` | Pública | — | 200 `{"mensaje":"Conexión con Amazon RDS correcta"}` | 503 si RDS no responde |
| `POST /auth/login` | Pública | `{"correo","contrasena"}` | 200 `{"token","expira_en_horas","usuario":{id_usuario,nombre,correo,rol}}` | 401 credenciales incorrectas |
| `POST /auth/logout` | Bearer | — | 200 `{"mensaje"}` | 401 |
| `GET /mis-vehiculos` | Bearer (USUARIO) | — | 200 lista `{id_vehiculo,nombre,numero_serie,estado_comercial,modelo,conectado,soporte_segundos}` | 401 |
| `GET /admin/unidades` | Bearer (ADMIN) | — | 200 inventario completo | 401, 403 |
| `GET /vehiculos/{id}/comandos` | Bearer + acceso a la unidad | — | 200 lista `{id_comando,id_vehiculo,nombre,codigo,descripcion,activo}` | 401, 403, **404 si la unidad no es tuya** |
| `POST /vehiculos/{id}/movimientos` | Bearer + permiso de **operar** la unidad | `{"codigo": n, "origen": "WEB-CV"}` (o `id_comando`, no ambos) | **201** `{mensaje,evento:"movimiento",id_vehiculo,id_comando,comando,codigo,origen,conectado,timestamp}` | 401, 403 (admin sin soporte en unidad vendida), 404, 409 (DEMO en curso), 422 (JSON inválido), 503 |

- El token se envía como `Authorization: Bearer <token>`. La API saca el rol y la propiedad de la
  unidad de la base en cada petición; nunca del cuerpo.
- `origen` debe cumplir `^[A-Za-z0-9_-]+$` y medir 1–30. Para un comprador se guarda tal cual
  (`WEB-CV`); si el usuario es ADMIN, la API lo reemplaza por `WEB-ADMIN` o `WEB-SOPORTE`.
- CORS: la API solo acepta orígenes listados en `CORS_ORIGINS` (variable de entorno del servidor).

## 1.3 Catálogo real

`GET /vehiculos/{id}/comandos`. Códigos del modelo Retroexcavadora IoT (iguales en sus unidades;
consultado en el servidor el 24/11/2026). La unidad 1 tiene además LUZ (13) y movimientos
combinados (14–16), que esta práctica no asigna a gestos:

| Código | Comando | Tipo |
|---|---|---|
| 1 | AVANZAR | Desplazamiento |
| 2 | RETROCEDER | Desplazamiento |
| 3 | GIRAR_IZQUIERDA | Desplazamiento |
| 4 | GIRAR_DERECHA | Desplazamiento |
| 5 | SUBIR_BRAZO | Mecanismo |
| 6 | BAJAR_BRAZO | Mecanismo |
| 7 | ABRIR_PALA | Mecanismo |
| 8 | CERRAR_PALA | Mecanismo |
| 9 | **DETENER** | Seguridad |
| 10 | ENCENDER_APAGAR | Alternador (pulgar arriba, una vez por gesto) |
| 12 | SONIDO | Alternador |

La aplicación **no** tiene estos códigos escritos en el código: los lee del catálogo de la unidad
elegida cada vez. Si una unidad no tiene un comando, su gesto queda deshabilitado en la leyenda.

## Eventos WSS

| Evento | Cuándo | Campos |
|---|---|---|
| `estado_actual` | Al conectar y al enviar el texto `estado` | `id_vehiculo, comando, codigo, conectado, fecha_actualizacion, timestamp` |
| `movimiento` | Cuando la API **registró** un movimiento (después de confirmar en RDS) | `id_vehiculo, comando, codigo, id_comando, origen, conectado, timestamp` |
| `demo_*` | Ejecución de DEMO (no la usa esta app) | — |
| `pong` | Respuesta al texto `ping` | — |
| `error` | Mensaje no reconocido o unidad con error | `mensaje` |

- **Escuchar** el WSS no pide token. Mover sí lo pide (REST).
- Unidad inexistente o inactiva: el servidor cierra con código **4404**.
- El evento **no trae un ID de solicitud**. La app correlaciona por **código** y por **hora**
  (ventana de 15 s). Un evento `movimiento` significa que la API registró y publicó la orden;
  **no es una confirmación del dispositivo físico**.

## 1.5 Bloqueos y límites documentados

1. **CORS:** al empezar, la API solo aceptaba `https://quetzali-vit.github.io`. Para usar la app
   desde Live Server y desde Vercel hay que agregar en el servidor
   `CORS_ORIGINS=https://quetzali-vit.github.io,http://127.0.0.1:5500,http://localhost:5500,https://<proyecto>.vercel.app`.
   Es configuración, no cambio de código.
2. **Sin ID de correlación:** el contrato no devuelve un ID común entre la respuesta HTTP y el evento
   WSS; se usa código + hora.
3. **Sin confirmación del dispositivo:** el backend no expone un acuse del ESP32. La validación de esta
   práctica termina en el evento WSS.
4. **Sin diagnóstico RDS detallado:** solo existe `GET /salud` (200/503). Si no se puede consultar, la
   app muestra «Sin verificar».
