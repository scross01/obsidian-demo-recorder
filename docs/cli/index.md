# CLI Reference

## Commands

### record

Record a script to MP4.

```bash
obsidian-demo-recorder record <script> [options]
```

| Argument | Description |
|----------|-------------|
| `<script>` | Path to a `.ts` script file |

### gif

Convert an MP4 to optimised GIF.

```bash
obsidian-demo-recorder gif <input> [options]
```

| Argument | Description |
|----------|-------------|
| `<input>` | Path to an MP4 file |

### validate

Validate a script without recording.

```bash
obsidian-demo-recorder validate <script>
```

Checks for:
- TypeScript compilation errors
- Invalid action types
- Missing required parameters
- Selector syntax validity

### doctor

Check prerequisites and environment.

```bash
obsidian-demo-recorder doctor
```

### reference

Show the complete action reference.

```bash
obsidian-demo-recorder reference
```

## Options

### record options

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `--vault <path>` | string | — | Use an existing vault directory |
| `--vault-config <path>` | string | — | Vault config file (YAML) |
| `--plugin-path <path>` | string | — | Install plugin from local build directory |
| `--obsidian-path <path>` | string | auto-detect | Path to Obsidian binary |
| `--obsidian-command <cmd>` | string | — | Custom launch command (e.g. `flatpak run md.obsidian.Obsidian`) |
| `--cdp-port <port>` | number | `9333` | CDP debugging port |
| `--fps <n>` | number | `30` | Output frame rate |
| `--resolution <WxH>` | string | `1024x640` | Output resolution |
| `--output-dir <path>` | string | `./output/<id>/` | Output directory |
| `--no-cursor` | boolean | `false` | Hide the DOM cursor overlay |
| `--no-overlay` | boolean | `false` | Hide keyboard annotation overlays |
| `--screenshots` | boolean | `false` | Capture per-scene screenshots |
| `--verbose` | boolean | `false` | Show detailed logging |
| `--plugin-timeout` | number | `30000` | Max wait for plugin load (ms) |
| `--frame-duplication` | boolean | `true` | Duplicate frames for correct timing |
| `--no-frame-duplication` | boolean | `false` | Disable frame duplication |

### gif options

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `--fps <n>` | number | `12` | GIF frame rate |
| `--width <n>` | number | `800` | GIF width (height auto-scaled) |
| `--loop` | boolean | `true` | Loop the GIF |

## Examples

```bash
# Record a TypeScript script
obsidian-demo-recorder record demos/plugin-showcase.ts

# Record with an existing vault
obsidian-demo-recorder record demos/demo.ts --vault ~/MyVault

# Record at 60fps in full HD
obsidian-demo-recorder record demos/demo.ts --fps 60 --resolution 1920x1080

# Convert to GIF
obsidian-demo-recorder gif output/demo/demo.mp4

# Validate without recording
obsidian-demo-recorder validate demos/demo.ts

# Check environment
obsidian-demo-recorder doctor

# Verbose logging
obsidian-demo-recorder record demos/demo.ts --verbose
```

## Environment variables

| Variable | Description |
|----------|-------------|
| `OBSIDIAN_PATH` | Path to Obsidian binary (overrides `--obsidian-path`) |
| `OBSIDIAN_COMMAND` | Custom launch command (overrides `--obsidian-command`) |
| `VIDEO_CDP_PORT` | CDP port (overrides `--cdp-port`) |
| `NO_OVERLAY` | Set to `1` to disable overlays |
| `NO_CURSOR` | Set to `1` to disable cursor |

## Output structure

```
output/
└── my-demo/
    ├── my-demo.mp4              # Main recording
    ├── my-demo.gif              # If converted
    ├── 001-open-file.png        # Screenshots (if --screenshots)
    ├── 002-type-tasks.png
    └── 003-sidebar.png
```
