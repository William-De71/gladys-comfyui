# Gladys ComfyUI

[English](README.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · **Español**

[![Licencia: Apache-2.0](https://img.shields.io/badge/licencia-Apache--2.0-blue.svg)](LICENSE)
[![Última versión](https://img.shields.io/github/v/release/William-De71/gladys-comfyui?sort=semver)](https://github.com/William-De71/gladys-comfyui/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/William-De71/gladys-comfyui/release.yml?branch=main&label=CI)](https://github.com/William-De71/gladys-comfyui/actions/workflows/release.yml)
[![Gladys](https://img.shields.io/badge/Gladys-%E2%89%A5%205.3.0-2f6fb5)](https://gladysassistant.com)

![ComfyUI para Gladys Assistant](cover.jpg)

Integración externa de [Gladys Assistant](https://gladysassistant.com) para **ComfyUI**, la herramienta libre de generación de imágenes que ejecutas en tu propio ordenador: Gladys le pide imágenes desde las escenas y el panel, y las muestra como una cámara. Todo se queda en tu red: sin nube, sin cuenta, sin clave de API.

Documentación de usuario: [English](docs/en.md) · [Français](docs/fr.md) · [Deutsch](docs/de.md) · [Español](docs/es.md).

No afiliada a Comfy Org. Probada con un ComfyUI 0.47.0 real (en el procesador, con un workflow sin modelo); aún no con una tarjeta gráfica y un checkpoint real.

## Funciones

- **Generar una imagen** desde una escena o un formulario del panel: un workflow integrado de texto a imagen para checkpoints Stable Diffusion 1.5 y SDXL, o hasta **tres workflows propios** (Flux, LoRA, ampliación…) exportados con «Exportar (API)».
- Tu texto va donde el workflow indica `{{prompt}}` (y `{{negative_prompt}}`), si no en los codificadores de texto conectados al sampler; cada sampler recibe la semilla de la generación (aleatoria, o la que des).
- **Un dispositivo**: la última imagen como imagen de cámara (lista para «Enviar una imagen de cámara»), el estado, la cola y la duración de la última generación.
- **2 disparadores de escena**, **3 acciones de escena** y **3 widgets** (abajo), un botón **Probar la conexión** que lista los checkpoints y comprueba tus workflows.
- En directo: el WebSocket de ComfyUI dice cuándo está lista una imagen y cómo va la generación; reconexión progresiva cuando el ordenador entra en reposo.
- Cuatro idiomas en todo: inglés, francés, alemán, español.

## Funcionamiento

![Arquitectura: el contenedor de la integración habla con Gladys y, en la red local, con el servidor ComfyUI de tu ordenador (ilustración)](docs/assets/architecture.svg)

```mermaid
flowchart LR
  G[(Gladys)] -- "REST /api/integration/v1/* + WebSocket" --> I[contenedor gladys-comfyui]
  I -- "dispositivo, imagen de cámara, eventos de escena, widgets" --> G
  I -- "POST /prompt, GET /history, /queue, /view?preview=jpeg" --> C[servidor ComfyUI :8188]
  C -- "WebSocket /ws: status, progress, execution" --> I
  S[(/data: state.json, images/)] -- "generaciones ya tratadas, últimas 12 imágenes" --> I
```

De una escena a una imagen:

```mermaid
sequenceDiagram
  participant U as Usuario
  participant G as Gladys
  participant I as Integración
  participant C as ComfyUI
  U->>G: Descubrir, añadir «ComfyUI»
  G->>I: acción de escena generate_image («nuestra casa bajo la nieve»)
  I->>C: POST /prompt (workflow + texto + semilla + rama de vista previa)
  C-->>I: WebSocket: execution_start, progress 10/25…
  C-->>I: WebSocket: status, cola vacía
  I->>C: GET /history, GET /view?preview=jpeg
  I->>G: imagen de cámara del dispositivo ComfyUI
  I-->>G: salidas de la acción: done, semilla, duración, dirección de la imagen
  G->>G: la escena envía la imagen de cámara por Telegram
```

### Transporte

`transports: ["local"]`: la integración solo habla con el servidor ComfyUI cuya dirección das, por HTTP y WebSocket en tu red. Tus textos e imágenes nunca salen de tu casa. `/data` guarda las generaciones ya tratadas (un reinicio nunca dispara dos veces), las 12 últimas generaciones y su pequeño JPEG.

## Dispositivos y funciones

| Función                          | Categoría / tipo             | Unidad | Notas                                            |
| -------------------------------- | ---------------------------- | ------ | ------------------------------------------------ |
| Última imagen                    | `camera` / `image`           | —      | JPEG ≤ 110 KB, desde una vista previa de 0,25 MP |
| Estado                           | `text` / `text`              | —      | En reposo, Generando, Sin conexión…              |
| Cola                             | `counter-sensor` / `integer` | —      | generaciones en curso y en espera                |
| Duración de la última generación | `duration` / `decimal`       | s      | de la última generación terminada                |

Un dispositivo por integración (el servidor de la configuración). Todas las funciones son de solo lectura.

## Disparadores, acciones de escena y widgets

![Ilustración generada de los tres widgets: la imagen generada con sus botones «Generar» y «Variante», las últimas imágenes y el servidor ComfyUI — no es una captura de pantalla](docs/assets/widgets.es.png)

Widgets:

- **Imagen generada**: la última imagen, su texto, el estado (con el porcentaje de la generación en curso), **Generar** (un formulario: texto, workflow, semilla) y **Variante** (mismo texto, nueva semilla).
- **Últimas imágenes**: las 12 últimas imágenes en cuadrícula, una insignia (duración, error, detenida), el detalle al tocar (texto, workflow, semilla, duración, error, archivo).
- **Servidor ComfyUI**: cola, VRAM y RAM libres, última duración, versión y tarjeta gráfica, **Detener**, **Vaciar la cola**, **Liberar memoria**.

Disparadores: **Una imagen está lista**, **Una generación falla** — para las imágenes pedidas desde el panel o hechas en ComfyUI (filtros: pedida por, workflow). Una imagen pedida por una escena nunca los dispara: la escena ya tiene el resultado en las salidas de su acción, y una escena ligada a «una imagen está lista» que genera una imagen entraría en bucle.

Acciones: **Generar una imagen** (texto, prompt negativo, workflow, semilla, esperar hasta 105 s; salidas: estado, identificador, semilla, duración, dirección de la imagen completa), **Detener la generación** (y vaciar la cola), **Liberar la memoria de ComfyUI** (descargar los modelos).

Ejemplos:

- Cada mañana a las 7 → generar «nuestra casa bajo {{el tiempo}}, acuarela» y mostrarla en el panel.
- Cuando llaman a la puerta en Navidad → generar una tarjeta de Navidad y enviar la imagen de cámara por Telegram.
- Cuando arranca el PC de juegos → liberar la memoria de ComfyUI.

## Requisitos

- Gladys Assistant **5.3.0** o posterior (las instancias anteriores no pueden instalarla).
- Un servidor ComfyUI accesible desde Gladys: iniciado con `--listen` (por ejemplo `python main.py --listen 0.0.0.0`), puerto 8188 por defecto.
- Para el workflow integrado: un checkpoint Stable Diffusion 1.5 o SDXL en `models/checkpoints`. Para lo demás: tu propio workflow.

## Instalación

- **Desde la tienda**: Integraciones → ComfyUI → Instalar.
- **Desde la URL del repositorio**: Integraciones → integración externa → `https://github.com/William-De71/gladys-comfyui`.
- **Modo desarrollador**: ejecuta `npm start` con las variables que da Gladys (ver Desarrollo).

## Configuración

| Campo o botón                        | Por defecto | Significado                                                  |
| ------------------------------------ | ----------- | ------------------------------------------------------------ |
| Dirección del servidor ComfyUI       | —           | Obligatorio, `http://192.168.1.20:8188`                      |
| Token de acceso (opcional)           | —           | Token Bearer de un proxy inverso, secreto                    |
| Checkpoint                           | el primero  | Workflow integrado: archivo de `models/checkpoints`          |
| Ancho, alto                          | 1024        | Workflow integrado, 64 a 2048 px                             |
| Pasos, escala CFG                    | 25, 7       | Workflow integrado                                           |
| Sampler, planificador                | euler       | Workflow integrado                                           |
| Prompt negativo                      | blurry…     | Salvo que una escena diga otra cosa                          |
| Workflow 1 a 3, y su nombre          | —           | El JSON de «Exportar (API)»                                  |
| Seguir todas las imágenes de ComfyUI | sí          | Mostrar también las imágenes hechas en ComfyUI, disparadores |
| Idioma de los textos del dispositivo | automático  | Nombres de las funciones y estado                            |
| Probar la conexión                   | —           | Versión, checkpoints, estado de tus workflows                |

## Uso

1. Introduce la dirección del servidor y pulsa **Probar la conexión** (Integraciones → ComfyUI → Configuración).
2. **Descubrir**, luego añade el dispositivo **ComfyUI**.
3. Añade los widgets **Imagen generada**, **Últimas imágenes** y **Servidor ComfyUI** a un panel.
4. Crea escenas con las acciones y los disparadores; «Enviar una imagen de cámara» envía la última imagen del dispositivo ComfyUI.

## Desarrollo

```bash
npm install
npm test                       # node --test, nunca toca la red
npm run lint                   # ESLint
npm run format:check           # Prettier
npx github:GladysAssistant/integration-store . --skip-image-check
scripts/build-cover.sh         # cover.jpg desde docs/assets/cover.svg
docs/illustrations/render.sh   # docs/assets/widgets.<idioma>.png
```

En local, el SDK lee `GLADYS_HOST_API_URL`, `GLADYS_INTEGRATION_TOKEN` y `GLADYS_INTEGRATION_SELECTOR` (dados por Gladys en modo desarrollador), y la integración lee `TZ` (primera estimación del idioma). `DEBUG=gladys-integration-sdk` muestra los registros del SDK. Un ComfyUI de prueba funciona en el procesador: `python main.py --cpu --listen`; un workflow `EmptyImage → SaveImage` con `{{prompt}}` en el prefijo del archivo no necesita ningún modelo.

Las pruebas cubren el cliente (rutas, token, vista previa de `/view`, errores), los workflows (grafo integrado, workflows pegados y sus errores, marcadores, codificadores de texto a través del guiado Flux, semillas, rama de vista previa, entradas del historial), el dispositivo (campos que exige el Descubrimiento, pares categoría / tipo), los eventos de escena, los widgets (`validateWidgetContent`, `validateWidgetImage`), el manifiesto, los cuatro idiomas, el script de publicación y toda la integración contra el Gladys falso del SDK, un cliente falso y un WebSocket falso (generación desde escenas y widgets, disparadores, sin bucle, calidad JPEG, sin conexión, token rechazado, reconexión, reinicio). `test/structure.test.js` congela cada clave guardada por los usuarios.

## Proceso de publicación

![Pipeline de publicación (ilustración)](docs/assets/release-pipeline.svg)

Cada fusión en `main` lanza la CI y luego calcula la versión a partir de los [Conventional Commits](https://www.conventionalcommits.org/es/) desde la última etiqueta: `feat` → menor, `fix` / `perf` → parche, `!` o `BREAKING CHANGE` → mayor (una menor antes de 1.0.0); `docs`, `chore`, `ci`, `test`, `style`, `refactor`, `build` solos no publican nada. Se genera la sección del changelog, se sube la etiqueta, se construye la imagen multiarquitectura, luego `main` recibe el commit de publicación, se crea la GitHub Release y un último job comprueba la imagen pública, el validador de la tienda y el topic.

- El título de la pull request se convierte en el commit squash y luego en la línea del changelog: escríbelo en inglés, para el usuario (`pr-title.yml` lo comprueba). Nunca edites `CHANGELOG.md` a mano.
- La 1.0.0 es una decisión: Actions → Release → Run workflow con `release-as: 1.0.0`. `dry-run` muestra la versión y las notas sin publicar nada.
- **Rama protegida**: los rulesets exigen una pull request en `main` y bloquean las etiquetas `v*`; solo pasan el mantenedor y las deploy keys. La publicación sube con la deploy key del entorno `release` (secreto `RELEASE_DEPLOY_KEY`, solo `main`): una ejecución desde otra rama nunca la obtiene. `build.yml` y `github-release.yml` no arrancan con una etiqueta: la publicación los llama, o lánzalos a mano (Actions → Run workflow, con `version` para la imagen) para terminar una publicación.
- Tras la primera publicación, haz público el paquete de `ghcr.io` (Package settings → Change visibility), o Gladys no podrá descargarlo.

## Solución de problemas

Ver [docs/es.md](docs/es.md#solución-de-problemas). Informa de los problemas con las versiones de Gladys, de la integración y de ComfyUI, tu tarjeta gráfica, el resultado de «Probar la conexión» y los registros de la integración. Nunca pegues tu token de acceso.

## Contribuir

Las issues y pull requests son bienvenidas. Ejecuta `npm run format:check && npm run lint && npm test` antes de abrir una pull request, y deja sin cambios cada identificador externo y cada clave guardada (ver [CLAUDE.md](CLAUDE.md)).

## Seguridad

Ver [SECURITY.md](SECURITY.md): informa de las vulnerabilidades en privado. ComfyUI no tiene autenticación propia: cualquiera en tu red que alcance el puerto 8188 puede usarlo, con o sin Gladys. Mantenlo en tu red local (nunca lo abras a Internet), o ponlo detrás de un proxy inverso que pida un token y da ese token a la integración (un campo `secret`: nunca registrado, nunca escrito en `/data`).

## Capturas pendientes

Las imágenes de arriba son ilustraciones, no capturas de pantalla. Las capturas reales irán en `docs/assets/screenshots/` (PNG, 1280 × 800): `configuration.png` (dirección y «Probar la conexión»), `discovery.png`, `device.png` (la cámara del dispositivo ComfyUI), `scene.png` (la acción «Generar una imagen»).

## Licencia

[Licencia Apache 2.0](LICENSE) — ver también [NOTICE](NOTICE). ComfyUI es un proyecto de Comfy Org (GPL-3.0); sus rutas vienen de su código fuente y de su `openapi.yaml`, no se copió ningún código. Gracias a la documentación y al SDK de Gladys.
