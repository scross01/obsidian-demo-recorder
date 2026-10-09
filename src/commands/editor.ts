import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import crypto from 'node:crypto';
import path from 'node:path';
import { spawn, type ChildProcess } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { loadScript, findToolRoot } from './load-script.js';
import { printBrandHeader } from '../brand.js';
import { analyzeScript } from '../analyze-script.js';
import { verifyManifest } from './verify.js';
import { findObsidian, findFfmpegVersion } from './doctor.js';
import { readOdrVersion } from './record.js';
import { generateScriptSource } from '../codegen.js';
import { canonicalJson, validateScriptModel, STILL_ID_RE } from '../editor-schema.js';
import type { VideoScript } from '../types.js';

/**
 * Visual editor server (plan 034): a localhost-only HTTP server that serves
 * the static SPA from `dist/editor/` and a JSON API over the loaded script,
 * its runs (stills manifests), and the record pipeline. No new runtime
 * dependencies — node:http + fs + child_process; run progress streams over
 * Server-Sent Events. Security posture (Design decision 7): bind 127.0.0.1
 * only, every file-serving endpoint resolves inside a whitelisted root and
 * rejects `..` traversal with 400, JSON bodies capped at 1 MB.
 *
 * Plan 035 adds the write path: `PUT /api/model` validates the posted model
 * structurally (editor-schema), regenerates TypeScript (codegen), and only
 * writes after BOTH the lossy-import self-check and the semantic round-trip
 * (temp-write → loadScript → canonical-JSON compare) pass — a saved script
 * must load to exactly the model the user saw on screen.
 *
 * Plan 037 makes the editor usable without a script argument: `GET /api/browse`
 * lists one directory level (read-only), `POST /api/open` and `POST /api/new`
 * load scripts through the same loader as the CLI argument, and the last ten
 * opened scripts persist as recents in `~/.obsidian-demo-recorder/editor.json`.
 */

/** Editor server port; exported so the review command shares one default. */
export const DEFAULT_PORT = 9345;
const JSON_BODY_LIMIT = 1024 * 1024; // 1 MB
const RECENTS_LIMIT = 10;

// ── Community index courier (plan 097) ────────────────────────────────
// GET /api/community-index caches Obsidian's curated indexes for the Vault
// tab's add-time validation. The server is a DUMB COURIER (fetch + cache):
// id-or-name resolution policy lives in the recorder (src/vault.ts) and the
// client keeps only a thin add-time check, so client and recorder cannot
// drift. 10-minute TTL; failures surface as 502 and the client degrades.
const COMMUNITY_INDEX_URLS: Record<'plugins' | 'themes', string> = {
  plugins:
    'https://raw.githubusercontent.com/obsidianmd/obsidian-releases/master/community-plugins.json',
  themes:
    'https://raw.githubusercontent.com/obsidianmd/obsidian-releases/master/community-css-themes.json',
};
const COMMUNITY_INDEX_TTL_MS = 10 * 60 * 1000;
const communityIndexCache = new Map<string, { fetchedAt: number; entries: unknown[] }>();

/** Test hook: drop the cached indexes (each server instance shares the
 *  module-level cache, so suites must reset it between assertions). */
export function clearCommunityIndexCache(): void {
  communityIndexCache.clear();
}

export interface EditorScriptInfo {
  model: VideoScript;
  lossy: boolean;
  lossyReason?: string;
  lossyLine?: number;
  scriptPath: string;
  /** sha256 of the raw script file content — If-Match guard for PUT /api/model. */
  hash: string;
}

export interface RecentEntry {
  path: string;
  /** ISO-8601 timestamp of when the script was last opened. */
  openedAt: string;
}

export interface EditorState {
  odrVersion: string;
  script: EditorScriptInfo | null;
  scriptError?: string;
  outputDir: string;
  /** True when `outputDir` came from --output-dir rather than the derived
   *  `output/<script-name>/` (plan 065) — so the UI can say so instead of
   *  implying it is looking in the obvious place. */
  outputDirIsOverride: boolean;
  /** Most-recent-first opened scripts (plan 037); always present. */
  recents: RecentEntry[];
}

interface RunInfo {
  id: string;
  lines: string[];
  done: boolean;
  exitCode: number | null;
  artifacts: string[];
  /** Spawn time (Date.now()) — media mtimes older than this predate the run. */
  startedAt: number;
  /** True when this run was spawned with `--preview` (plan 048 review fix).
   *  A preview never writes media, so the exit handler must not report the
   *  files an earlier real run left in the output directory. */
  preview: boolean;
  child: ChildProcess | null;
  subscribers: Set<(event: unknown) => void>;
}

export interface EditorServerOptions {
  /** Script file to load; omit for a script-less editor (runs list only). */
  scriptPath?: string;
  /** Explicit output directory (plan 065) — the same value `record
   *  --output-dir` takes, used verbatim (no `<script-name>` appended, because
   *  record does not append one either). Overrides the derived
   *  `output/<script-name>/` for the script loaded at launch, and is threaded
   *  into the spawned `record` so a recording started from the editor lands
   *  where the editor is looking. Consumed by that script: opening a different
   *  script falls back to the derived default. */
  outputDir?: string;
  /** Listen port; default 9345. 0 picks an ephemeral port (tests). */
  port?: number;
  /** Base dir for `output/` resolution and the record spawn cwd (tests inject this). */
  cwd?: string;
  /** Injectable script loader (tests stub the tsx subprocess). */
  loadScriptFn?: (resolvedPath: string) => VideoScript;
  /** Injectable record-command spawner (tests substitute a fake pipeline). */
  recordCommand?: (args: string[], cwd: string) => ChildProcess;
  /** Static SPA root override (tests point this at a fixture dir). */
  editorDistDir?: string;
  /** Recents store location override (tests inject a temp file). */
  recentsPath?: string;
}

export interface EditorServer {
  server: http.Server;
  port: number;
  state: EditorState;
  close(): Promise<void>;
}

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.map': 'application/json',
  // Plan 061: Review plays the recording in the browser. Without a correct
  // video type the <video> element refuses the file.
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
};

/** Extensions Review will serve as playable media (plan 061). */
const REVIEW_VIDEO_EXT = new Set(['.mp4', '.webm', '.gif']);

const TOOL_ROOT = findToolRoot(path.dirname(fileURLToPath(import.meta.url)));
const require = createRequire(import.meta.url);

