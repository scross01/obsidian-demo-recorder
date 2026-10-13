import { Command } from 'commander';
import { existsSync, readFileSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { brandHeader } from './brand.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));

export const program = new Command();

program
  .name('obsidian-demo-recorder')
  .description('Record scripted Obsidian interactions to MP4/GIF')
  .version(pkg.version);

program
  .command('record')
  .description('Record a demo script')
  .argument('<script>', 'Path to the demo script')
  .option('--vault <path>', 'Path to existing Obsidian vault')
  .option('--vault-config <path>', 'Path to vault config JSON')
  .option('--plugin-path <path>', 'Path to plugin directory')
  .option('--obsidian-path <path>', 'Path to Obsidian executable')
  .option('--obsidian-command <cmd>', 'Custom command to launch Obsidian')
  .option('--cdp-port <port>', 'CDP debugging port', process.env.CDP_PORT || '9333')
  .option('--fps <fps>', 'Frames per second', '30')
  .option('--resolution <wxh>', 'Recording resolution (overridden by --width/--height)', '1024x640')
  .option('--width <px>', 'Output width in pixels (overrides script and --resolution)')
  .option('--height <px>', 'Output height in pixels (overrides script and --resolution)')
  .option('--output-dir <dir>', 'Output directory')
  .option('--no-cursor', 'Hide cursor overlay')
  .option('--no-overlay', 'Hide keyboard overlays')
  .option('--screenshots', 'Save scene screenshots')
  .option('--stills', 'Stills-only mode: capture screenshots without video (no ffmpeg)')
  .option(
    '--preview',
    'Preview mode: run the script against real Obsidian with cursor and overlays, but no capture (no video, no stills)',
  )
  .option(
    '--stills-scale <n>',
    'Device scale factor for stills (overrides script stills.scale; default 1)',
  )
  .option('--verbose', 'Verbose logging (per-action details)')
  .option('--quiet', 'Quiet mode (errors only)')
  .option('--plugin-timeout <ms>', 'Plugin load timeout', '30000')
  .option('--action-delay <ms>', 'Delay after each action', '300')
  .option('--scene-delay <ms>', 'Delay after each scene', '1000')
  .option('--crf <n>', 'x264 CRF (lower = higher quality/larger)', '23')
  .option('--preset <name>', 'x264 preset (ultrafast…medium)', 'ultrafast')
  .option('--background <path>', 'Desktop wallpaper image path')
  .option('--background-color <hex>', 'Solid desktop background color (e.g. "#2d2d2d")')
  .option('--no-shadow', 'Disable window drop shadow')
  .option('--padding <px>', 'Desktop margin around the recording', '40')
  .option('--no-cache', 'Force re-record (ignore cached video)')
  .option('--no-frame-duplication', 'Disable frame duplication')
  .option('--partial', 'Keep partial output on failure')
  .action(async (script, opts) => {
    opts.logLevel = opts.quiet ? 'quiet' : opts.verbose ? 'verbose' : 'normal';
    const { run } = await import('./commands/record.js');
    await run(script, opts);
  });

program
  .command('gif')
  .description('Convert MP4 to GIF')
  .argument('<input>', 'Input MP4 file')
  .option('--fps <fps>', 'Output FPS', '12')
  .option('--width <px>', 'Output width', '800')
  .option('--no-loop', 'Disable looping')
  .action(async (input, opts) => {
    const { run } = await import('./commands/gif.js');
    await run(input, opts);
  });

program
  .command('validate')
  .description('Validate a demo script')
  .argument('<script>', 'Path to the demo script')
  .action(async (script) => {
    const { run } = await import('./commands/validate.js');
    await run(script);
  });

program
  .command('review')
  .description('Open a recording synced to its script timeline in the browser')
  .argument('<script>', 'Path to the demo script')
  .option('--port <n>', 'HTTP port (default 9345; busy ports fall back to a free one)', '9345')
  .option(
    '--output-dir <dir>',
    'Directory holding this script’s recordings (default: output/<script-name>)',
  )
  .action(async (script, opts) => {
    requireEditorUI();
    const { run } = await import('./commands/review.js');
    await run(script, opts);
  });

program
  .command('verify')
  .description(
    'Check recorded assets are still current (FRESH/STALE/MISSING per still, plus the timing sidecar)',
  )
  .argument('<script>', 'Path to the demo script')
  .option('--output-dir <dir>', 'Output directory containing manifest.json and timeline.json')
  .action(async (script, opts) => {
    const { run } = await import('./commands/verify.js');
    await run(script, opts);
  });

program
  .command('doctor')
  .description('Check prerequisites')
  .action(async () => {
    const { run } = await import('./commands/doctor.js');
    await run();
  });

// Asset cache management (plan 099). Errors print one plain line and exit 1
// — no stack trace. `record --no-cache` is video-only and unrelated.
const runCache = async (
  subcommand: 'list' | 'fetch' | 'update' | 'remove',
  args: string[],
  opts: { kind?: string; version?: string } = {},
): Promise<void> => {
  try {
    const { run } = await import('./commands/cache.js');
    await run(subcommand, args, opts);
  } catch (err) {
    console.error(`✗ ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }
};

const cacheCmd = program
  .command('cache')
  .description(
    'Manage the community plugin/theme asset cache (~/.cache/obsidian-demo-recorder; ODR_CACHE_DIR overrides)',
  );

cacheCmd
  .command('list')
  .description('List cached assets: kind, key, tag, resolution, size, age')
  .option('--kind <kind>', 'Only list "plugins" or "themes"')
  .action(async (opts) => {
    await runCache('list', [], opts);
  });

cacheCmd
  .command('fetch')
  .description(
    'Resolve a plugin/theme by id-or-name and download its latest release into the cache',
  )
  .argument('<kind>', 'plugins | themes')
  .argument('<id-or-name>', 'Community index id or display name')
  .action(async (kind: string, idOrName: string) => {
    await runCache('fetch', [kind, idOrName]);
  });

cacheCmd
  .command('update')
  .description('Re-check "latest" entries and download new tags (pinned entries are never touched)')
  .argument('[kind]', 'plugins | themes')
  .argument('[id-or-name]', 'Limit the update to one entry')
  .action(async (kind: string | undefined, idOrName: string | undefined) => {
    await runCache('update', kind && idOrName ? [kind, idOrName] : []);
  });

cacheCmd
  .command('remove')
  .description('Remove cached assets for a key (all tags, or one tag with --version)')
  .argument('<kind>', 'plugins | themes')
  .argument('<id-or-name>', 'Community index id or display name (as cached)')
  .option('--version <tag>', 'Only remove this release tag')
  .action(async (kind: string, idOrName: string, opts: { version?: string }) => {
    await runCache('remove', [kind, idOrName], opts);
  });

/**
 * Fail fast BEFORE printing a URL that would render {"error":"not found"} —
 * tsup's clean step wipes dist/editor on every rebuild, so the UI must be
 * (re)built for the editor to serve anything (plan 037). Shared by every
 * browser-opening command: the guard belongs to both, and the message is part
 * of what someone muscle-memorises.
 */
function requireEditorUI(): void {
  const editorIndex = path.join(__dirname, '..', 'dist', 'editor', 'index.html');
  if (!existsSync(editorIndex)) {
    console.error('✗ Editor UI not built — run: npm run build:editor');
    process.exit(1);
  }
}

program
  .command('editor')
  .description('Open the visual script editor (timeline, run, review)')
  .argument('[script]', 'Path to the demo script')
  .option('--port <n>', 'HTTP port (default 9345; busy ports fall back to a free one)', '9345')
  .option(
    '--output-dir <dir>',
    'Directory holding this script’s recordings (default: output/<script-name>)',
  )
  .action(async (script, opts) => {
    requireEditorUI();
    const { run } = await import('./commands/editor.js');
    await run(script, opts);
  });

const __filename = fileURLToPath(import.meta.url);

/**
 * True when this module is the process entry, so it should parse argv.
 *
 * Matching is on the entry's *basename*, not a path suffix. A global `npm link`
 * resolves to `<prefix>/bin/<name>`, but a local install resolves to
 * `node_modules/.bin/<name>`, and `.bin/odr` does not end with `/bin/odr` — a
 * suffix test silently skipped argument parsing there, so `odr` would have run
 * and ignored its own flags.
 */
export function isDirectRun(arg: string, self: string = __filename): boolean {
  const name = path.basename(arg);
  return arg === self || name === 'cli.js' || name === 'obsidian-demo-recorder' || name === 'odr';
}

// The branded header is evaluated lazily so colour/TTY are read when help is
// actually rendered, not at import time (plan 048). One newline of our own:
// commander already separates pre-help text from the usage block with a
// newline, so two here render as two blank lines (operator feedback).
program.addHelpText('before', () => {
  const header = brandHeader();
  return header ? `${header}\n` : '';
});

if (isDirectRun(process.argv[1] || '')) {
  program.parse();
}
