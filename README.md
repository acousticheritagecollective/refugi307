# Refugi 307 — aural experience

Abre `index.html` directamente (doble clic) o súbelo a cualquier hosting estático. No necesita servidor ni conexión: three.js, fuentes y audio van incluidos.

## Estructura
- `index.html` — página, estilos y textos (título, créditos, nota legal).
- `app.js` — motor compilado (three.js r170 + Web Audio). Código fuente en `src/`.
- `assets.js`, `fonts.css` — copias embebidas de `assets/` para que funcione con `file://`.
- `assets/`
  - `refugi307.gltf` — modelo 3D usado (refugi2.gltf).
  - `ir_tunel03_stereo.wav` — Impulse Response original (Marx & Klenner, 2021).
  - `narration.mp3` + `narration_cues.json` — voz en inglés (texto MUHBA) y subtítulos.
  - `steps.wav` + `steps.json` — los 14 pasos cortados (sprite) · `steps/step_01..14.wav` sueltos.
  - `spaces.json` — los 10 espacios del plano MUHBA (nombre en inglés y catalán, posición en el modelo).
  - `ahc-logo.png` — logo de The Acoustic Heritage Collective en naranja. `favicon.ico` / `favicon.png` en la raíz.

## Recompilar tras cambiar `src/` o `assets/`
    npm install
    npm run build

## Ajustes rápidos
- Escala del modelo: `SCALE_XZ` / `SCALE_Y` en `src/world.js` (ahora 0.9 / 0.72 → bóveda de ~2,15 m).
- Mezcla seca/convolucionada: ganancias `vDry`, `vSend`, `sDry`, `sSend` en `src/audio.js`.
- Intensidad de las bombillas: `LAMP_CD` en `src/main.js`.