/** Resolve the record CLI like the bin does: dist entry when built, tsx source otherwise. */
function defaultRecordCommand(args: string[], cwd: string): ChildProcess {
  const distCli = path.join(TOOL_ROOT, 'dist', 'cli.js');
  if (fs.existsSync(distCli)) {
    return spawn(process.execPath, [distCli, ...args], { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
  }
  const tsxPath = require.resolve('tsx');
  const srcCli = path.join(TOOL_ROOT, 'src', 'cli.ts');
  return spawn(process.execPath, ['--import', tsxPath, srcCli, ...args], {
    cwd,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function sendJson(res: http.ServerResponse, status: number, body: unknown): void {
  const json = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(json),
  });
  res.end(json);
}

/**
 * Resolve a requested subpath STRICTLY inside a whitelisted root (Invariant 6,
 * Design decision 7): `..` segments, absolute paths, or anything escaping the
 * root are rejected (caller answers 400).
 */
function resolveInsideRoot(root: string, ...segments: string[]): string | null {
  const target = path.resolve(root, ...segments);
  if (target !== root && !target.startsWith(root + path.sep)) return null;
  return target;
}

/** Artifact paths worth reporting after a run: videos and the stills manifest,
 *  filtered to files whose mtime is not older than `startedAt` (a run only
 *  claims what was written during it — leftovers from an earlier recording
 *  surface in /api/runs as `fromEarlierRun` media instead). */
function collectArtifacts(dir: string, startedAt: number): string[] {
  try {
    return fs
      .readdirSync(dir)
      .filter((f) => /\.(mp4|webm|gif)$/.test(f) || f === 'manifest.json')
      .map((f) => {
        const filePath = path.join(dir, f);
        try {
          return fs.statSync(filePath).mtimeMs >= startedAt ? filePath : null;
        } catch {
          // Vanished between readdir and stat — claim it; the run just
          // finished, so a media file in its output dir is most likely its
          // own (and the safe failure mode is over-reporting, not silence).
          return filePath;
        }
      })
      .filter((f): f is string => f !== null);
  } catch {
    return [];
  }
}

/** One media file as the runs list reports it: path, last-modified time, and
 *  whether it predates the current run (i.e. an earlier recording wrote it).
 *  Determinism note: the fresh/stale verdict uses the run's spawn time, not
 *  the exit time, so artifacts written DURING the run are correctly fresh. */
export interface MediaEntry {
  file: string;
  mtime: string;
  fromEarlierRun: boolean;
}

/**
 * Snapshot the media in `dir` with provenance: anything whose mtime predates
 * `startedAt` was written before this run began — a preview never writes any,
 * and a real run only claims files modified after it spawned.
 */
function collectMediaWithProvenance(dir: string, startedAt: number | null): MediaEntry[] {
  try {
    return fs
      .readdirSync(dir)
      .filter((f) => /\.(mp4|webm|gif)$/.test(f))
      .map((f) => {
        const filePath = path.join(dir, f);
        let mtimeMs = 0;
        try {
          mtimeMs = fs.statSync(filePath).mtimeMs;
        } catch {
          // Vanished between readdir and stat — report it with epoch mtime;
          // it will read as stale, which is the safe direction.
        }
        return {
          file: filePath,
          mtime: new Date(mtimeMs).toISOString(),
          fromEarlierRun: startedAt === null || mtimeMs < startedAt,
        };
      })
      .sort((a, b) => a.file.localeCompare(b.file));
  } catch {
    return [];
  }
}

/**
 * Recordings Review can play (plan 061), newest first. Deliberately a
 * DIFFERENT selection from collectMediaWithProvenance: `*.raw.mp4` is the
 * un-rendered capture the cache keeps, not a recording anyone should watch —
 * offering it as "the recording" would misdescribe what was rendered. Exported
 * so the `review` CLI command preflights against exactly this rule instead of
 * re-implementing it.
 */
export function collectReviewMedia(dir: string): Array<{
  file: string;
  bytes: number;
  mtime: string;
  kind: 'video' | 'gif';
}> {
  let names: string[];
  try {
    names = fs.readdirSync(dir);
  } catch {
    return [];
  }
  return names
    .filter((f) => REVIEW_VIDEO_EXT.has(path.extname(f).toLowerCase()))
    .filter((f) => !f.toLowerCase().endsWith('.raw.mp4'))
    .map((f) => {
      const filePath = path.join(dir, f);
      let bytes = 0;
      let mtimeMs = 0;
      try {
        const st = fs.statSync(filePath);
        bytes = st.size;
        mtimeMs = st.mtimeMs;
      } catch {
        // Vanished between readdir and stat — report zeros; it reads as empty,
        // which is the safe direction.
      }
      return {
        file: f,
        bytes,
        mtime: new Date(mtimeMs).toISOString(),
        kind: path.extname(f).toLowerCase() === '.gif' ? ('gif' as const) : ('video' as const),
      };
    })
    .sort((a, b) => b.mtime.localeCompare(a.mtime) || a.file.localeCompare(b.file));
}

/**
 * Serve a file with HTTP Range support so a <video> element can seek (plan
 * 061). 200 + Accept-Ranges for a plain GET, 206 + Content-Range for a range,
 * 416 when the start offset is past EOF. A malformed Range header is ignored
 * (full 200) rather than refused. Streams — a recording is never read whole
 * into memory the way a still is.
 */
function serveFileWithRange(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  filePath: string,
): void {
  const ext = path.extname(filePath).toLowerCase();
  const size = fs.statSync(filePath).size;
  const headers: Record<string, string> = {
    'Content-Type': MIME[ext] ?? 'application/octet-stream',
    'Accept-Ranges': 'bytes',
  };
  const range = req.headers.range;
  const match = range ? /^bytes=(\d*)-(\d*)$/.exec(range.trim()) : null;
  if (!range || !match) {
    res.writeHead(200, { ...headers, 'Content-Length': String(size) });
    fs.createReadStream(filePath).pipe(res);
    return;
  }
  const [, rawStart, rawEnd] = match;
  const start = rawStart === '' ? size - Number(rawEnd) : Number(rawStart);
  const end = rawStart === '' || rawEnd === '' ? size - 1 : Number(rawEnd);
  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= size) {
    res.writeHead(416, { ...headers, 'Content-Range': `bytes */${size}` });
    res.end();
    return;
  }
  const last = Math.min(end, size - 1);
  res.writeHead(206, {
    ...headers,
    'Content-Range': `bytes ${start}-${last}/${size}`,
    'Content-Length': String(last - start + 1),
  });
  fs.createReadStream(filePath, { start, end: last }).pipe(res);
}

/**
 * Cheap demo-script probe (plan 043): an import from the package specifier
 * within the first 4 KB. The full loader remains the authority at open time
 * — this only decides whether the browse listing offers OPEN, so a random
 * TypeScript file never presents itself as a demo script.
 */
const SCRIPT_IMPORT_RE = /from\s+['"]obsidian-demo-recorder['"]/;
function looksLikeDemoScript(filePath: string): boolean {
  const fd = fs.openSync(filePath, 'r');
  try {
    const buf = Buffer.alloc(4096);
    const bytes = fs.readSync(fd, buf, 0, buf.length, 0);
    return SCRIPT_IMPORT_RE.test(buf.toString('utf8', 0, bytes));
  } catch {
    return false;
  } finally {
    fs.closeSync(fd);
  }
}

/**
 * Load a script file into an EditorScriptInfo with the plan-034 semantics:
 * purity analysis, macro-shaped-model detection, source hash. Shared by the
 * CLI-argument load (buildState) and the open/new endpoints (plan 037) so the
 * lossy handling is inherited, not reimplemented. Throws with the loader's
 * message; callers decide fatal vs scriptError.
 */
function loadScriptInfo(resolvedPath: string, options: EditorServerOptions): EditorScriptInfo {
  const source = fs.readFileSync(resolvedPath, 'utf8');
  const analyze = analyzeScript(source);
  const load = options.loadScriptFn ?? loadScript;
  const model = load(resolvedPath);
  // Design decision 3: macros on the loaded model are code-shaped — the
  // editor cannot round-trip them even if the source literal looks pure.
  const modelMacros = (model as { macros?: unknown }).macros;
  const info: EditorScriptInfo = {
    model,
    lossy: analyze.lossy,
    lossyReason: analyze.reason,
    lossyLine: analyze.line,
    scriptPath: resolvedPath,
    hash: scriptHash(source),
  };
  if (!analyze.lossy && modelMacros) {
    return {
      ...info,
      lossy: true,
      lossyReason: 'script uses macros — macro-generated actions cannot be edited',
    };
  }
  return info;
}

/**
 * The directory a script's assets live in: an explicit --output-dir wins,
 * otherwise the historical `output/<script-name>/` (plan 065). `resolved` is
 * the script path, or null when no script is loaded. Every site that decides
 * `state.outputDir` calls THIS, so the media list, the stills, the verify
 * check and the record spawn can never end up looking in different places.
 */
function resolveScriptOutputDir(cwd: string, resolved: string | null, override?: string): string {
  if (override && resolved) return path.resolve(override);
  return resolved
    ? path.join(cwd, 'output', path.basename(resolved, path.extname(resolved)))
    : path.join(cwd, 'output');
}

/** Build the editor state: resolve + load the script when a path is given. */
function buildState(options: EditorServerOptions, recentsPath: string): EditorState {
  const cwd = options.cwd ?? process.cwd();
  const state: EditorState = {
    odrVersion: readOdrVersion(),
    script: null,
    outputDir: resolveScriptOutputDir(cwd, null),
    outputDirIsOverride: false,
    recents: readRecents(recentsPath),
  };

  if (options.scriptPath) {
    const resolvedPath = path.resolve(options.scriptPath);
    try {
      state.script = loadScriptInfo(resolvedPath, options);
      state.outputDir = resolveScriptOutputDir(cwd, resolvedPath, options.outputDir);
      state.outputDirIsOverride = Boolean(options.outputDir);
    } catch (err: any) {
      state.scriptError = err.message;
    }
  }
  return state;
}

// ── Recents store (plan 037) ─────────────────────────────────────────────
// The editor's first persisted state: { version: 1, recents: [...] }, most
// recent first, deduped by path, capped at RECENTS_LIMIT. Read/write
// failures are non-fatal (the editor still starts; recents are just empty).

export function defaultRecentsPath(): string {
  return path.join(os.homedir(), '.obsidian-demo-recorder', 'editor.json');
}

function readRecents(recentsPath: string): RecentEntry[] {
  try {
    const raw = JSON.parse(fs.readFileSync(recentsPath, 'utf8')) as {
      recents?: RecentEntry[];
    };
    if (!Array.isArray(raw.recents)) return [];
    return raw.recents.filter(
      (r) => r && typeof r.path === 'string' && typeof r.openedAt === 'string',
    );
  } catch (err: unknown) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
      console.error(`! editor recents unavailable (${(err as Error).message}) — starting empty`);
    }
    return [];
  }
}

function writeRecents(recentsPath: string, recents: RecentEntry[]): void {
  try {
    fs.mkdirSync(path.dirname(recentsPath), { recursive: true });
    fs.writeFileSync(recentsPath, JSON.stringify({ version: 1, recents }, null, 2));
  } catch (err: unknown) {
    console.error(`! editor recents could not be saved (${(err as Error).message})`);
  }
}

/** Move (or add) scriptPath to the front of the recents list and persist it. */
function recordRecent(recentsPath: string, scriptPath: string): RecentEntry[] {
  const rest = readRecents(recentsPath).filter((r) => r.path !== scriptPath);
  const next = [{ path: scriptPath, openedAt: new Date().toISOString() }, ...rest].slice(
    0,
    RECENTS_LIMIT,
  );
  writeRecents(recentsPath, next);
  return next;
}

/** sha256 of raw file content — the same recipe as the record manifest's script hash. */
function scriptHash(content: string): string {
  return crypto.createHash('sha256').update(content).digest('hex');
}

/** Routes that need the mutable run registry; created once per server. */
export async function startEditorServer(options: EditorServerOptions = {}): Promise<EditorServer> {
  const cwd = options.cwd ?? process.cwd();
  const recentsPath = options.recentsPath ?? defaultRecentsPath();
  const state = buildState(options, recentsPath);
  const editorDistDir = options.editorDistDir ?? path.join(TOOL_ROOT, 'dist', 'editor');

  let activeRun: RunInfo | null = null;
  const runs = new Map<string, RunInfo>();

  const broadcast = (run: RunInfo, event: unknown): void => {
    for (const sub of run.subscribers) {
      try {
        sub(event);
      } catch {
        run.subscribers.delete(sub);
      }
    }
  };

  const startRecord = (opts: { stills?: boolean; preview?: boolean } = {}): RunInfo => {
    const scriptPath = state.script?.scriptPath;
    if (!scriptPath) throw new Error('no script loaded');
    const run: RunInfo = {
      id: `${Date.now()}`,
      lines: [],
      done: false,
      exitCode: null,
      artifacts: [],
      startedAt: Date.now(),
      preview: opts.preview === true,
      child: null,
      subscribers: new Set(),
    };
    const args = ['record', scriptPath];
    if (opts.preview) args.push('--preview');
    else if (opts.stills) args.push('--stills');
    // Plan 065: a recording started from an editor that is serving a custom
    // --output-dir must land in THAT directory. Without this the editor shows
    // /tmp/my-takes/demo.mp4 while every RECORD writes to output/demo/ — you
    // would review a stale take forever. Appended ONLY in the override case so
    // the default spawn arguments stay byte-identical (plan 047 pins them).
    if (state.outputDirIsOverride) args.push('--output-dir', state.outputDir);
    const spawnFn = options.recordCommand ?? defaultRecordCommand;
    run.child = spawnFn(args, cwd);
    activeRun = run;
    runs.set(run.id, run);

    const pipe = (stream: NodeJS.ReadableStream | null): void => {
      if (!stream) return;
      let buffer = '';
      stream.on('data', (chunk: Buffer) => {
        buffer += chunk.toString('utf8');
        let idx: number;
        while ((idx = buffer.indexOf('\n')) !== -1) {
          const line = buffer.slice(0, idx).replace(/\r$/, '');
          buffer = buffer.slice(idx + 1);
          if (line) {
            run.lines.push(line);
            broadcast(run, { type: 'log', line });
          }
        }
      });
    };
    pipe(run.child.stdout);
    pipe(run.child.stderr);

    run.child.on('error', (err) => {
      run.lines.push(`spawn error: ${err.message}`);
      broadcast(run, { type: 'log', line: `spawn error: ${err.message}` });
    });
    run.child.on('exit', (code) => {
      run.done = true;
      run.exitCode = code ?? 1;
      // A preview run creates no media (no screencast, no stills, no manifest),
      // so scanning the output directory would report whatever an earlier real
      // run left there — the operator read that as the preview having written
      // files. Preview exits with an empty artifact list instead.
      run.artifacts = run.preview ? [] : collectArtifacts(state.outputDir, run.startedAt);
      broadcast(run, {
        type: 'exit',
        code: run.exitCode,
        artifacts: run.artifacts,
        preview: run.preview,
      });
      for (const sub of run.subscribers) run.subscribers.delete(sub);
      if (activeRun === run) activeRun = null;
    });
    return run;
  };

  /**
   * Shared tail of POST /api/open and POST /api/new (plan 037): load a `.ts`
   * file through the same loader as the CLI argument (lossy scripts open
   * read-only, exactly as plan 034 handles them), swap it into state, record
   * the recency. Answers 400 with the loader's message on failure and returns
   * false so the caller knows not to touch anything further.
   */
  const openScript = (res: http.ServerResponse, rawPath: string): boolean => {
    const resolvedPath = path.resolve(rawPath);
    if (!resolvedPath.endsWith('.ts')) {
      sendJson(res, 400, { error: `not a demo script (must end .ts): ${resolvedPath}` });
      return false;
    }
    if (!fs.existsSync(resolvedPath) || !fs.statSync(resolvedPath).isFile()) {
      sendJson(res, 400, { error: `script not found: ${resolvedPath}` });
      return false;
    }
    let info: EditorScriptInfo;
    try {
      info = loadScriptInfo(resolvedPath, options);
    } catch (err: unknown) {
      sendJson(res, 400, { error: (err as Error).message });
      return false;
    }
    state.script = info;
    delete state.scriptError;
    // Plan 065: the --output-dir override is CONSUMED by the launch script.
    // Carrying it over to a different script would put that script's board
    // beside the first one's stills and recordings, with nothing on screen
    // saying the two do not belong together.
    state.outputDir = resolveScriptOutputDir(cwd, resolvedPath);
    state.outputDirIsOverride = false;
    state.recents = recordRecent(recentsPath, resolvedPath);
    sendJson(res, 200, { ok: true, script: info });
    return true;
  };

  const server = http.createServer((req, res) => {
    void handle(req, res).catch((err: unknown) => {
      sendJson(res, 500, { error: (err as Error).message });
    });
  });

  const handle = async (req: http.IncomingMessage, res: http.ServerResponse): Promise<void> => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');

    if (url.pathname.startsWith('/api/')) {
      await handleApi(req, res, url);
      return;
    }

    // ── Static SPA (dist/editor) ──────────────────────────────────────────
    // Plan 037: the guard is index.html-aware. tsup's `clean: true` wipes
    // dist/editor on every rebuild, leaving an empty directory — a
    // directory-only check would fall through to the SPA fallback's opaque
    // {"error":"not found"}. Missing shell → remediation, never a bare 404.
    if (!fs.existsSync(editorDistDir) || !fs.existsSync(path.join(editorDistDir, 'index.html'))) {
      sendJson(res, 500, {
        error: 'Editor UI not built — run: npm run build:editor',
      });
      return;
    }
    const rel = url.pathname === '/' ? 'index.html' : url.pathname.replace(/^\/+/, '');
    const filePath = resolveInsideRoot(editorDistDir, rel);
    if (!filePath) {
      sendJson(res, 400, { error: 'invalid path' });
      return;
    }
    if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
      // SPA fallback: unknown paths get the app shell.
      const index = path.join(editorDistDir, 'index.html');
      if (fs.existsSync(index)) {
        res.writeHead(200, { 'Content-Type': MIME['.html'] });
        res.end(fs.readFileSync(index));
      } else {
        sendJson(res, 404, { error: 'not found' });
      }
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] ?? 'application/octet-stream' });
    res.end(fs.readFileSync(filePath));
  };

  const handleApi = async (
    req: http.IncomingMessage,
    res: http.ServerResponse,
    url: URL,
  ): Promise<void> => {
    // ── GET /api/state ─────────────────────────────────────────────────
    if (req.method === 'GET' && url.pathname === '/api/state') {
      sendJson(res, 200, state);
      return;
    }

    // ── GET /api/summary (doctor-lite) ─────────────────────────────────
    if (req.method === 'GET' && url.pathname === '/api/summary') {
      sendJson(res, 200, {
        node: process.version,
        obsidian: findObsidian(),
        ffmpeg: findFfmpegVersion(),
      });
      return;
    }

    // ── GET /api/community-index?kind=plugins|themes (plan 097) ────────
    // Courier for Obsidian's curated indexes: raw entries + fetchedAt,
    // cached 10 min. The Vault tab validates add-time input against it and
    // degrades to "unverified" on failure — a 502 is a normal answer here.
    if (req.method === 'GET' && url.pathname === '/api/community-index') {
      const kind = url.searchParams.get('kind');
      if (kind !== 'plugins' && kind !== 'themes') {
        sendJson(res, 400, { error: 'kind must be "plugins" or "themes"' });
        return;
      }
      const cached = communityIndexCache.get(kind);
      if (cached && Date.now() - cached.fetchedAt < COMMUNITY_INDEX_TTL_MS) {
        sendJson(res, 200, { ok: true, entries: cached.entries, fetchedAt: cached.fetchedAt });
        return;
      }
      try {
        const res_ = await fetch(COMMUNITY_INDEX_URLS[kind], {
          signal: AbortSignal.timeout(15_000),
          headers: { 'User-Agent': 'obsidian-demo-recorder' },
        });
        if (!res_.ok) throw new Error(`index fetch → HTTP ${res_.status}`);
        const entries = (await res_.json()) as unknown;
        if (!Array.isArray(entries)) throw new Error('index is not an array');
        const fetchedAt = Date.now();
        communityIndexCache.set(kind, { fetchedAt, entries });
        sendJson(res, 200, { ok: true, entries, fetchedAt });
      } catch (err) {
        sendJson(res, 502, {
          ok: false,
          error: `community ${kind} index unreachable: ${(err as Error).message}`,
        });
      }
      return;
    }

    // ── GET /api/runs ──────────────────────────────────────────────────
    // Entries carry the media sitting in the output dir WITH provenance:
    // each file whose mtime predates the current run (or the last run's
    // spawn time) is flagged `fromEarlierRun`, so the UI can say "this was
    // written by an earlier recording" instead of listing it silently.
    if (req.method === 'GET' && url.pathname === '/api/runs') {
      const list: Array<{ run: string; manifest: unknown; media: MediaEntry[] }> = [];
      const push = (run: string, dir: string): void => {
        // The most recent finished run sets the provenance baseline for the
        // dir; with no run yet this session, everything reads as earlier.
        const recent = [...runs.values()]
          .filter((r) => r.done)
          .sort((a, b) => b.startedAt - a.startedAt)[0];
        list.push({
          run,
          manifest: readManifest(dir),
          media: collectMediaWithProvenance(dir, recent?.startedAt ?? null),
        });
      };
      if (state.script) {
        // One output dir per script: its own run record.
        push(path.basename(state.outputDir), state.outputDir);
      } else {
        // No script: list every output/<name>/manifest.json under output/.
        const root = state.outputDir;
        let entries: string[] = [];
        try {
          entries = fs
            .readdirSync(root, { withFileTypes: true })
            .filter((e) => e.isDirectory())
            .map((e) => e.name)
            .sort();
        } catch {
          // No output dir yet → empty list.
        }
        for (const name of entries) {
          const dir = path.join(root, name);
          if (readManifest(dir) !== null) push(name, dir);
        }
      }
      sendJson(res, 200, { runs: list });
      return;
    }

    // ── GET /api/verify?run=<name> (FRESH/STALE/MISSING per still) ─────
    if (req.method === 'GET' && url.pathname === '/api/verify') {
      const root = resolveRunRoot(url.searchParams.get('run'));
      if (!root) {
        sendJson(res, 400, { error: 'invalid run path' });
        return;
      }
      try {
        const entries = await verifyManifest(root);
        sendJson(res, 200, { entries });
      } catch {
        sendJson(res, 404, { error: 'no manifest found for this run' });
      }
      return;
    }

    // ── GET /api/stills?run=<name>&file=<name> ─────────────────────────
    if (req.method === 'GET' && url.pathname === '/api/stills') {
      const root = resolveRunRoot(url.searchParams.get('run'));
      const file = url.searchParams.get('file');
      if (!root || !file) {
        sendJson(res, 400, { error: 'invalid run or file path' });
        return;
      }
      const filePath = resolveInsideRoot(root, file);
      if (!filePath) {
        sendJson(res, 400, { error: 'path traversal rejected' });
        return;
      }
      if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
        sendJson(res, 404, { error: 'still not found' });
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] ?? 'application/octet-stream' });
      res.end(fs.readFileSync(filePath));
      return;
    }

    // ── GET /api/media (plan 061) — what Review can play, newest first ──
    if (req.method === 'GET' && url.pathname === '/api/media') {
      sendJson(res, 200, { media: collectReviewMedia(state.outputDir) });
      return;
    }

    // ── GET /api/video?file=<name> (plan 061) — seekable media ───────────
    // Range support is the whole point: without 206 responses a browser can
    // play a video but cannot scrub it.
    if (req.method === 'GET' && url.pathname === '/api/video') {
      const root = resolveRunRoot(url.searchParams.get('run'));
      const file = url.searchParams.get('file');
      if (!root || !file) {
        sendJson(res, 400, { error: 'invalid run or file path' });
        return;
      }
      // Extension whitelist BEFORE touching the filesystem, then the same
      // root confinement as /api/stills (Invariant 6).
      if (!REVIEW_VIDEO_EXT.has(path.extname(file).toLowerCase())) {
        sendJson(res, 400, { error: 'not a reviewable video file' });
        return;
      }
      const filePath = resolveInsideRoot(root, file);
      if (!filePath) {
        sendJson(res, 400, { error: 'path traversal rejected' });
        return;
      }
      if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
        sendJson(res, 404, { error: 'video not found' });
        return;
      }
      serveFileWithRange(req, res, filePath);
      return;
    }

    // ── GET /api/timeline (plan 061) — the measured timing sidecar ───────
    // 404 when absent is NOT a failure: recordings made before the sidecar
    // existed (and every stills-only run) have none, and the client falls back
    // to estimated clip positions with a visible label.
    if (req.method === 'GET' && url.pathname === '/api/timeline') {
      const root = resolveRunRoot(url.searchParams.get('run'));
      if (!root) {
        sendJson(res, 400, { error: 'invalid run path' });
        return;
      }
      try {
        const raw = fs.readFileSync(path.join(root, 'timeline.json'), 'utf8');
        sendJson(res, 200, JSON.parse(raw));
      } catch {
        sendJson(res, 404, { error: 'no timing sidecar for this recording' });
      }
      return;
    }

    // ── POST /api/record { stills?: boolean } ──────────────────────────
    if (req.method === 'POST' && url.pathname === '/api/record') {
      const body = await readJsonBody(req, res);
      if (body === undefined) return; // readJsonBody already answered
      if (activeRun && !activeRun.done) {
        sendJson(res, 409, { error: 'a recording is already in progress', run: activeRun.id });
        return;
      }
      if (!state.script) {
        sendJson(res, 400, { error: 'no script loaded' });
        return;
      }
      const run = startRecord({ stills: body?.stills === true, preview: body?.preview === true });
      sendJson(res, 200, { run: run.id, events: `/api/events?run=${run.id}` });
      return;
    }

    // ── PUT /api/model { model, hash } — validate + codegen + atomic save ──
    if (req.method === 'PUT' && url.pathname === '/api/model') {
      await handleSave(req, res);
      return;
    }

    // ── GET /api/source (plan 092) — the raw script file + its hash ──────
    // Works for lossy scripts too (view-only there); hash is the same
    // If-Match guard value both save paths use.
    if (req.method === 'GET' && url.pathname === '/api/source') {
      if (!state.script) {
        sendJson(res, 400, { error: 'no script loaded' });
        return;
      }
      const source = fs.readFileSync(state.script.scriptPath, 'utf8');
      sendJson(res, 200, { source, hash: scriptHash(source) });
      return;
    }

    // ── POST /api/source { source, hash } (plan 092) — apply an edited
    // script source. Same pipeline as the model save, driven from the text:
    // hash guard → purity analysis → temp-write + real loader → macro check
    // → model validation → atomic rename → full state reload.
    if (req.method === 'POST' && url.pathname === '/api/source') {
      await handleSourceApply(req, res);
      return;
    }

    // ── GET /api/browse?dir=<absolutePath> (plan 037) ─────────────────────
    // Read-only, one directory level; dir omitted → the server's cwd.
    if (req.method === 'GET' && url.pathname === '/api/browse') {
      const raw = url.searchParams.get('dir');
      const dir = raw ? path.resolve(raw) : cwd;
      let stat: fs.Stats;
      try {
        stat = fs.statSync(dir);
      } catch {
        sendJson(res, 400, { error: `directory not found: ${dir}` });
        return;
      }
      if (!stat.isDirectory()) {
        sendJson(res, 400, { error: `not a directory: ${dir}` });
        return;
      }
      let dirents: fs.Dirent[];
      try {
        dirents = fs.readdirSync(dir, { withFileTypes: true });
      } catch (err: unknown) {
        sendJson(res, 400, { error: `cannot list ${dir}: ${(err as Error).message}` });
        return;
      }
      const entries = dirents
        .filter((e) => !e.name.startsWith('.'))
        .map((e) => {
          const isDir = e.isDirectory();
          return {
            name: e.name,
            path: path.join(dir, e.name),
            isDir,
            // Plan 043: OPEN is offered only for .ts files that import from
            // the package — a demo-script header probe, not a full load.
            isScript:
              !isDir && e.name.endsWith('.ts') && looksLikeDemoScript(path.join(dir, e.name)),
          };
        })
        .sort((a, b) => (a.isDir !== b.isDir ? (a.isDir ? -1 : 1) : a.name.localeCompare(b.name)));
      const parent = path.dirname(dir) === dir ? null : path.dirname(dir);
      sendJson(res, 200, { dir, parent, entries });
      return;
    }

    // ── POST /api/open { path } (plan 037) ────────────────────────────────
    if (req.method === 'POST' && url.pathname === '/api/open') {
      const body = await readJsonBody(req, res);
      if (body === undefined) return;
      const target = typeof body.path === 'string' ? body.path : undefined;
      if (!target) {
        sendJson(res, 400, { error: 'body must be { path }' });
        return;
      }
      openScript(res, target);
      return;
    }

    // ── POST /api/new { dir, id } (plan 037) ──────────────────────────────
    // Writes <dir>/<id>.demo.ts from the starter template, then loads it like
    // /api/open. Refuses to overwrite (409); id obeys the plan-030 kebab rule.
    if (req.method === 'POST' && url.pathname === '/api/new') {
      const body = await readJsonBody(req, res);
      if (body === undefined) return;
      const dir = typeof body.dir === 'string' ? path.resolve(body.dir) : undefined;
      const id = typeof body.id === 'string' ? body.id : undefined;
      if (!dir || !id) {
        sendJson(res, 400, { error: 'body must be { dir, id }' });
        return;
      }
      if (!STILL_ID_RE.test(id)) {
        sendJson(res, 400, {
          error: `invalid script id "${id}" — use kebab-case: lowercase letters, digits, single dashes`,
        });
        return;
      }
      let stat: fs.Stats;
      try {
        stat = fs.statSync(dir);
      } catch {
        sendJson(res, 400, { error: `directory not found: ${dir}` });
        return;
      }
      if (!stat.isDirectory()) {
        sendJson(res, 400, { error: `not a directory: ${dir}` });
        return;
      }
      const filePath = path.join(dir, `${id}.demo.ts`);
      if (fs.existsSync(filePath)) {
        sendJson(res, 409, { error: `file already exists: ${filePath}` });
        return;
      }
      fs.writeFileSync(filePath, newScriptSource(id));
      openScript(res, filePath);
      return;
    }

    // ── POST /api/stop (SIGTERM the active run's child) ────────────────
    if (req.method === 'POST' && url.pathname === '/api/stop') {
      if (!activeRun || activeRun.done || !activeRun.child) {
        sendJson(res, 409, { error: 'no recording in progress' });
        return;
      }
      activeRun.child.kill('SIGTERM');
      sendJson(res, 200, { ok: true });
      return;
    }

    // ── POST /api/close (plan 044): clear the loaded script, keep the
    // server running — the UI returns to the open screen. Refuses while a
    // run is active (close never kills a run); recents are preserved.
    if (req.method === 'POST' && url.pathname === '/api/close') {
      if (activeRun && !activeRun.done) {
        sendJson(res, 409, { error: 'a run is in progress — stop it first' });
        return;
      }
      if (!state.script) {
        sendJson(res, 400, { error: 'no script loaded' });
        return;
      }
      state.script = null;
      delete state.scriptError;
      // Restore the default output root: stills serving falls back to
      // state.outputDir when no script is loaded, so a stale per-script
      // root would leak the closed project's stills into the next one. The
      // --output-dir override went with the closed script (plan 065).
      state.outputDir = resolveScriptOutputDir(cwd, null);
      state.outputDirIsOverride = false;
      sendJson(res, 200, { ok: true });
      return;
    }

    // ── GET /api/events?run=<id> (SSE) ─────────────────────────────────
    if (req.method === 'GET' && url.pathname === '/api/events') {
      const runId = url.searchParams.get('run') ?? '';
      const run = runs.get(runId);
      if (!run) {
        sendJson(res, 404, { error: `unknown run "${runId}"` });
        return;
      }
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
      });
      const write = (event: unknown): void => {
        res.write(`data: ${JSON.stringify(event)}\n\n`);
      };
      res.write('retry: 1000\n\n');
      for (const line of run.lines) write({ type: 'log', line });
      if (run.done) {
        write({
          type: 'exit',
          code: run.exitCode,
          artifacts: run.artifacts,
          preview: run.preview,
        });
        res.end();
        return;
      }
      run.subscribers.add(write);
      req.on('close', () => {
        run.subscribers.delete(write);
      });
      return;
    }

    sendJson(res, 404, { error: `unknown API route ${req.method} ${url.pathname}` });
  };

  /**
   * Whitelisted file root for still serving: the script's own output dir when
   * a script is loaded, otherwise `output/` with `run` naming a subdirectory.
   */
  const resolveRunRoot = (runParam: string | null): string | null => {
    if (state.script) return state.outputDir;
    const root = state.outputDir;
    if (!runParam) return root;
    return resolveInsideRoot(root, runParam);
  };

  /**
   * The save pipeline (plan 035, Design decision 4): hash guard (409 on a
   * file changed on disk) → structural validation → codegen → lossy
   * self-check → semantic round-trip (temp-write in the target directory,
   * loadScript, canonical-JSON compare) → atomic rename. Any failure past
   * validation writes nothing.
   */
  const handleSave = async (req: http.IncomingMessage, res: http.ServerResponse): Promise<void> => {
    const body = await readJsonBody(req, res);
    if (body === undefined) return; // readJsonBody already answered
    if (!state.script) {
      sendJson(res, 400, { error: 'no script loaded' });
      return;
    }
    if (state.script.lossy) {
      sendJson(res, 403, {
        error: 'script is read-only — macro-using or impure scripts cannot be saved',
      });
      return;
    }
    const postedModel = body.model as VideoScript | undefined;
    const postedHash = typeof body.hash === 'string' ? body.hash : undefined;
    if (!postedModel || typeof postedModel !== 'object' || !postedHash) {
      sendJson(res, 400, { error: 'body must be { model, hash }' });
      return;
    }

    // If-Match guard: the save lands on what the client loaded.
    const currentSource = fs.readFileSync(state.script.scriptPath, 'utf8');
    if (scriptHash(currentSource) !== postedHash) {
      sendJson(res, 409, { error: 'file changed on disk — reload' });
      return;
    }

    // (a+b) structural validation, including the plan-030 still-id rules.
    const errors = validateScriptModel(postedModel);
    if (errors.length > 0) {
      sendJson(res, 400, { error: 'model failed validation', errors });
      return;
    }

    // (c) codegen.
    let source: string;
    try {
      source = await generateScriptSource(postedModel);
    } catch (err: unknown) {
      sendJson(res, 500, {
        error: `codegen failed — nothing was written: ${(err as Error).message}`,
      });
      return;
    }

    // (d) lossy self-check: the generated source must itself be pure data.
    const analyze = analyzeScript(source);
    if (analyze.lossy) {
      sendJson(res, 500, {
        error: `generated source is not pure data (${analyze.reason}) — nothing was written`,
      });
      return;
    }

    // (e) semantic round-trip: temp-write beside the target, load it back,
    // canonical-JSON-compare against the posted model. The temp name keeps a
    // .ts extension (the loader resolves by module type) but is hidden.
    const target = state.script.scriptPath;
    const dir = path.dirname(target);
    const ext = path.extname(target) || '.ts';
    const tempPath = path.join(
      dir,
      `.${path.basename(target, ext)}.editor-save-${process.pid}-${Date.now()}${ext}`,
    );
    let roundTrip: VideoScript;
    try {
      fs.writeFileSync(tempPath, source);
      const load = options.loadScriptFn ?? loadScript;
      roundTrip = load(tempPath) as VideoScript;
    } catch (err: unknown) {
      fs.rmSync(tempPath, { force: true });
      sendJson(res, 500, {
        error: `generated script failed to load — nothing was written: ${(err as Error).message}`,
      });
      return;
    }
    if (canonicalJson(roundTrip) !== canonicalJson(postedModel)) {
      fs.rmSync(tempPath, { force: true });
      sendJson(res, 500, {
        error:
          'round-trip mismatch — the generated script loads to a different model — nothing was written',
      });
      return;
    }

    // (f) atomic rename over the target.
    fs.renameSync(tempPath, target);

    state.script = {
      ...state.script,
      model: postedModel,
      hash: scriptHash(source),
    };
    sendJson(res, 200, { ok: true, hash: scriptHash(source) });
  };

  /**
   * Plan 092 — apply an edited script source (POST /api/source). Same
   * pipeline as the model save but driven from the text, since the incoming
   * payload IS the source: hash guard → purity analysis (plus the macro
   * check loadScriptInfo applies) → temp-write + the real loader →
   * validateScriptModel → atomic rename. On success the script is reloaded
   * through loadScriptInfo — the full openScript state path — so lossy
   * flags, output dir and recency stay consistent.
   */
  const handleSourceApply = async (
    req: http.IncomingMessage,
    res: http.ServerResponse,
  ): Promise<void> => {
    const body = await readJsonBody(req, res);
    if (body === undefined) return; // readJsonBody already answered
    if (!state.script) {
      sendJson(res, 400, { error: 'no script loaded' });
      return;
    }
    if (state.script.lossy) {
      sendJson(res, 403, {
        error: 'script is read-only — macro-using or impure scripts cannot be saved',
      });
      return;
    }
    const postedSource = typeof body.source === 'string' ? body.source : undefined;
    const postedHash = typeof body.hash === 'string' ? body.hash : undefined;
    if (!postedSource || !postedHash) {
      sendJson(res, 400, { error: 'body must be { source, hash }' });
      return;
    }

    // If-Match guard: the apply lands on what the client loaded.
    const currentSource = fs.readFileSync(state.script.scriptPath, 'utf8');
    if (scriptHash(currentSource) !== postedHash) {
      sendJson(res, 409, { error: 'file changed on disk — reload' });
      return;
    }

    // Purity analysis first — the cheapest check, and it protects the
    // boilerplate semantically (impure/edits that defineScript cannot
    // express are refused before anything is written).
    const analyze = analyzeScript(postedSource);
    if (analyze.lossy) {
      sendJson(res, 500, {
        error: `edited source is not pure data (${analyze.reason}) — nothing was written`,
      });
      return;
    }

    // Temp-write beside the target and load through the real loader.
    const target = state.script.scriptPath;
    const dir = path.dirname(target);
    const ext = path.extname(target) || '.ts';
    const tempPath = path.join(
      dir,
      `.${path.basename(target, ext)}.editor-source-${process.pid}-${Date.now()}${ext}`,
    );
    let loadedModel: VideoScript;
    try {
      fs.writeFileSync(tempPath, postedSource);
      const load = options.loadScriptFn ?? loadScript;
      loadedModel = load(tempPath) as VideoScript;
    } catch (err: unknown) {
      fs.rmSync(tempPath, { force: true });
      sendJson(res, 500, {
        error: `edited script failed to load — nothing was written: ${(err as Error).message}`,
      });
      return;
    }
    // Macros on the loaded model are code-shaped — same rule loadScriptInfo
    // applies at open time.
    if ((loadedModel as { macros?: unknown }).macros) {
      fs.rmSync(tempPath, { force: true });
      sendJson(res, 403, {
        error: 'script uses macros — macro-generated actions cannot be edited',
      });
      return;
    }
    const errors = validateScriptModel(loadedModel);
    if (errors.length > 0) {
      fs.rmSync(tempPath, { force: true });
      sendJson(res, 400, { error: 'model failed validation', errors });
      return;
    }

    // Atomic rename over the target, then reload the full state exactly as
    // an open would (this re-analyzes and re-hashes the FINAL file).
    fs.renameSync(tempPath, target);
    try {
      state.script = loadScriptInfo(target, options);
      delete state.scriptError;
    } catch (err: unknown) {
      // The rename succeeded; the load of the identical bytes already
      // passed. This is defensive only — surface it as a server error.
      sendJson(res, 500, {
        error: `applied but failed to reload state: ${(err as Error).message}`,
      });
      return;
    }
    sendJson(res, 200, { ok: true, hash: scriptHash(postedSource) });
  };

  const readJsonBody = async (
    req: http.IncomingMessage,
    res: http.ServerResponse,
  ): Promise<Record<string, unknown> | undefined> => {
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of req) {
      size += (chunk as Buffer).length;
      if (size > JSON_BODY_LIMIT) {
        sendJson(res, 413, { error: 'request body exceeds 1 MB' });
        return undefined;
      }
      chunks.push(chunk as Buffer);
    }
    if (chunks.length === 0) return {};
    try {
      return JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>;
    } catch {
      sendJson(res, 400, { error: 'invalid JSON body' });
      return undefined;
    }
  };

  return await new Promise((resolve, reject) => {
    const wantedPort = options.port ?? DEFAULT_PORT;
    const listen = (port: number, retryOnBusy: boolean): void => {
      const onError = (err: NodeJS.ErrnoException): void => {
        server.removeListener('listening', onListening);
        if (retryOnBusy && err.code === 'EADDRINUSE') {
          // Design decision 8: busy port → pick a free one and log the URL.
          listen(0, false);
          return;
        }
        reject(err);
      };
      const onListening = (): void => {
        const addr = server.address();
        const actualPort = typeof addr === 'object' && addr ? addr.port : wantedPort;
        server.removeListener('error', onError);
        resolve({
          server,
          port: actualPort,
          state,
          close: () =>
            new Promise<void>((resolveClose) => {
              if (activeRun && !activeRun.done && activeRun.child) {
                activeRun.child.kill('SIGTERM');
              }
              server.close(() => resolveClose());
            }),
        });
      };
      server.once('error', onError);
      server.once('listening', onListening);
      server.listen(port, '127.0.0.1');
    };
    listen(wantedPort, wantedPort !== 0);
  });
}

