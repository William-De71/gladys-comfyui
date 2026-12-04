# ComfyUI

## Presentación

Esta integración conecta Gladys con **ComfyUI**, la herramienta libre de generación de imágenes que ejecutas en tu propio ordenador. Gladys le pide imágenes desde tus escenas y el panel, y muestra la última como una cámara: en un panel, en una notificación, por Telegram con «Enviar una imagen de cámara».

Todo se queda en tu red: Gladys habla con tu servidor ComfyUI por HTTP y WebSocket, sin nube, sin cuenta y sin clave de API.

Lo que obtienes:

- el dispositivo **ComfyUI**: la última imagen (cámara), el estado, la cola, la duración de la última generación;
- tres widgets: la **Imagen generada** (con un formulario «Generar»), las **Últimas imágenes** en cuadrícula, el **Servidor ComfyUI** (cola, memoria libre, detener);
- dos disparadores de escena: **Una imagen está lista**, **Una generación falla**;
- tres acciones de escena: **Generar una imagen**, **Detener la generación**, **Liberar la memoria de ComfyUI**.

## Requisitos

- Gladys Assistant 5.3.0 o posterior.
- ComfyUI instalado en un ordenador de tu red, idealmente con una tarjeta gráfica (NVIDIA, AMD o Apple Silicon). Inícialo con `--listen` para que Gladys lo alcance, por ejemplo `python main.py --listen 0.0.0.0` (puerto 8188 por defecto).
- Para el workflow integrado, un checkpoint Stable Diffusion 1.5 o SDXL en la carpeta `models/checkpoints` de ComfyUI. Flux, el vídeo y los demás modelos funcionan con tus propios workflows.

ComfyUI no tiene contraseña: cualquiera en tu red puede usarlo. Nunca abras su puerto a Internet.

## Configuración

1. **Dirección del servidor ComfyUI**: la dirección IP del ordenador y el puerto, por ejemplo `http://192.168.1.20:8188`.
2. **Token de acceso**: déjalo vacío, salvo que tu ComfyUI esté detrás de un proxy inverso que pida un token `Authorization: Bearer`.
3. **Workflow integrado**: el checkpoint (vacío: el primero del servidor), el tamaño, los pasos, la escala CFG, el sampler, el planificador y el prompt negativo. Los valores por defecto sirven para SDXL.
4. **Tus propios workflows** (hasta tres): en ComfyUI, abre el workflow y luego **Workflow → Exportar (API)**. Abre el archivo guardado con un editor de texto, cópialo todo, pégalo en el campo y da un nombre al workflow. Gladys pone tu texto donde el workflow indica `{{prompt}}` (escríbelo en el cuadro de texto de tu workflow antes de exportar), si no en el nodo de texto conectado al sampler; el prompt negativo va en `{{negative_prompt}}` o en el nodo de texto negativo; cada sampler recibe la semilla.
5. **Seguir todas las imágenes de ComfyUI**: mostrar también las imágenes que haces desde ComfyUI y lanzar «Una imagen está lista» para ellas.
6. Pulsa **Probar la conexión**: muestra la versión, la tarjeta gráfica, los checkpoints y el estado de cada uno de tus workflows.

## Uso

### Dispositivos

Abre **Descubrir** y añade el dispositivo **ComfyUI**. Sus funciones:

- **Última imagen**: una cámara, actualizada con cada nueva imagen (un pequeño JPEG de unos 512 × 512 px; la imagen completa se queda en la carpeta `output` de ComfyUI);
- **Estado**: En reposo, Generando, Sin conexión, Acceso denegado;
- **Cola**: las imágenes en generación y en espera;
- **Duración de la última generación**, en segundos.

### Widgets del panel

