// -----------------------------------------------------------------------------
// Texts of the integration, in English, French, German and Spanish (English
// fallback).
//
// The manifest carries its own labels; these are the texts the code writes at
// runtime: feature names, device status, widget contents, toasts, messages of
// the Configuration screen. Vocabulary of the Gladys interface: appareil /
// Gerät / dispositivo, scène / Szene / escena; ComfyUI words as its users say
// them: workflow, checkpoint, prompt (texte / Text / texto), seed (graine /
// Seed / semilla), file d'attente / Warteschlange / cola.
// -----------------------------------------------------------------------------

const LANGUAGES = ['en', 'fr', 'de', 'es'];

const TEXTS = {
  // feature names (Discovery, device page)
  feature_image: {
    en: 'Last image',
    fr: 'Dernière image',
    de: 'Letztes Bild',
    es: 'Última imagen',
  },
  feature_status: { en: 'Status', fr: 'État', de: 'Status', es: 'Estado' },
  feature_queue: {
    en: 'Queue',
    fr: "File d'attente",
    de: 'Warteschlange',
    es: 'Cola',
  },
  feature_last_duration: {
    en: 'Last generation time',
    fr: 'Durée de la dernière génération',
    de: 'Dauer der letzten Generierung',
    es: 'Duración de la última generación',
  },

  // device status (text feature)
  device_idle: { en: 'Idle', fr: 'Au repos', de: 'Bereit', es: 'En reposo' },
  device_running: { en: 'Generating', fr: 'Génération en cours', de: 'Generiert', es: 'Generando' },
  device_offline: { en: 'Offline', fr: 'Hors ligne', de: 'Offline', es: 'Sin conexión' },
  device_unconfigured: {
    en: 'Not configured',
    fr: 'Non configuré',
    de: 'Nicht eingerichtet',
    es: 'Sin configurar',
  },
  device_refused: {
    en: 'Access refused',
    fr: 'Accès refusé',
    de: 'Zugriff verweigert',
    es: 'Acceso denegado',
  },

  // Configuration screen
  statusUnconfigured: {
    en: 'Enter the address of your ComfyUI server (for example http://192.168.1.20:8188).',
    fr: "Saisissez l'adresse de votre serveur ComfyUI (par exemple http://192.168.1.20:8188).",
    de: 'Gib die Adresse deines ComfyUI-Servers ein (zum Beispiel http://192.168.1.20:8188).',
    es: 'Introduce la dirección de tu servidor ComfyUI (por ejemplo http://192.168.1.20:8188).',
  },
  statusRefused: {
    en: 'The server refused the access token (HTTP 401/403). Check the token of your reverse proxy.',
    fr: "Le serveur a refusé le jeton d'accès (HTTP 401/403). Vérifiez le jeton de votre proxy inverse.",
    de: 'Der Server hat das Zugriffstoken abgelehnt (HTTP 401/403). Prüfe das Token deines Reverse-Proxys.',
    es: 'El servidor rechazó el token de acceso (HTTP 401/403). Revisa el token de tu proxy inverso.',
  },
  statusOffline: {
    en: 'ComfyUI does not answer at {host} ({error}). Is it started with --listen?',
    fr: 'ComfyUI ne répond pas sur {host} ({error}). Est-il lancé avec --listen ?',
    de: 'ComfyUI antwortet nicht unter {host} ({error}). Wurde es mit --listen gestartet?',
    es: 'ComfyUI no responde en {host} ({error}). ¿Se inició con --listen?',
  },
  statusOk: {
    en: 'Connected to ComfyUI {version} at {host} ({device}).',
    fr: 'Connecté à ComfyUI {version} sur {host} ({device}).',
    de: 'Verbunden mit ComfyUI {version} unter {host} ({device}).',
    es: 'Conectado a ComfyUI {version} en {host} ({device}).',
  },
  deviceUnknown: {
    en: 'unknown device',
    fr: 'matériel inconnu',
    de: 'unbekannte Hardware',
    es: 'hardware desconocido',
  },
  testCheckpoints: {
    en: '{n} checkpoint(s): {list}',
    fr: '{n} checkpoint(s) : {list}',
    de: '{n} Checkpoint(s): {list}',
    es: '{n} checkpoint(s): {list}',
  },
  testNoCheckpoint: {
    en: 'No checkpoint in models/checkpoints: the built-in workflow cannot run',
    fr: 'Aucun checkpoint dans models/checkpoints : le workflow intégré ne peut pas tourner',
    de: 'Kein Checkpoint in models/checkpoints: der eingebaute Workflow kann nicht laufen',
    es: 'Ningún checkpoint en models/checkpoints: el workflow integrado no puede funcionar',
  },
  testCheckpointMissing: {
    en: 'the checkpoint "{name}" is not on the server',
    fr: "le checkpoint « {name} » n'est pas sur le serveur",
    de: 'der Checkpoint „{name}“ ist nicht auf dem Server',
    es: 'el checkpoint «{name}» no está en el servidor',
  },
  testBuiltIn: {
    en: 'built-in workflow: {name}',
    fr: 'workflow intégré : {name}',
    de: 'eingebauter Workflow: {name}',
    es: 'workflow integrado: {name}',
  },
  testWorkflowOk: {
    en: '{name}: OK ({nodes} nodes, {seeds} seed(s))',
    fr: '{name} : OK ({nodes} nœuds, {seeds} graine(s))',
    de: '{name}: OK ({nodes} Knoten, {seeds} Seed(s))',
    es: '{name}: OK ({nodes} nodos, {seeds} semilla(s))',
  },

  // workflows
  workflowBuiltIn: {
    en: 'Built-in (text to image)',
    fr: 'Intégré (texte vers image)',
    de: 'Eingebaut (Text zu Bild)',
    es: 'Integrado (texto a imagen)',
  },
  workflowOther: {
    en: 'From ComfyUI',
    fr: 'Depuis ComfyUI',
    de: 'Aus ComfyUI',
    es: 'Desde ComfyUI',
  },
  workflowError_empty: { en: 'empty', fr: 'vide', de: 'leer', es: 'vacío' },
  workflowError_json: {
    en: 'not valid JSON',
    fr: "ce n'est pas du JSON valide",
    de: 'kein gültiges JSON',
    es: 'no es un JSON válido',
  },
  workflowError_ui_format: {
    en: 'saved in the UI format: use “Export (API)”',
    fr: 'enregistré au format de l’interface : utilisez « Exporter (API) »',
    de: 'im Oberflächenformat gespeichert: nutze „Export (API)“',
    es: 'guardado en el formato de la interfaz: usa «Exportar (API)»',
  },
  workflowError_not_api: {
    en: 'not a workflow in the API format',
    fr: "ce n'est pas un workflow au format API",
    de: 'kein Workflow im API-Format',
    es: 'no es un workflow en formato API',
  },
  workflowError_no_prompt: {
    en: 'no place for the text: write {{prompt}} in a text node',
    fr: 'aucune place pour le texte : écrivez {{prompt}} dans un nœud de texte',
    de: 'kein Platz für den Text: schreibe {{prompt}} in einen Textknoten',
    es: 'ningún lugar para el texto: escribe {{prompt}} en un nodo de texto',
  },

  // widgets: state
  rowState: { en: 'State', fr: 'État', de: 'Status', es: 'Estado' },
  stateIdle: { en: 'Ready', fr: 'Prêt', de: 'Bereit', es: 'Listo' },
  stateGenerating: { en: 'Generating…', fr: 'Génération…', de: 'Generiert…', es: 'Generando…' },
  stateGeneratingPercent: {
    en: 'Generating… {n} %',
    fr: 'Génération… {n} %',
    de: 'Generiert… {n} %',
    es: 'Generando… {n} %',
  },
  stateQueued: {
    en: '{n} in the queue',
    fr: "{n} en file d'attente",
    de: '{n} in der Warteschlange',
    es: '{n} en cola',
  },
  stateOffline: { en: 'Offline', fr: 'Hors ligne', de: 'Offline', es: 'Sin conexión' },
  stateUnconfigured: {
    en: 'Not configured',
    fr: 'Non configuré',
    de: 'Nicht eingerichtet',
    es: 'Sin configurar',
  },
  stateRefused: {
    en: 'Access refused',
    fr: 'Accès refusé',
    de: 'Zugriff verweigert',
    es: 'Acceso denegado',
  },

  // widgets: image
  imageAlt: {
    en: 'Image generated by ComfyUI: {prompt}',
    fr: 'Image générée par ComfyUI : {prompt}',
    de: 'Von ComfyUI generiertes Bild: {prompt}',
    es: 'Imagen generada por ComfyUI: {prompt}',
  },
  noImageYet: {
    en: 'No image yet. Tap “Generate” and describe the image you want.',
    fr: "Pas encore d'image. Touchez « Générer » et décrivez l'image voulue.",
    de: 'Noch kein Bild. Tippe auf „Generieren“ und beschreibe das gewünschte Bild.',
    es: 'Aún no hay imagen. Pulsa «Generar» y describe la imagen que quieres.',
  },
  noPromptText: {
    en: 'Image without text',
    fr: 'Image sans texte',
    de: 'Bild ohne Text',
    es: 'Imagen sin texto',
  },
  rowMade: { en: 'Made', fr: 'Créée', de: 'Erstellt', es: 'Creada' },
  rowWorkflow: { en: 'Workflow', fr: 'Workflow', de: 'Workflow', es: 'Workflow' },
  fieldPrompt: {
    en: 'Describe the image',
    fr: "Décrivez l'image",
    de: 'Beschreibe das Bild',
    es: 'Describe la imagen',
  },
  fieldPromptPlaceholder: {
    en: 'A house under the snow at sunset',
    fr: 'Une maison sous la neige au crépuscule',
    de: 'Ein Haus im Schnee bei Sonnenuntergang',
    es: 'Una casa bajo la nieve al atardecer',
  },
  fieldWorkflow: { en: 'Workflow', fr: 'Workflow', de: 'Workflow', es: 'Workflow' },
  fieldSeed: { en: 'Seed', fr: 'Graine', de: 'Seed', es: 'Semilla' },
  fieldSeedHelp: {
    en: 'Empty: a new image each time',
    fr: 'Vide : une nouvelle image à chaque fois',
    de: 'Leer: jedes Mal ein neues Bild',
    es: 'Vacío: una imagen nueva cada vez',
  },
  buttonGenerate: { en: 'Generate', fr: 'Générer', de: 'Generieren', es: 'Generar' },
  buttonVariation: { en: 'Variation', fr: 'Variante', de: 'Variante', es: 'Variante' },

  // widgets: history
  noHistory: {
    en: 'The images generated will appear here.',
    fr: 'Les images générées apparaîtront ici.',
    de: 'Die generierten Bilder erscheinen hier.',
    es: 'Las imágenes generadas aparecerán aquí.',
  },
  badgeFailed: { en: 'Failed', fr: 'Échec', de: 'Fehler', es: 'Error' },
  badgeInterrupted: { en: 'Stopped', fr: 'Arrêtée', de: 'Gestoppt', es: 'Detenida' },
  badgeRunning: { en: 'Running', fr: 'En cours', de: 'Läuft', es: 'En curso' },
  rowSource: { en: 'Asked by', fr: 'Demandée par', de: 'Angefordert von', es: 'Pedida por' },
  source_scene: { en: 'a scene', fr: 'une scène', de: 'eine Szene', es: 'una escena' },
  source_widget: {
    en: 'the dashboard',
    fr: 'le tableau de bord',
    de: 'das Dashboard',
    es: 'el panel',
  },
  source_comfyui: { en: 'ComfyUI', fr: 'ComfyUI', de: 'ComfyUI', es: 'ComfyUI' },
  rowSeed: { en: 'Seed', fr: 'Graine', de: 'Seed', es: 'Semilla' },
  rowDuration: { en: 'Duration', fr: 'Durée', de: 'Dauer', es: 'Duración' },
  rowError: { en: 'Error', fr: 'Erreur', de: 'Fehler', es: 'Error' },
  rowFile: { en: 'File', fr: 'Fichier', de: 'Datei', es: 'Archivo' },

  // widgets: server
  tileQueue: { en: 'Queue', fr: 'File', de: 'Warteschl.', es: 'Cola' },
  tileVram: { en: 'Free VRAM', fr: 'VRAM libre', de: 'Freier VRAM', es: 'VRAM libre' },
  tileRam: { en: 'Free RAM', fr: 'RAM libre', de: 'Freier RAM', es: 'RAM libre' },
  tileLastDuration: {
    en: 'Last image',
    fr: 'Dernière image',
    de: 'Letztes Bild',
    es: 'Última imagen',
  },
  rowLastSeen: {
    en: 'Last answer',
    fr: 'Dernière réponse',
    de: 'Letzte Antwort',
    es: 'Última respuesta',
  },
  rowDevice: { en: 'Hardware', fr: 'Matériel', de: 'Hardware', es: 'Hardware' },
  buttonStop: { en: 'Stop', fr: 'Arrêter', de: 'Stoppen', es: 'Detener' },
  buttonClearQueue: {
    en: 'Clear the queue',
    fr: 'Vider la file',
    de: 'Warteschl. leeren',
    es: 'Vaciar la cola',
  },
  buttonFreeMemory: {
    en: 'Free the memory',
    fr: 'Libérer la mémoire',
    de: 'Speicher freigeben',
    es: 'Liberar memoria',
  },
  hint_offline: {
    en: 'ComfyUI does not answer. Start it with --listen so that Gladys can reach it on the network.',
    fr: "ComfyUI ne répond pas. Lancez-le avec --listen pour que Gladys l'atteigne sur le réseau.",
    de: 'ComfyUI antwortet nicht. Starte es mit --listen, damit Gladys es im Netzwerk erreicht.',
    es: 'ComfyUI no responde. Inícialo con --listen para que Gladys lo alcance en la red.',
  },
  hint_unconfigured: {
    en: 'Enter the address of your ComfyUI server in the configuration of the integration.',
    fr: "Saisissez l'adresse de votre serveur ComfyUI dans la configuration de l'intégration.",
    de: 'Gib die Adresse deines ComfyUI-Servers in der Konfiguration der Integration ein.',
    es: 'Introduce la dirección de tu servidor ComfyUI en la configuración de la integración.',
  },
  hint_refused: {
    en: 'The server refused the access token: check it in the configuration.',
    fr: "Le serveur a refusé le jeton d'accès : vérifiez-le dans la configuration.",
    de: 'Der Server hat das Zugriffstoken abgelehnt: prüfe es in der Konfiguration.',
    es: 'El servidor rechazó el token de acceso: revísalo en la configuración.',
  },

  // toasts
  toastQueued: {
    en: 'Image requested: it will appear here when ready.',
    fr: 'Image demandée : elle apparaîtra ici une fois prête.',
    de: 'Bild angefordert: es erscheint hier, sobald es fertig ist.',
    es: 'Imagen pedida: aparecerá aquí cuando esté lista.',
  },
  toastNoForm: {
    en: 'This Gladys does not support button forms yet: update Gladys.',
    fr: 'Ce Gladys ne gère pas encore les formulaires de bouton : mettez Gladys à jour.',
    de: 'Dieses Gladys kennt noch keine Formulare in Buttons: aktualisiere Gladys.',
    es: 'Este Gladys aún no admite formularios en botones: actualiza Gladys.',
  },
  toastUnknownRun: {
    en: 'This image is no longer in the history.',
    fr: "Cette image n'est plus dans l'historique.",
    de: 'Dieses Bild ist nicht mehr im Verlauf.',
    es: 'Esta imagen ya no está en el historial.',
  },
  toastStopped: {
    en: 'Generation stopped.',
    fr: 'Génération arrêtée.',
    de: 'Generierung gestoppt.',
    es: 'Generación detenida.',
  },
  toastCleared: {
    en: 'Queue cleared.',
    fr: "File d'attente vidée.",
    de: 'Warteschlange geleert.',
    es: 'Cola vaciada.',
  },
  toastFreed: {
    en: 'Models unloaded, memory freed.',
    fr: 'Modèles déchargés, mémoire libérée.',
    de: 'Modelle entladen, Speicher freigegeben.',
    es: 'Modelos descargados, memoria liberada.',
  },
  toastFailed: {
    en: 'ComfyUI refused: {error}',
    fr: 'ComfyUI a refusé : {error}',
    de: 'ComfyUI hat abgelehnt: {error}',
    es: 'ComfyUI rechazó: {error}',
  },

  // relative times
  never: { en: 'never', fr: 'jamais', de: 'nie', es: 'nunca' },
  justNow: { en: 'just now', fr: "à l'instant", de: 'gerade eben', es: 'ahora mismo' },
  minutesAgo: { en: '{n} min ago', fr: 'il y a {n} min', de: 'vor {n} Min.', es: 'hace {n} min' },
  hoursAgo: { en: '{n} h ago', fr: 'il y a {n} h', de: 'vor {n} Std.', es: 'hace {n} h' },
  daysAgo: { en: '{n} d ago', fr: 'il y a {n} j', de: 'vor {n} T.', es: 'hace {n} d' },
};

