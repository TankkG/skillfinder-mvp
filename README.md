# SkillFinder

Plataforma web y movil para encontrar, reservar y calificar servicios automotrices
(mecanicos, chaperos, gomeros y electricistas automotrices) del Distrito 2 de
Cercado, Cochabamba, Bolivia.

Implementacion del documento
`SkillFinder_Especificacion_Completa (1).md`.

## Stack

| Capa | Tecnologia |
|---|---|
| API | Node.js + TypeScript + Express + Mongoose |
| Base de datos | MongoDB (indices geoespaciales `2dsphere`, transacciones) |
| Cliente | React Native + Expo + TypeScript (Android y web con React Native Web) |
| Mapas | Leaflet/OpenStreetMap en web, react-native-maps en Android |
| Autenticacion | JWT (access + refresh rotativo), bcrypt |
| Pruebas | Vitest + Supertest + mongodb-memory-server |

## Estructura

```text
SkillFinder/
├── apps/
│   ├── api/          Backend Node.js/TypeScript (API REST)
│   └── client/       App React Native (Android) + web
├── packages/
│   └── shared/       Tipos, constantes y contratos compartidos
├── docs/             Requisitos, API, base de datos, decisiones y pruebas
├── infra/scripts/    Utilidades de operacion
└── .env.example
```

## Requisitos

- Node.js >= 20 para el cliente Expo y el desarrollo local.
- Docker Desktop con Docker Compose v2 para levantar el stack integrado de MongoDB, API, Prometheus y Grafana.
- Para ejecucion local sin Docker: MongoDB >= 6. Para transacciones, usar un replica set.

## Instalacion

```bash
npm install
cp .env.example .env              # Windows: copy .env.example .env
cp apps/client/.env.example apps/client/.env   # Windows: copy apps\client\.env.example apps\client\.env
```

Editar `.env` en la raiz (cadena de MongoDB, secretos JWT, datos del admin y credenciales locales de Grafana).

## Datos iniciales (seed)

```bash
npm run seed
```

Crea:

- Las cuatro categorias permitidas: `MEC`, `CHA`, `GOM`, `ELA` y sus
  subespecialidades.
- El area piloto `CBBA-D2` con un poligono **provisional** claramente marcado
  (debe reemplazarse por el limite oficial verificado; ver DP-02).
- El usuario administrador definido en `ADMIN_EMAIL` / `ADMIN_PASSWORD`.
- Contenido inicial editable: preguntas frecuentes y politica de cancelacion.
- Profesionales y clientes de demostracion con servicios y horarios.

Credenciales demo (si se ejecuta el seed con valores por defecto):

| Rol | Correo | Contrasena |
|---|---|---|
| Admin | `admin@skillfinder.bo` | `Admin12345!` |
| Cliente | `cliente@skillfinder.bo` | `Cliente12345!` |
| Profesional | `mecanico@skillfinder.bo` | `Pro123456!` |

## Ejecucion

Terminal 1 (API):

```bash
npm run dev:api
```

Terminal 2 (cliente):

```bash
npm run dev:client    # Expo: elegir web o Android
npm run web           # directamente web
npm run android       # directamente Android
```

- API: `http://localhost:3000/api`
- Documentacion interactiva: `http://localhost:3000/api/docs`
- Web: `http://localhost:8081` (Expo web)

En Android fisico, configurar `EXPO_PUBLIC_API_URL` apuntando a la IP de la
maquina que ejecuta la API (ver `apps/client/.env.example`). En ese caso, cambia
`API_BIND_ADDRESS=0.0.0.0` en `.env` y permite el puerto 3000 solo en la red
privada desde el Firewall de Windows; Grafana y Prometheus siguen enlazados a localhost.

## Monitoreo integrado con Grafana

La carpeta `infra/` contiene el stack Docker y la provision automatica de Prometheus y Grafana. Los dashboards se cargan solos y consultan metricas calculadas desde MongoDB por la API.

### Arranque en Windows (PowerShell)

