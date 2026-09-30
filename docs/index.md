---
layout: home

hero:
  name: Demo Recorder for Obsidian
  text: Script. Record. Share.
  tagline: "Produce polished demo videos, animated GIFs, and training content for Obsidian — from a simple script."
  actions:
    - theme: brand
      text: Get Started
      link: /getting-started
    - theme: alt
      text: View on GitHub
      link: https://github.com/scross01/obsidian-demo-recorder

features:
  - icon: 🎬
    title: Script-driven recording
    details: "Write a TypeScript script describing what happens. The tool replays it against a real Obsidian instance and records the output as MP4 or GIF."
  - icon: 🖱️
    title: Visible cursor & click highlights
    details: "A DOM-based cursor glides between elements with smooth transitions. Left clicks show blue ripples, right clicks show green. Viewers see exactly where interactions happen."
  - icon: ⏱️
    title: Correct timing, always
    details: "Frame duplication fills gaps during static periods — a 3-second title card stays on screen for exactly 3 seconds in the output. No compression, no drift."
  - icon: 📦
    title: Zero-config vault setup
    details: "Define files, plugins, themes, and settings in a vault config. A fresh, idempotent vault is created before each recording. Or point at an existing vault."
  - icon: ⌨️
    title: Keyboard overlays
    details: "Show key combinations on screen as they're pressed. Perfect for tutorials that teach shortcuts and commands."
  - icon: 🚀
    title: One command to record
    details: "Clone from GitHub, npm install, npm run build, npm link — then obsidian-demo-recorder record demo.ts. No permissions required."
  - icon: 🎯
    title: Obsidian-native actions
    details: "First-class actions for Obsidian: open command palette, toggle views, open sidebar panels, navigate files. No need to remember keyboard shortcuts."
  - icon: 🧩
    title: Script macros & helpers
    details: "Reusable action sequences and compound helpers (open-and-focus, type-in-file) reduce script boilerplate. Define once, use everywhere."
  - icon: ⏳
    title: Smart waiting
    details: "wait-for actions detect when elements appear or text shows — no fragile hardcoded timeouts. Scripts proceed as fast as Obsidian can keep up."
