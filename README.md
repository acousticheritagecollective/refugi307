# REFUGI 307 — Aural experience

**Aural experience walking through the original acoustics of the Refugi 307.**

A first-person web experience of Refugi 307, an air-raid shelter dug by the people of Poble Sec (Barcelona) during the Spanish Civil War. You walk through a 3D survey model of the tunnels. Every sound you hear (your footsteps and the English narration) is convolved in real time with an **impulse response recorded inside the shelter**, so you hear how the space really sounds.

Produced by [The Acoustic Heritage Collective](https://acousticheritagecollective.org/).

> This is an unofficial Refugi 307 site. It is a non-commercial platform, for educational and personal use only.

| Menu | Walking |
|---|---|
| ![Title screen](docs/screenshots/01-menu.jpg) | ![Walking through the tunnels with narration](docs/screenshots/02-walk.jpg) |
| **Spaces of the plan** | **What was outside** |
| ![In-world sign for the former central entrance](docs/screenshots/03-spaces.jpg) | ![Archival photo projected onto the west exit](docs/screenshots/04-exit.jpg) |

---

## Features

- **First-person walk** through nearly 400 m of tunnels, built from the 3D survey of Refugi 307. Collisions follow the real shape of the galleries.
- **Original acoustics.** A Web Audio `ConvolverNode` uses the stereo impulse response recorded in Tunnel 03 (Marx & Klenner, 2021). Footsteps and voice each have their own dry/wet mix.
- **Footsteps that follow your stride.** A footstep recording was cut into 14 single steps. One is triggered every 0.72 m when walking and every 0.92 m when hurrying, with random choice, pitch and level so they never sound looped. A softer "settling" step plays when you stop mid-stride.
- **Narration with captions.** The MUHBA text is read by a clean English voice and convolved with the shelter IR. Toggle it with **Listen / Mute** or the **Space bar**. It resumes where you left it, and sentence-timed captions follow it.
- **The 10 spaces of the MUHBA plan.** Toilets, generator room, water fountain, cistern, infirmary, children's room, unfinished rooms, fireplace, toilets and the former central entrance each get a sign in the 3D world. A sign fades in as you approach (by walking distance, so never through walls) and is numbered on the minimap.
- **What was outside.** At each of the three exits onto Carrer Nou de la Rambla, 37 archival photographs of wartime Barcelona are projected onto the black opening at the end of the tunnel. The projection is fitted to the real arch, measured on the 3D model by casting rays along the tunnel axis, so it fills the whole opening with no black gaps. The photos play as a loop with crossfades and a slow Ken Burns zoom and pan that sweeps across the part of each photo the arch cannot show at once. A cold spill of light falls on the walls. The projection keeps running while you stay at the exit and fades away once you walk back inside.
- **Plan minimap** oriented like the official plan, with your position and heading.
- **Look and feel taken from the shelter.** Thin Catalan brick (red and whitewashed) on the lower walls, a hand-dug ochre rock vault, dusty floor and bare bulbs hanging from the crown. The lamps switch on around you by walking distance and flicker slightly. Titles use stencil type in bone and orange, after the painted corten doors of the site.
- **English / Català.** An **EN | CA** switch on the title screen (and in the HUD on touch devices) translates the interface and credits and swaps the narration and captions for a Catalan reading, also convolved with the shelter IR. The choice is remembered. You can also link straight to a language with `?lang=ca` or `?lang=en`, and Catalan browsers open in Catalan by default. The in-world signs already show both the English and the original Catalan names.
- **No install, no server.** Everything is bundled, so `index.html` works from disk (`file://`) or from any static host.
- **Desktop and mobile:** mouse and keyboard, or touch with a virtual joystick.

## Controls

| Action | Desktop | Touch |
|---|---|---|
| Walk | `W` `A` `S` `D` / arrow keys | Left thumb (virtual joystick) |
| Look around | Mouse (pointer lock) | Right thumb drag |
| Walk faster | `Shift` | Push the joystick to its edge |
| Listen / Mute narration | `Space` or `L`, or the button | Button |
| Show / hide plan | `M` | — |
| Pause / credits | `Esc` | **Info** button |

Headphones are recommended.

## Run it

**Locally:** download or clone the repo and open `index.html` in a modern browser (Chrome, Edge, Firefox or Safari).

**GitHub Pages:** push the repository, then go to *Settings → Pages → Deploy from a branch* and select the branch and the `/ (root)` folder. The site needs no build step to deploy, because the built files are committed.

## Project structure

```
refugi307/
├── index.html              # page, styles, title screen, credits, HUD
├── app.js                  # bundled app (built from src/)
├── assets.js               # all assets embedded as base64 (built) → works on file://
├── fonts.css               # embedded web fonts (built)
├── slides.js               # archival photos embedded as base64 (built, loaded lazily on file://)
├── favicon.ico / .png
├── assets/
│   ├── refugi307.gltf          # 3D survey model of the shelter
│   ├── ir_tunel03_stereo.wav   # impulse response, Tunnel 03 (stereo)
│   ├── narration.mp3           # English narration (MUHBA text)
│   ├── narration_cues.json     # caption timings, one entry per sentence
│   ├── narration_ca.mp3        # Catalan narration + narration_ca_cues.json
│   ├── steps.wav / steps.json  # 14 footsteps as an audio sprite + offsets
│   ├── steps/step_01…14.wav    # the same footsteps as separate files
│   ├── spaces.json             # the 10 spaces of the plan (EN/CA names, model coords)
│   ├── exits.json              # the 3 exits (tunnel end + outward direction; the arch is measured at load)
│   ├── slides/01…37.jpg        # archival photos, 1280×720, unified B&W (+ slides.json)
│   ├── ahc-logo.png
│   └── fonts/                  # Stardos Stencil, IBM Plex Mono (+ OFL licences)
├── src/
│   ├── main.js        # renderer, player, input, lights, minimap, captions
│   ├── world.js       # model loading, generated floor, walkable grid, lamps, materials
│   ├── textures.js    # procedural brick / rock / floor textures
│   ├── audio.js       # Web Audio engine (convolver, footsteps, narration)
│   ├── i18n.js        # English / Catalan interface strings
│   ├── spaces.js      # in-world signs for the plan's spaces
│   └── slides.js      # exit projections: arch fitting, slideshow, Ken Burns, crossfade
├── tools/build_assets.py   # regenerates assets.js, fonts.css and slides.js
├── tools/process_slides.py # photo pipeline: B&W, restoration, EDSR upscaling, 1280×720
└── docs/screenshots/
```

## Development

Requirements: Node 18+ and Python 3.

```bash
npm install
npm run build      # = python3 tools/build_assets.py && esbuild → app.js
```

Run `npm run build` again after changing anything in `src/` or `assets/`.

### Quick tweaks

| What | Where |
|---|---|
| Model scale (height / width) | `SCALE_XZ`, `SCALE_Y` in `src/world.js` (0.9 / 0.72 gives a ~2.15 m crown and ~2 m width) |
| Dry / convolved balance | `vDry`, `vSend` (voice) and `sDry`, `sSend` (steps) in `src/audio.js` |
| Stride length, walking speed | `updatePlayer()` in `src/main.js` |
| Lamp brightness, spacing | `LAMP_CD` in `src/main.js`, `placeBulbs(…, spacing)` in `src/world.js` |
| Sign texts and positions | `assets/spaces.json` |
| Interface translations | `src/i18n.js` |
| Sign fade distances | `SHOW_NEAR`, `HIDE_FAR` in `src/spaces.js` |
| Projection: trigger distances, slide timing, zoom, pan | `ENTER_DIST`, `LEAVE_DIST`, `HOLD`, `FADE`, `ZOOM`, `PAN` in `src/slides.js` |
| Add / replace photos | run `tools/process_slides.py` on a folder of images, then `npm run build` |

## How it was made

**3D.** The survey model (`refugi2.gltf`) holds the vaults and walls but no floor. At load time the floor is generated from the vault footprint, which also gives a 10 cm walkable grid. A distance field on that grid drives:

- collisions with sliding along the walls,
- floor darkening near the walls,
- lamp placement along the tunnel centrelines,
- a walking-distance map, so lamps and signs only switch on when you could actually reach them.

The model was 3 m high and ~2.4 m wide. It is rescaled to the documented dimensions of the shelter (2.10 m high, 1.5–2 m wide, ~400 m of tunnels). Materials are one triplanar shader with procedural textures:

- brick lining up to an irregular height, sometimes whitewashed,
- pick-marked sandstone vault with lime-washed zones,
- floor with grime at the foot of the walls.

**Plan.** The MUHBA plan was registered onto the model footprint with a similarity transform fitted by chamfer matching. That fit gives the minimap orientation, the starting point (*Inici de la visita · Entrada est*) and the positions of the 10 spaces. Some spaces, such as the children's room and the fountain, are not in the survey model. Their signs sit at the nearest point of the tunnel.

**Archival photos.** Each photo goes through the same pipeline:

- converted to black and white, with scanned borders trimmed,
- cleaned of JPEG artefacts and enlarged with the EDSR super-resolution model when it is small,
- centre-cropped to 1280×720 (portrait or square photos are shown whole over a blurred copy of themselves),
- finished with the same tone curve, local contrast, sharpening and film grain.

On a web server the JPGs load directly; from disk they come from `slides.js`. Either way they load in the background after you enter the shelter.

**Audio.** The IR is stereo, not B-format, so a plain `ConvolverNode` is the most faithful choice and ambisonic decoding would add nothing. The English voice was synthesised with the open-source [Kokoro](https://github.com/hexgrad/kokoro) TTS model (Apache-2.0). The Catalan voice was synthesised with [Piper](https://github.com/rhasspy/piper) and the *upc_pau* voice, trained on the UPC Festcat corpus. The Catalan text is a translation of the English MUHBA text. Both voices are fed to the convolver with a little dry signal for intelligibility. Footsteps were sliced automatically by onset detection.

## Credits

- **Impulse Response Recording:** Emilio Marx and Mathias Klenner (2021)
- **3D modeling:** Joan Lavandeira, Servei d'Arqueologia de Barcelona (ICUB), GLOBAL GEOMÀTICA SL ([CC Attribution 4.0 International](https://creativecommons.org/licenses/by/4.0/))
- **Website Production:** [The Acoustic Heritage Collective](https://acousticheritagecollective.org/)
- **Voice script:** [MUHBA](https://www.barcelona.cat/museuhistoria/en/heritages/museum-spaces/refugi-307), Museu d'Història de Barcelona
- **Plan of the shelter:** MUHBA
- **Archival photographs:** various authors and archives (original file names in `assets/slides/slides.json`). <!-- add photo credits here -->

### Third-party software and assets

- [three.js](https://threejs.org/) r170, MIT
- [esbuild](https://esbuild.github.io/), MIT
- [Stardos Stencil](https://fonts.google.com/specimen/Stardos+Stencil) and [IBM Plex Mono](https://github.com/IBM/plex), SIL Open Font License 1.1
- English narration voice generated with [Kokoro-82M](https://github.com/hexgrad/kokoro), Apache-2.0
- Catalan narration voice generated with [Piper](https://github.com/rhasspy/piper) (MIT), voice *ca-upc_pau* trained on the [UPC Festcat corpus](https://collectivat.cat/asr#upc-festcat-tts-corpora) (CC BY-SA 3.0 ES)

## Licence

The 3D model is © its authors and licensed under CC BY 4.0. The impulse response, the narration text and the plan belong to their respective authors and are used here for non-commercial, educational purposes.

<!-- Add the licence you choose for the website code here (e.g. MIT) and a LICENSE file. -->

---

*This is an unofficial Refugi 307 site. It is a non-commercial platform, for educational and personal use only.*
