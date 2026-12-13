# Emma · English Companion

Companero de ingles con **voz**, **avatar animado** y **conversacion**. Habla en ingles por defecto, corrige tus errores y explica en espanol cuando no entiendas. Se usa desde el celular como una app (PWA).

## Como funciona

```
[Android] PWA en Chrome  (chat + avatar + voz)
        │  HTTPS (Tailscale)
        ▼
[Tu PC] Servidor Node/Express  (sirve la web + proxy seguro a Groq)
        ▼
[Groq API]  GPT-OSS 120B  (cerebro del tutor)  -  free tier
```

- **Voz de entrada (STT):** Web Speech API del navegador (`en-US`).
- **Voz de salida (TTS):** `SpeechSynthesis` del navegador (voz en ingles).
- **Avatar:** SVG que mueve la boca mientras habla y parpadea.
- **Privacidad:** la clave de Groq vive en el servidor; el historial se guarda solo en tu navegador (`localStorage`).

## Requisitos

- Node.js 18+ (ya lo tienes).
- Una API key **gratis** de Groq: <https://console.groq.com/keys>
- (Para el movil) **Tailscale** gratis en PC y en Android: <https://tailscale.com/download>

## Puesta en marcha

1. Instala dependencias:

   ```powershell
   npm install
   ```

2. Crea tu API key en Groq y pegala en `server/.env`:

   ```
   GROQ_API_KEY=gsk_tu_clave_aqui
   GROQ_MODEL=openai/gpt-oss-120b
   PORT=3000
   ```

   (Si no existe, copia `server/.env.example` a `server/.env`.)

3. Arranca el servidor:

   ```powershell
   npm start
   ```

   Abre <http://localhost:3000> en la PC para probar.

## Publicar en Render (sin PC encendida)

Render ejecuta el servidor Node en la nube y te da una URL HTTPS. La PC puede quedar apagada. Necesitas una cuenta gratis de GitHub y otra de Render.

### 1. Subir el codigo a GitHub

El archivo `server/.env` esta ignorado por Git: la API key **no** se sube. El repositorio local ya esta inicializado y con el primer commit hecho.

Crea un repositorio **vacio** en <https://github.com/new> (sin README) y luego:

```powershell
cd C:\Users\Usuario\english-companion
git remote add origin https://github.com/TU_USUARIO/english-companion.git
git push -u origin main
```

Si algun dia partes de cero en otra carpeta, los comandos son:

```powershell
git init -b main
git add .
git commit -m "Emma English Companion"
```

### 2. Crear el servicio en Render

1. Entra a <https://render.com> y conecta tu cuenta de GitHub.
2. **New → Blueprint** (o **New → Web Service** si prefieres hacerlo a mano).
3. Elige el repositorio `english-companion`. Render leera `render.yaml`.
4. Cuando lo pida, completa:
   - `GROQ_API_KEY`: tu clave de Groq.
   - `APP_PIN`: un PIN de 6 digitos (ej. `482913`, no uses `123456`).
5. Aplica y espera el despliegue. La URL sera tipo `https://english-companion-xxxx.onrender.com`.

Si lo haces manual, usa:

- Build: `npm install`
- Start: `npm start`
- Health check: `/api/health`
- Variables: `GROQ_API_KEY`, `GROQ_MODEL=openai/gpt-oss-120b`, `APP_PIN`

Comprueba `https://TU-APP.onrender.com/api/health`: debe responder `{"ok":true,"configured":true,...}`. Luego abre la URL en Chrome del celular, ingresa el PIN e instala la PWA.

> **Plan gratis de Render:** el servicio se suspende tras unos minutos sin uso. El primer acceso del dia puede tardar 30–60 segundos; despues responde normal. Si te molesta, se puede pasar a un plan pago pequeno.

### 3. El PIN

