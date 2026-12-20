# ULTRON v2.0 — Spatial Desktop AI (Multi-Color • Humanoid • Voice-First)

An **Iron Man / J.A.R.V.I.S.** meets **OpenUltron** holographic desktop assistant paired with a **ChatGPT Skydive-style** companion workflow — running **100% locally on your Windows PC** directly with your **Gemini API key** (zero proxy server).

## Features Built
- **Switchable Live Centerpiece (`ORB | HUMANOID`):**
  - 60 FPS 3D-projected **Holographic Humanoid Bust** (particle skull, sculpted brow/nose/jaw, glowing optical irises, collar speaking halo, jaw resonance, mouse-tilt parallax).
  - 60 FPS **Neural Arc-Orb** (5 morphing states: `IDLE`, `LISTENING`, `WATCHING`, `EXECUTING`, `VOICE ASK`).
- **5 Curated Multi-Color Themes (One-Click or Voice!):**
  - `Stark Gold` (`#F2B64D` + `#45D9F5`)
  - `Ultron Crimson` (`#FF4F4F` + `#FFA05C`)
  - `Arc Cobalt` (`#4DA6FF` + `#7EF3FF`)
  - `Quantum Emerald` (`#2CE59B` + `#45E0F5`)
  - `Nebula Violet` (`#A78BFA` + `#F472B6`)
- **100% Hands-Free Voice-First Control:**
  - Executes safe commands **directly** with zero clicks required.
  - For irreversible actions (e.g. delete / send email / pay), ULTRON **asks out loud via TTS** and listens for spoken **`"Confirm / Haan / Yes / Kar de"`** or **`"Cancel / Nahi / Ruko / Stop"`**.
  - Spoken UI controls: *"Crimson theme"*, *"Emerald mode"*, *"Stark theme"*, *"Orb mode"*, *"Humanoid mode"*, *"Open Skydive"*, *"Mini mode"*.
- **Floating Mini Companion Mode:** Collapse into a sleek `360×118` always-on-top desktop pill with live avatar & waveform (`electron/main.cjs`).
- **Skydive Live Overlay Mode:** Dynamic Arc/Humanoid pill, ambient halo, theme-reactive corner targeting reticles, curved SVG leader callouts, AI ghost cursor, and inline Voice Confirm strip.
- **100% Local Gemini API Key Vault:** Direct PC → `https://generativelanguage.googleapis.com` with Electron `safeStorage` encryption when running as desktop app.
- **Micro-SFX Pack:** Toggleable synthesized Web Audio J.A.R.V.I.S. chimes, ticks, and kill-switch audio.

## Run Locally (Windows PowerShell)

```powershell
Set-Location -Path 'C:\Users\FARDEEN\.gemini\antigravity\scratch\ultron'

# 1. Interactive Browser Dev Server
npm.cmd run dev

# 2. Native Frameless Electron Desktop App
# (First time only, if Electron binary download was skipped by npm 11:)
npm.cmd install-scripts approve electron
npm.cmd rebuild electron

npm.cmd run desktop
```

## Hotkeys
- `“Hey Ultron …”` — Wake word + spoken commands
- `Alt + Space` — Summon / hide window (Electron desktop mode)
- `Ctrl + Shift + G` — Toggle `GUIDE` / `ACT`
- `Esc` or `“Stop”` — Instant Kill Switch