```powershell
copy .env.example .env
# Abre .env y cambia GRAFANA_ADMIN_PASSWORD, GRAFANA_RENDERER_TOKEN y los dos secretos JWT.
docker compose --env-file .env -f infra/docker-compose.yml up -d --build
# Opcional para poblar los paneles con datos ficticios de demostracion:
docker compose --env-file .env -f infra/docker-compose.yml --profile tools run --rm seed
# Fuerza una lectura inmediata de los datos que acaba de sembrar:
docker compose --env-file .env -f infra/docker-compose.yml restart api
docker compose --env-file .env -f infra/docker-compose.yml ps
```

Accesos locales:

- Grafana: `http://localhost:3001` (usuario y contrasena definidos en `.env`).
- Prometheus: `http://localhost:9090/targets` (el objetivo `skillfinder-api` debe figurar UP).
- API: `http://localhost:3000/api/health`.
- Documentacion de la API: `http://localhost:3000/api/docs`.

Los paneles estan en la carpeta **SkillFinder** de Grafana: dashboard de negocio, dashboard tecnico y reportes por categoria. Para iniciar la app Expo mientras API/MongoDB/Grafana siguen en Docker, ejecuta en otra terminal `npm install` y `npm run dev:client` (o `npm run web`).

Comandos auxiliares:

```powershell
npm run grafana:ps
npm run grafana:logs
npm run grafana:refresh
npm run grafana:down
```

Para exportar reportes PDF, inicia el renderizador (solo cuando lo necesites):

```powershell
docker compose --env-file .env -f infra/docker-compose.yml --profile reports up -d renderer
py -m pip install -r infra/scripts/requirements-grafana.txt
$env:GRAFANA_URL = "http://localhost:3001"
$env:GRAFANA_USER = "admin"
$env:GRAFANA_PASSWORD = "la-clave-configurada-en-.env"
py infra/scripts/export_grafana_report.py --from now-7d --to now --category MEC
```

El PDF se guarda en `reports/`. El informe tecnico y las metricas disponibles se documentan en [`docs/GRAFANA.md`](docs/GRAFANA.md). La implementacion usa MongoDB porque es la base de datos real del repositorio; no agrega MySQL. Grafana y Prometheus quedan enlazados solo a `127.0.0.1`.

**Importante:** el comando `seed` agrega usuarios, reservas, calificaciones y eventos de auditoria ficticios en las cuatro categorias para que los dashboards se vean poblados al probarlos. No son participantes reales ni resultados del piloto. No ejecutes este seed sobre una base con datos reales del piloto.

## Garaje digital, asistente IA, 3D y verificacion ampliada

Modulo aditivo sobre la API y el cliente existentes. No reemplaza mapas,
busqueda, calendario, reservas, perfiles ni calificaciones.

### Que incluye

- **Garaje del cliente**: alta/edicion/archivo de autos y motos, kilometraje con
  confirmacion explicita si el valor es menor al registrado, placa y VIN
  privados, fotos privadas y recordatorios.
- **Cuatro vistas obligatorias**: frente, lado derecho, parte trasera y lado
  izquierdo. Se permiten fotos adicionales. Sin las cuatro vistas no se puede
  solicitar un modelo 3D.
- **Mantenimiento**: historial confirmado, productos/repuestos, intervalos
  opcionales indicados por el fabricante o el profesional, recordatorios por
  fecha/kilometraje y propuestas de profesionales que el propietario debe
  confirmar o rechazar.
- **Asistente en espanol**: responde con reglas deterministas por defecto
  (`AI_PROVIDER=rules`). No inventa intervalos universales ni fuentes: si no hay
  busqueda web configurada, lo dice y no guarda nada. Los borradores de
  mantenimiento quedan en el mensaje hasta que el usuario pulsa **Confirmar y
  guardar**; nunca se guardan automaticamente.