- Se define en la variable de entorno `APP_PIN` del servidor. **No** va en el codigo ni en GitHub.
- La primera vez que abras la app te pide el PIN. Si es correcto, el servidor guarda una cookie `HttpOnly` firmada por **30 dias**; no se guarda el PIN en el navegador.
- El chat (`/api/chat`) queda bloqueado sin esa cookie. Las historias y la interfaz son publicas, pero sin PIN no se puede usar Groq.
- Tras **8 intentos fallidos** desde la misma IP, se bloquea 10 minutos.
- Si cambias `APP_PIN` en Render, las sesiones anteriores se invalidan y hay que entrar de nuevo.
- Comparte con tu papa la URL y el PIN por separado (por ejemplo, por mensaje privado). Sin `APP_PIN`, cualquiera con la URL podria gastar tu cuota de Groq.
- En local el PIN es opcional: si `APP_PIN` esta vacio, no se pide.

> Al cambiar de dominio (de Tailscale a Render), el progreso guardado en `localStorage` empieza de cero, porque pertenece a la URL anterior.

## Usarlo desde el Android (con voz)

El microfono del navegador **solo funciona en HTTPS** (no en `http://192.168...`). Tailscale te da HTTPS gratis. Si ya publicaste en Render, usa la URL `https://...onrender.com` y puedes saltar esta seccion (solo sirve para usar la PC como servidor).

1. Instala **Tailscale** en la PC y en el telefono e inicia sesion con la **misma cuenta**.
2. En la PC, con el servidor corriendo, expone el puerto 3000 por HTTPS:

   ```powershell
   tailscale serve --bg 3000
   ```

   Te muestra una URL tipo `https://tu-pc.tu-tailnet.ts.net`.

3. Abre esa URL en **Chrome de Android**.
4. Menu de Chrome (tres puntos) → **"Agregar a pantalla principal"** → ya tienes el icono de la app.
5. Toca el microfono y habla en ingles. Emma responde con voz.

> Puedes probar primero en la PC (localhost) donde el microfono si funciona sin HTTPS.

## Uso

- **Nivel (A1–C1):** ajusta la dificultad del vocabulario y la gramatica.
- **Voz: ON/OFF:** activa o desactiva la lectura de las respuestas.
- **Microfono:** toca para hablar; vuelve a tocar para detener.
- **Correcciones:** cuando te equivocas, aparece una linea amarilla `Correction:` con el arreglo.
- **Texto:** tambien puedes escribir y enviar con Enter.
- **Pestanas (abajo):** `Chat`, `Historias`, `Repaso` y `Progreso`.

## Historias y shadowing

- **Historias:** biblioteca de cuentos cortos por nivel (A1–C1). Cada historia tiene entre 9 y 12 frases con traduccion al espanol y 2 preguntas de comprension.
- **Shadowing:** al abrir una frase, Emma la lee automáticamente y, al terminar, activa el micrófono sola para que la repitas. La app compara palabra por palabra, te da un porcentaje, marca en ámbar las palabras que faltaron y guarda tu mejor intento.
- **Micrófono automático ON/OFF:** el botón verde del reproductor enciende o apaga la escucha automática. Si entra una llamada o quieres silencio, tócalo para apagar el micrófono al instante; la frase se sigue leyendo y puedes repetir manualmente con `Repetir y comparar`. También se apaga solo si cambias de app o bloqueas el teléfono.
- **Controles del reproductor:** `Escuchar` (frase actual), `Repetir y comparar`, velocidad `0.7x / 0.85x / 1x`, `Ver traduccion`, `Escucha primero` (oculta el texto para entrenar el oido), `Micrófono automático` y `Escuchar la historia` (modo automatico frase por frase, sin activar el microfono).
- **Progreso:** la app recuerda en que frase ibas, cuantas veces practicaste cada historia y si la terminaste. Al terminar puedes responder las preguntas y comparar con la respuesta.
- Se guarda en `localStorage`: `ec_story_progress`, `ec_story_filter`, `ec_hide_phrase` y `ec_auto_mic`.