function readManifest(dir: string): unknown {
  try {
    return JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
  } catch {
    return null;
  }
}

/**
 * Starter template for POST /api/new (plan 037) — the README quick-start
 * shape: a pure-data `defineScript` with id/title, one scene, and
 * open-file + type + wait actions.
 */
function newScriptSource(id: string): string {
  const title = id
    .split('-')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
  return `import { defineScript } from 'obsidian-demo-recorder';

export default defineScript({
  id: '${id}',
  title: '${title}',
  format: 'mp4',
  width: 1024,
  height: 640,
  fps: 30,
  scenes: [
    {
      id: 'scene-1',
      name: 'First scene',
      actions: [
        { type: 'open-file', name: 'Untitled' },
        { type: 'wait', ms: 500 },
        { type: 'focus-editor' },
        { type: 'type', text: 'Hello from obsidian-demo-recorder!', delay: 50 },
        { type: 'wait', ms: 1000 },
      ],
    },
  ],
});
`;
}

/**
 * Validate --port once, for every browser-opening command. Throws with the
 * exact message the editor used to print inline; callers render `✗ ${message}`
 * and exit 1, so the CLI text is unchanged (plan 064).
 */
export function resolvePortOption(value: string | undefined): number {
  if (value === undefined) return DEFAULT_PORT;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0 || n > 65535) {
    throw new Error(`--port must be an integer between 0 and 65535 (got "${value}")`);
  }
  return n;
}

