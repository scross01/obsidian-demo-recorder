# Installation

Demo Recorder for Obsidian is a Node.js CLI tool. It requires **Node.js** ≥ 18, **Obsidian**, and **ffmpeg** on your system.

## Prerequisites

| Requirement | Check |
|-------------|-------|
| **Node.js** ≥ 18 | `node --version` |
| **Obsidian** | `ls /Applications/Obsidian.app` |
| **ffmpeg** | `ffmpeg -version` |

## Install from GitHub

Clone and link globally:

```bash
git clone https://github.com/scross01/obsidian-demo-recorder.git
cd obsidian-demo-recorder
npm install
npm link
```

This makes the `obsidian-demo-recorder` command available globally:

```bash
obsidian-demo-recorder record demo.ts
```

## Verify

```bash
obsidian-demo-recorder --version
obsidian-demo-recorder doctor
```

The `doctor` command checks all prerequisites and reports any issues:

```
✅ Node.js 20.11.0
✅ Obsidian 1.7.7 at /Applications/Obsidian.app
✅ ffmpeg 7.0.1
✅ CDP port 9333 available
```