> La puntuacion de pronunciacion es **aproximada**: compara lo que entendio el reconocimiento de voz con la frase objetivo. Sirve para detectar palabras que no se entienden, no para una nota fonetica profesional.

Para anadir mas historias, edita `public/lessons.js` (misma estructura: `phrases` con `en` y `es`, mas `questions`).

## Repaso y progreso

- **Repaso:** cada correccion de Emma se guarda automaticamente y vuelve a aparecer como tarjeta para practicar. Valora con `Lo sabia`, `Casi` u `Otra vez` y la app programa el siguiente repaso (repeticion espaciada simple).
- **Progreso:** racha de dias, dias activos, mensajes, repasos de hoy, correcciones guardadas y correcciones dominadas. Incluye un grafico de los ultimos 7 dias y el avance de las historias (completadas y frases repetidas hoy).
- El contador rojo en `Repaso` indica cuantas tarjetas toca repasar.
- Todo se guarda en tu navegador (`localStorage`: `ec_reviews` y `ec_stats`); no se envia al servidor.

Para reiniciar la conversacion y el progreso, borra los datos del sitio en Chrome o ejecuta en consola: `localStorage.clear()`.

## Estructura

```
english-companion/
├─ package.json
├─ render.yaml        blueprint de Render (servicio + variables)
├─ server/
│  ├─ index.js        Express: sirve la web + proxy streaming a Groq + PIN
│  ├─ .env            tu API key (NO se sube a git)
│  └─ .env.example    plantilla de variables
└─ public/
   ├─ index.html      UI + avatar SVG + pantalla de PIN
   ├─ styles.css      estilos y animaciones
   ├─ app.js          chat, STT/TTS, historias, PIN, persistencia
   ├─ lessons.js      historias por nivel (frases + traduccion + preguntas)
   ├─ shadow.js       comparacion de pronunciacion (normaliza + LCS)
   ├─ manifest.webmanifest
   ├─ sw.js           service worker (PWA)
   └─ assets/avatar.svg
```

## Problemas comunes

- **"Falta la API key":** revisa `server/.env` y reinicia con `npm start`.
- **El PIN no funciona:** revisa que `APP_PIN` este bien escrito en Render (sin espacios) y que hayas reiniciado el servicio tras cambiarlo. Tras 8 fallos espera 10 minutos.
- **La app tarda en abrir en Render:** el plan gratis se suspende por inactividad; espera 30–60 s al primer acceso.
- **Perdi el progreso al cambiar de URL:** `localStorage` es por dominio; el progreso de Tailscale no se copia a Render.
- **El microfono no hace nada en el movil:** asegurate de abrir la URL **https** de Tailscale o de Render (no la IP `100.x` en http).
- **Voz robotica:** depende de las voces instaladas en Android; puedes instalar mas voces en Ajustes → Idiomas → Salida de texto a voz.
- **Error 401/429 de Groq:** clave invalida o limite del free tier alcanzado.
- **Error 404 `model_not_found`:** Groq retiro ese modelo. Consulta los disponibles en <https://console.groq.com/docs/models> y actualiza `GROQ_MODEL`.
- **No aparecen las pestanas o cambios nuevos:** la PWA guarda cache. Cierra y reabre la app dos veces, o borra los datos del sitio en Chrome.
- **No aparece "Repetir y comparar" en Historias:** tu navegador no soporta reconocimiento de voz. Usa Chrome; aun puedes escuchar y repetir en voz alta sin puntuacion.
- **Cambiar el personaje:** reemplaza `public/assets/avatar.svg` y el SVG dentro de `public/index.html`.

## Personalizar a Emma

El comportamiento (idioma, nivel de correcciones, tono) esta en el prompt del servidor: `buildSystemPrompt()` en `server/index.js`. Cambia el nombre, el estilo o las reglas ahi.