/** Best-effort platform browser open; the URL is always printed regardless. */
export function openBrowser(url: string): void {
  const cmd =
    process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'start' : 'xdg-open';
  try {
    const child = spawn(cmd, [url], { stdio: 'ignore', detached: true });
    child.unref();
  } catch {
    // Best-effort: the URL is printed either way.
  }
}

export async function run(
  scriptPath: string | undefined,
  opts: { port?: string; outputDir?: string },
): Promise<void> {
  let port: number;
  try {
    port = resolvePortOption(opts.port);
  } catch (err: any) {
    console.error(`✗ ${err.message}`);
    process.exit(1);
  }

  // Banner before the (possibly slow) server start; an invalid --port stays a
  // bare error above (plan 048).
  printBrandHeader();

  const editor = await startEditorServer({ scriptPath, port, outputDir: opts.outputDir });

  if (editor.state.scriptError) {
    console.error(`! Script failed to load: ${editor.state.scriptError}`);
  }
  const url = `http://127.0.0.1:${editor.port}`;
  console.log(`▸ Editor: ${url}`);
  if (editor.state.script) {
    console.log(`   Script: ${editor.state.script.scriptPath}`);
    // Say which directory the assets come from whenever it is NOT the obvious
    // one — otherwise a custom --output-dir looks like an empty project.
    if (editor.state.outputDirIsOverride) {
      console.log(`   Output: ${editor.state.outputDir} (--output-dir)`);
    }
  } else {
    console.log('Open or create a script in the browser.');
  }
  openBrowser(url);
  // The listening server keeps the process alive; nothing else to do here.
}