/**
 * @description Whether a value is one of the languages of the integration.
 * @param {unknown} language - The value.
 * @returns {boolean} A language.
 */
const isLanguage = (language) => LANGUAGES.includes(language);

/**
 * @description A text in a language (English fallback), with its
 * substitutions.
 * @param {string} key - The TEXTS key.
 * @param {string} language - The language.
 * @param {object} [values] - The substitutions.
 * @returns {string} The text.
 * @example
 * t('minutesAgo', 'fr', { n: 3 }); // -> 'il y a 3 min'
 */
function t(key, language, values = {}) {
  const entry = TEXTS[key];
  if (!entry) return key;
  const template = entry[language] ?? entry.en;
  return template.replace(/\{(\w+)\}/g, (_, name) => String(values[name] ?? ''));
}

/**
 * @description The text in every language, for a multi-language message.
 * @param {string|Function} key - The TEXTS key, or `(language) => string`.
 * @param {object} [values] - The substitutions.
 * @returns {{ en: string, fr: string, de: string, es: string }} The message.
 */
function all(key, values = {}) {
  return Object.fromEntries(
    LANGUAGES.map((language) => [
      language,
      typeof key === 'function' ? key(language) : t(key, language, values),
    ]),
  );
}

const locale = (language) => (isLanguage(language) ? language : 'en');

/**
 * @description A number written in a language ("20,5", "20.5").
 * @param {number} n - The number.
 * @param {string} language - The language.
 * @returns {string} The text.
 */
const formatNumber = (n, language) =>
  new Intl.NumberFormat(locale(language), { maximumFractionDigits: 2 }).format(n);

/**
 * @description How long ago an instant was: "just now", "12 min ago".
 * @param {number} at - The instant, in ms (0: never).
 * @param {number} now - Now, in ms.
 * @param {string} language - The language.
 * @returns {string} The text.
 */
function ago(at, now, language) {
  if (!at) return t('never', language);
  const minutes = Math.floor((now - at) / 60000);
  if (minutes < 1) return t('justNow', language);
  if (minutes < 60) return t('minutesAgo', language, { n: minutes });
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return t('hoursAgo', language, { n: hours });
  return t('daysAgo', language, { n: Math.floor(hours / 24) });
}

export { LANGUAGES, TEXTS, isLanguage, t, all, formatNumber, ago };