- **Modelo 3D**: adaptador de proveedor (`VEHICLE_3D_PROVIDER`). Incluye un
  proveedor **gratuito** (`hunyuan3d`, Hugging Face, sin tarjeta ni API key) y un
  contrato generico para servicios propios (`custom`). Requiere consentimiento
  explicito antes de enviar fotos y un maximo de intentos por vehiculo. Con
  `none` el modelo queda en estado `pending` con `providerConfigured=false`; no
  se simula un modelo. El visor interactivo web usa `model-viewer` solo cuando
  existe un modelo real; en nativo se muestra la vista previa del proveedor o un
  aviso. El propietario revisa el resultado y puede confirmarlo o rechazarlo; los
  modelos se conservan solo durante `VEHICLE_3D_RETENTION_DAYS`.
- **Verificacion profesional ampliada**: fotos del negocio y comprobante privado
  (`ProfessionalVerification`), envio a revision y revision administrativa. Al
  aprobar se sincroniza `ProfessionalProfile.verificationStatus=APPROVED` y el
  perfil se vuelve visible. La verificacion documental anterior sigue activa.

### Privacidad y reglas del servidor

- Placa, VIN, fotos, comprobantes y documentos se sirven solo mediante enlaces
  firmados de corta duracion (`ASSET_URL_TTL_SECONDS`), no como archivos
  publicos.
- El profesional ve unicamente los datos que el cliente autoriza al reservar
  (`sharePhotos`, `shareMileage`, `sharePlate`, `shareMaintenance`). No accede al
  historial privado completo sin consentimiento.
- El cliente ve siempre sus propios datos. Un administrador puede revisar
  expedientes para moderacion.
- Las reservas guardan una instantanea del vehiculo y los permisos de uso; los
  cambios posteriores del vehiculo no alteran la reserva.
- Toda propuesta de mantenimiento de un profesional nace como
  `pending_owner_confirmation`; solo el propietario puede convertirla en
  `confirmed` o rechazarla.

### Variables de entorno nuevas

Ver `.env.example` y `apps/api/.env.example`. Ninguna clave de proveedor debe
estar en el cliente.

| Variable | Valores | Efecto |
|---|---|---|
| `ASSET_URL_TTL_SECONDS` | 60-3600 | Duracion de enlaces firmados privados |
| `MAX_VEHICLE_PHOTOS` | 4-40 | Limite de fotos por vehiculo |
| `AI_PROVIDER` | `rules` / `openai_compatible` | Motor del asistente |
| `AI_API_KEY`, `AI_BASE_URL`, `AI_MODEL` | segun proveedor | Credenciales LLM |
| `WEB_SEARCH_PROVIDER` | `none` / `custom` | Fuentes verificables |
| `WEB_SEARCH_API_KEY`, `WEB_SEARCH_BASE_URL` | segun proveedor | Credenciales de busqueda |
| `WEB_SEARCH_MAX_RESULTS` | 1-10 | Maximo de fuentes citadas (por defecto 5) |
| `VEHICLE_3D_PROVIDER` | `none` / `custom` / `hunyuan3d` | Reconstruccion 3D |
| `VEHICLE_3D_API_KEY`, `VEHICLE_3D_API_URL` | segun proveedor | Credenciales 3D (en `hunyuan3d` la key es opcional) |
| `VEHICLE_3D_STEPS` | 1-100 | Pasos de generacion del proveedor gratuito (por defecto 10) |
| `VEHICLE_3D_OCTREE_RESOLUTION` | 16-512 | Detalle de malla del proveedor gratuito (por defecto 256) |
| `VEHICLE_3D_TIMEOUT_MS` | 30000-1800000 | Tiempo maximo de espera del proveedor gratuito |
| `VEHICLE_3D_MAX_ATTEMPTS` | 1-20 | Intentos de generacion por vehiculo |
| `VEHICLE_3D_RETENTION_DAYS` | 1-3650 | Dias que se conserva un modelo generado |
| `VEHICLE_IDENTIFICATION_PROVIDER` | `none` / `custom` | Identificacion por fotos |
| `VEHICLE_IDENTIFICATION_API_KEY`, `VEHICLE_IDENTIFICATION_API_URL` | segun proveedor | Credenciales de identificacion |
| `VEHICLE_PLATE_OCR_PROVIDER` | `none` / `custom` | Lectura automatica de placa |
| `VEHICLE_PLATE_OCR_API_KEY`, `VEHICLE_PLATE_OCR_API_URL` | segun proveedor | Credenciales OCR |