![Ilustración generada de los tres widgets: la imagen generada con sus botones «Generar» y «Variante», las últimas imágenes en cuadrícula y el servidor ComfyUI — no es una captura de pantalla](https://raw.githubusercontent.com/William-De71/gladys-comfyui/main/docs/assets/widgets.es.png)

- **Imagen generada**: la última imagen y su texto, el avance de la imagen en curso, **Generar** (escribe un texto, elige un workflow y, si quieres, una semilla) y **Variante** (el mismo texto con una nueva semilla).
- **Últimas imágenes**: las 12 últimas imágenes; toca una para ver su texto, workflow, semilla, duración y nombre de archivo.
- **Servidor ComfyUI**: cola, memoria libre de la tarjeta gráfica y del ordenador, última duración, versión y los botones **Detener**, **Vaciar la cola** y **Liberar memoria**.

### Escenas

Acción **Generar una imagen**: el texto (las variables de escena funcionan), el prompt negativo (vacío: el de la configuración), el workflow, la semilla (vacía: una imagen nueva cada vez) y «Esperar la imagen». La acción espera hasta 105 segundos y luego da el estado (`done` o `queued`), el identificador, la semilla, la duración y la dirección de la imagen completa. Pasados 105 segundos la escena sigue, y la imagen llega a la cámara cuando está lista. Para enviarla, añade «Enviar una imagen de cámara» con el dispositivo ComfyUI después de la acción.

Acción **Detener la generación**: detiene la imagen en curso y vacía la cola si lo pides.

Acción **Liberar la memoria de ComfyUI**: descarga los modelos de la tarjeta gráfica, antes de un juego por ejemplo.

Disparadores **Una imagen está lista** y **Una generación falla**: para las imágenes pedidas desde el panel o hechas en ComfyUI (filtros: pedida por, workflow). Una imagen pedida por una escena nunca los dispara, para que una escena no pueda llamarse a sí misma en bucle: esa escena ya tiene el resultado en las salidas de su acción.

Ejemplos:

- Cada mañana a las 7 → generar «nuestra casa bajo la nieve, acuarela» con el workflow integrado → mostrar el widget Imagen generada en la tableta de la cocina.
- Cuando llaman a la puerta en Navidad → generar una tarjeta de Navidad → enviar la imagen de cámara de ComfyUI por Telegram.
- Cuando arranca el ordenador de juegos → liberar la memoria de ComfyUI.

### Transporte

Solo en local: Gladys habla con la dirección que diste, por HTTP y WebSocket. Tus textos e imágenes nunca salen de tu casa. La integración guarda las 12 últimas imágenes (pequeño JPEG) y las generaciones ya tratadas en su propia carpeta `/data`.

## Solución de problemas

- **«ComfyUI no responde»**: comprueba la dirección y el puerto, que ComfyUI esté en marcha y que se iniciara con `--listen` (sin él, solo responde en el propio ordenador). Un cortafuegos en el ordenador también puede bloquear el puerto 8188.
- **«Ningún checkpoint en models/checkpoints»**: pon un checkpoint en esa carpeta y reinicia ComfyUI, o usa tu propio workflow.
- **«Value not in list» al generar**: el checkpoint o un modelo citado en un workflow no está en el servidor; «Probar la conexión» lista los checkpoints.
- **«guardado en el formato de la interfaz»**: el workflow se guardó con «Guardar» o «Exportar»; usa **Exportar (API)**.
- **«ningún lugar para el texto»**: escribe `{{prompt}}` en el cuadro de texto de tu workflow, vuelve a exportarlo con Exportar (API) y pégalo de nuevo.
- **La acción responde «queued»**: la imagen tardó más de 105 segundos; aparecerá en la cámara cuando esté lista. Reduce el tamaño o los pasos para una imagen más rápida.
- **Ninguna imagen en la cámara**: una imagen muy grande hecha en el propio ComfyUI puede seguir siendo demasiado pesada, incluso en JPEG de baja calidad; las imágenes que pide Gladys siempre caben (añade una pequeña vista previa al workflow).
- **«Acceso denegado»**: el proxy inverso rechazó el token; revísalo en la configuración.
