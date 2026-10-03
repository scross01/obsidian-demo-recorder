# Installation

Demo Recorder for Obsidian is a Node.js CLI tool. It requires **Node.js** ≥ 22, **Obsidian**, and **ffmpeg** on your system.

## Prerequisites

| Requirement | Check | Notes |
|-------------|-------|-------|
| **Node.js** ≥ 22 | `node --version` | |
| **Obsidian** | `ls /Applications/Obsidian.app` | |
| **ffmpeg** | `ffmpeg -version` | |
| **Internet** | — | Required if using `setup.plugins` |

## Install from GitHub

Clone, install, and link globally:

```bash
git clone https://github.com/scross01/obsidian-demo-recorder.git
cd obsidian-demo-recorder
npm install
npm run build
npm link
```

This makes the `obsidian-demo-recorder` command available globally:

```bash
obsidian-demo-recorder record demo.ts
```

::: tip Works from any directory
You can run `obsidian-demo-recorder` from any project directory — scripts that `import { defineScript } from 'obsidian-demo-recorder'` will resolve correctly without needing to install the tool as a dependency in your project.

```bash
# Example: recording a script in a plugin project
cd ~/Development/my-plugin
obsidian-demo-recorder record scripts/demo.ts --plugin-path .obsidian/plugins/my-plugin
```
:::

## Verify

```bash
obsidian-demo-recorder --version
obsidian-demo-recorder doctor
```

The `doctor` command checks all prerequisites and reports any issues:

```
✓ Node.js 22.0.0
✓ Obsidian 1.7.7: /Applications/Obsidian.app/Contents/MacOS/Obsidian
✓ ffmpeg version 7.0.1
✓ Playwright 1.49.0
```

## Community plugin installation

If your script lists community plugins in `setup.plugins`, an internet connection is required before recording starts. The tool automates Obsidian's built-in community plugin browser via Playwright to search, install, and enable each plugin. See [Plugins](/vault/plugins) for configuration details.