Con la configuracion por defecto (`rules`, `none`, `none`, `none`, `none`) todo
el modulo funciona sin credenciales externas, mostrando estados pendientes en
lugar de resultados falsos. Los archivos `.env.example` ya activan el proveedor
3D gratuito (`VEHICLE_3D_PROVIDER=hunyuan3d`).

### Reconstruccion 3D gratuita (Hunyuan3D)

No necesitas tarjeta ni API key. El adaptador usa el Space publico
[`tencent/Hunyuan3D-2mv`](https://huggingface.co/spaces/tencent/Hunyuan3D-2mv) de
Hugging Face, que recibe de 1 a 4 vistas y devuelve un archivo GLB.

```env
VEHICLE_3D_PROVIDER=hunyuan3d
VEHICLE_3D_API_URL=https://tencent-hunyuan3d-2mv.hf.space
VEHICLE_3D_API_KEY=
```

Pasos:

1. Guarda esas variables en `.env` (raiz) o `apps/api/.env` y reinicia la API
   con `npm run dev:api`.
2. En la app web sube las cuatro vistas obligatorias del vehiculo.
3. En **Modelo 3D** marca el consentimiento y pulsa **Solicitar modelo 3D**.
4. La API sube las fotos al Space, espera el resultado, descarga el `.glb` y lo
   guarda en `uploads/private` con enlace firmado. La vista se actualiza sola
   cada 8 segundos mientras el estado sea `processing`.
5. Cuando termina, el visor web (`model-viewer`) muestra el modelo y puedes
   **Confirmar** o **Rechazar** el resultado.

Notas importantes:

- Es un servicio **gratuito y comunitario**: puede tener cola de espera, cuota
  temporal de GPU o caidas. Si falla, la app muestra el error real y no inventa
  un modelo.
- El resultado del proveedor gratuito es una **malla sin textura** (geometria).
  La calidad depende de las fotos: usa buena luz, el vehiculo completo y las
  cuatro vistas centradas.
- Las fotos se envian a Hugging Face. Por eso el consentimiento explicito es
  obligatorio antes de generar el modelo.
- Opcional: define `VEHICLE_3D_API_KEY` con un token de Hugging Face para tener
  mas cuota. No es obligatorio para el Space publico.
- Si el Space deja de estar disponible, puedes apuntar `VEHICLE_3D_API_URL` a
  otro Space compatible con la funcion `shape_generation` o usar
  `VEHICLE_3D_PROVIDER=custom` con tu propio servicio.
- Ajusta `VEHICLE_3D_STEPS` y `VEHICLE_3D_OCTREE_RESOLUTION` si quieres mas
  detalle (mas lento) o menos detalle (mas rapido).

### Contratos de proveedores externos

Los adaptadores son genericos: cualquier servicio que cumpla estos contratos
puede activarse cambiando las variables `*_PROVIDER=custom` y reiniciando la API.
La API envia `Authorization: Bearer <API_KEY>`.

- **LLM** (`AI_PROVIDER=openai_compatible`): compatible con `POST {AI_BASE_URL}/chat/completions`
  y el formato OpenAI (`messages`, `model`, `response_format`).
- **Busqueda web**: `POST {WEB_SEARCH_BASE_URL}/search`
  con `{ query, maxResults, context }`; responde
  `{ results: [{ title, url, organization, date, dataUsed }] }`.
- **OCR de placa**: `POST {VEHICLE_PLATE_OCR_API_URL}/ocr/plate`
  con `{ image: { data: <base64>, mimeType } }`; responde
  `{ plate, rawText, confidence, notes }`.
- **Identificacion**: `POST {VEHICLE_IDENTIFICATION_API_URL}/identify`
  con `{ vehicleId, declared, images: [{ id, key, url, view, mimeType }] }`;
  responde `{ make, model, type, color, year, confidence, notes }`.
- **Reconstruccion 3D**: `POST {VEHICLE_3D_API_URL}/reconstruct`
  con `{ vehicleId, images: [{ id, key, url, view, mimeType }] }`; responde
  `{ jobId, status }`. Luego `GET {VEHICLE_3D_API_URL}/jobs/:jobId` responde
  `{ status: 'ready', modelUrl, previewUrl, format: 'glb'|'gltf' }` o
  `{ status: 'failed', message }`.

`images[].url` es un enlace firmado temporal generado con `API_BASE_URL`; el
proveedor debe poder alcanzar esa URL. En produccion configura `API_BASE_URL`
con la direccion publica de la API. El `modelUrl` debe ser una URL `https`
accesible desde el navegador (el visor web carga el GLB directamente).

### Ejemplo con Gemini para el asistente

Gemini expone un endpoint compatible con OpenAI, asi que el chatbot funciona sin
cambiar codigo:

```env
AI_PROVIDER=openai_compatible
AI_API_KEY=tu-api-key-de-gemini
AI_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai
AI_MODEL=gemini-4-hydrogen
```

Puedes listar los modelos disponibles para tu clave con:

```bash
curl https://generativelanguage.googleapis.com/v1beta/openai/models \
  -H "Authorization: Bearer TU_API_KEY"
```

Importante: la API de Gemini **no genera mallas 3D** (`.glb`/`.gltf`) a partir de
fotos de un vehiculo. Los modelos de mundo interactivo (Genie) generan video en
tiempo real, no un modelo 3D editable de tu auto. Para la reconstruccion 3D usa
el proveedor gratuito `hunyuan3d` descrito arriba, o un servicio especializado
(Meshy, Tripo, Luma, COLMAP/OpenMVS) mediante `VEHICLE_3D_PROVIDER=custom`.

### Flujo web del cliente

- **Placa**: se puede escribir a mano o enviar una foto desde la camara del
  navegador o la galeria. Si el OCR no esta configurado, la API responde
  `providerConfigured=false` y no inventa caracteres; la foto queda guardada y
  la placa se escribe manualmente. Cualquier lectura detectada debe revisarse y
  guardarse con el boton **Guardar placa**.
- **Identificacion por fotos**: la sugerencia (marca, modelo, ano, color, tipo)
  se muestra con su nivel de confianza y solo se aplica si el propietario pulsa
  **Aplicar datos sugeridos**. Sin proveedor se informa que no esta configurada.
- **Captura de vistas**: cada vista obligatoria y adicional tiene guia de
  encuadre y botones **Camara** / **Galeria**. En web la camara usa la API del
  navegador; si no esta disponible, se usa la galeria.
- **Modelo 3D**: antes de solicitar el modelo se debe marcar el consentimiento
  de envio de fotos a un proveedor externo. Se muestran intentos, fecha de
  retencion y estado; mientras el proveedor trabaja, la vista se actualiza sola
  cada 8 segundos. Con `hunyuan3d` el resultado es una malla sin textura y, al
  terminar, el propietario puede **Confirmar** o **Rechazar** el resultado; queda
  registrado en auditoria.
- **Asistente**: preguntas sugeridas, indicador de escritura, fuentes
  cliqueables, edicion del borrador antes de confirmar y eliminacion de la
  conversacion (sin borrar mantenimientos ya confirmados).

### Endpoints principales

- `GET/POST /api/vehicles`, `GET/PATCH/DELETE /api/vehicles/:id`
- `PATCH /api/vehicles/:id/mileage`, `POST /api/vehicles/:id/plate`
- `POST /api/vehicles/:id/photos`, `DELETE /api/vehicles/media/:mediaId`
- `POST /api/vehicles/:id/plate/ocr` (foto de placa, requiere proveedor OCR)
- `POST/GET /api/vehicles/:id/3d-model`, `POST /api/vehicles/:id/3d-model/confirm`
- `POST /api/vehicles/:id/identify`
- `GET/POST /api/vehicles/:id/maintenance`
- `GET /api/vehicles/:id/recommendations`, `GET /api/vehicles/:id/reminders`
- `POST /api/vehicles/maintenance/:recordId/confirm|reject`
- `GET/POST /api/assistant/vehicles/:id/conversations`
- `GET /api/assistant/vehicles/:id/suggestions`
- `GET/DELETE /api/assistant/conversations/:conversationId`
- `POST /api/assistant/conversations/:conversationId/messages`
- `PATCH /api/assistant/messages/:messageId/draft`
- `POST /api/assistant/messages/:messageId/confirm|cancel`
- `GET/POST /api/professional-verifications/me/...`
- `GET/PATCH /api/admin/professional-verifications`
- `POST /api/bookings/:id/maintenance-proposals`

### Pruebas del modulo

`apps/api/src/services/garage.test.ts` cubre:

- acceso a vehiculo ajeno (403),
- confirmacion explicita para kilometraje menor,
- borrador del asistente sin guardado hasta confirmar,
- edicion de borrador pendiente y borrado de conversacion sin tocar el historial,
- asistente sin intervalos ni fuentes inventadas,
- preguntas sugeridas basadas solo en datos reales del vehiculo,
- exigencia de las cuatro vistas, consentimiento y estado 3D pendiente sin simular,
- OCR de placa e identificacion por fotos sin proveedor: no inventan datos,
- busqueda web sin proveedor: devuelve lista vacia,
- recordatorios solo desde intervalos indicados,
- propuesta profesional pendiente y confirmacion/rechazo por el dueno,
- respeto de los datos compartidos en una reserva,
- verificacion del negocio con documentos privados y sincronizacion del perfil.

```bash
npm run test:api
```

## Prediccion de demanda (regresion lineal)

El panel del administrador incluye la pestana **Prediccion**, basada en el
prototipo de ciencia de datos de SkillFinder. Calcula una regresion lineal por
tipo de servicio (mecanicos, chaperos, gomeros y electricistas) y proyecta las
solicitudes de los siguientes meses.

### Que muestra

- Totales mensuales por categoria y servicio mas solicitado del periodo.
- Tendencia (`creciente`, `decreciente` o `estable`), pendiente mensual,
  intercepto, R², R² ajustado y confianza del ajuste para cada categoria.
- Proyeccion del proximo mes y de 1, 3 o 6 meses, con rango aproximado del 95%
  y escenarios pesimista, base y optimista.
- Grafico con historico, recta de regresion y puntos proyectados.
- Tabla mensual, recomendaciones automaticas y explicacion del metodo.

### Diagnostico estadistico completo

- **Bondad de ajuste**: R², R² ajustado y error estandar residual.
- **Errores**: MAE, MSE, RMSE y MAPE del ajuste.
- **Inferencia**: error estandar de pendiente e intercepto, estadistico t,
  p-valor, estadistico F, intervalo de confianza del 95% para pendiente e
  intercepto y clasificacion de significancia.
- **Residuos**: grafico de barras, residuo estandarizado, suma y maximo de
  residuos, y deteccion de valores atipicos (|residuo estandarizado| > 2).
- **Autocorrelacion**: estadistico Durbin-Watson.
- **Backtesting**: entrena con los primeros meses y valida contra los ultimos
  meses reales, reportando MAE, RMSE y MAPE fuera de muestra.
- **Escenarios**: proyeccion pesimista, base y optimista a partir del intervalo
  de prediccion.
- **Resumen global**: categorias significativas, R²/MAPE promedio, mejor y peor
  ajuste, total de atipicos y MAPE de validacion.

### Fuentes de datos

- **Reservas reales**: agrega las reservas por mes y categoria. La fecha usada
  puede ser la del servicio (`startAt`) o la de la solicitud (`createdAt`).
- **Serie historica**: observaciones mensuales administradas desde el panel. Se
  usa cuando la plataforma todavia no acumula suficientes meses de reservas.
- **Automatico**: usa reservas reales si hay al menos 3 meses con datos; si no,
  usa la serie historica.

La serie historica se puede administrar por completo desde la pantalla: agregar,
editar y eliminar observaciones por mes y categoria. Cada combinacion mes +
categoria es unica. Tambien se puede cargar una **serie de ejemplo** basada en el
prototipo; se guarda marcada como `DEMO` para que nunca se confunda con reservas
reales, y puede limpiarse en cualquier momento. El seed tambien la carga solo si
no existe historial previo.

La pantalla permite **exportar el analisis en CSV** con resumen, historico,
proyecciones, residuos y validacion. La API expone el mismo reporte en
`/api/admin/analytics/demand-forecast/export`.

### Endpoints

- `GET /api/admin/analytics/demand-forecast?source=auto|bookings|manual&basis=service|request&months=3..36&horizon=1..12`
- `GET /api/admin/analytics/demand-forecast/export` (mismos parametros, devuelve CSV)
- `GET /api/admin/analytics/demand-observations?months=1..120`
- `POST /api/admin/analytics/demand-observations` (`{ "month": "2026-01", "categoryCode": "MEC", "requests": 42, "source": "MANUAL" }`)
- `PUT /api/admin/analytics/demand-observations/:id`
- `DELETE /api/admin/analytics/demand-observations/:id`
- `POST /api/admin/analytics/demand-observations/demo` (`{ "months": 12 }`)
- `DELETE /api/admin/analytics/demand-observations`

Todos requieren rol `ADMIN`. Las predicciones son estimaciones estadisticas: si
hay pocos meses o el R² es bajo, la interfaz lo advierte y no presenta el
resultado como una certeza.

### Pruebas del modulo

```bash
npm run test:api
```

Incluye pruebas del calculo de regresion (pendiente, intercepto, R², R² ajustado,
MAE/RMSE/MAPE, intervalos de confianza, p-valores, backtesting, series constantes
y predicciones no negativas), del flujo administrativo (carga de la serie de
ejemplo, modo automatico, CRUD de observaciones, exportacion CSV, limpieza y
validacion de parametros).

## Pruebas

```bash
npm run test:api
```

Incluye pruebas unitarias de calculo de franjas y una prueba de concurrencia
que dispara solicitudes simultaneas por los mismos bloques y verifica que solo
una reserva se confirme (`docs/tests/`).

## Decisiones y pendientes

Ver:

- `docs/decisions/ADR-001-stack-y-arquitectura.md`
- `docs/decisions/ADR-002-reservas-atomicas.md`
- `docs/decisions/ADR-003-mapas.md`
- `docs/pendientes.md` (DP-01 a DP-15 de la especificacion)

## Estado del MVP

Implementado el flujo completo: registro por rol, perfiles, catalogo, mapa,
horarios, disponibilidad, reservas atomicas con idempotencia y expiracion,
mensajes de reserva, recordatorios, reseñas bidireccionales, reputacion de
clientes, verificacion de correo/telefono por codigo, contenido editable,
ranking semanal, calendario dia/semana/mes, notificaciones, verificacion
documental, moderacion, auditoria y panel administrativo. Los proveedores
externos (correo, push, almacenamiento en la nube) funcionan con adaptadores
`console`/`local` y quedan listos para configurarse.

## Ejecucion local sin Docker (Windows)

Si Docker Desktop o WSL no funcionan, sigue [`INICIAR_LOCAL_SIN_DOCKER.md`](./INICIAR_LOCAL_SIN_DOCKER.md). Esta modalidad instala MongoDB como servicio de Windows y ejecuta API, Prometheus y Grafana directamente en el equipo, sin Docker.
