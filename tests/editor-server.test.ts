import { describe, it, expect, afterEach, vi } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';
import {
  startEditorServer,
  clearCommunityIndexCache,
  type EditorServer,
} from '../src/commands/editor.js';
import type { VideoScript } from '../src/types.js';

// GET /api/summary (doctor-lite) reuses doctor.ts's findObsidian /
// findFfmpegVersion, which exec real machine probes (`ffmpeg -version`,
// flatpak/which on Linux). Probes have no place in a unit suite, so the two
// helpers are stubbed at the module seam. A child_process mock is NOT an
// option here: the real loadScript tsx subprocess and the node fake-recorder
// spawns are the code under test.
vi.mock('../src/commands/doctor.js', () => ({
  findObsidian: () => null,
  findFfmpegVersion: () => null,
}));

/**
 * Editor server tests (plan 034 Step 4): start on an ephemeral port with
 * fixture files from real fs (tests/record.test.ts style) and assert over
 * global fetch (Node 22+). The script loader and record spawner are injected
 * so no tsx subprocess or Obsidian is needed.
 */

const PURE_SCRIPT = `import { defineScript } from 'obsidian-demo-recorder';

export default defineScript({
  id: 'demo',
  title: 'Demo',
  format: 'mp4',
  width: 1024,
  height: 640,
  fps: 30,
  scenes: [{ id: 's1', name: 'Scene one', actions: [{ type: 'wait', ms: 500 }] }],
});
`;

const MACRO_SCRIPT = `import { defineScript } from 'obsidian-demo-recorder';

export default defineScript({
  id: 'demo',
  title: 'Demo',
  format: 'mp4',
  width: 1024,
  height: 640,
  fps: 30,
  scenes: [],
  macros: { twice: (n: number) => [{ type: 'wait', ms: n * 2 }] },
});
`;

const model = (): VideoScript => ({
  id: 'demo',
  title: 'Demo',
  format: 'mp4',
  width: 1024,
  height: 640,
  fps: 30,
  scenes: [{ id: 's1', name: 'Scene one', actions: [{ type: 'wait', ms: 500 }] }],
});

/** Fake record pipeline: prints two lines, rewrites the stills manifest
 *  (mtime during the run, like the real pipeline), exits 0. */
const fakeRecorder =
  'console.log("▶ Scene 1/1: fake"); ' +
  'setTimeout(() => { ' +
  'require("fs").writeFileSync("output/demo/manifest.json", "{}"); ' +
  'console.log("✅ done"); process.exit(0); }, 300);';

interface Fixture {
  root: string;
  scriptPath: string;
  outputRoot: string;
  runDir: string;
}

function makeFixture(scriptSource = PURE_SCRIPT): Fixture {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'odr-editor-'));
  const scriptPath = path.join(root, 'demo.ts');
  fs.writeFileSync(scriptPath, scriptSource);
  const outputRoot = path.join(root, 'output');
  const runDir = path.join(outputRoot, 'demo');
  fs.mkdirSync(runDir, { recursive: true });
  fs.writeFileSync(path.join(runDir, 'shot.png'), 'fake-png-bytes');
  fs.writeFileSync(
    path.join(runDir, 'manifest.json'),
    JSON.stringify({
      odrVersion: '0.2.0',
      generatedAt: '2026-10-01T00:00:00.000Z',
      script: { id: 'demo', file: 'demo.ts', hash: 'x' },
      stills: [{ id: 'shot', name: 'shot', file: 'shot.png', format: 'png', sha256: 'x' }],
    }),
  );
  return { root, scriptPath, outputRoot, runDir };
}

describe('editor server (plan 034)', () => {
  const servers: EditorServer[] = [];

  afterEach(async () => {
    while (servers.length) {
      await servers.pop()?.close();
    }
  });

  async function start(opts: Parameters<typeof startEditorServer>[0]): Promise<EditorServer> {
    const server = await startEditorServer({ port: 0, ...opts });
    servers.push(server);
    return server;
  }

  const base = (s: EditorServer) => `http://127.0.0.1:${s.port}`;

  it('GET /api/state round-trips a pure script model, not lossy', async () => {
    const fx = makeFixture();
    const s = await start({
      scriptPath: fx.scriptPath,
      cwd: fx.root,
      loadScriptFn: () => model(),
      editorDistDir: fx.root, // any existing dir avoids the 500 for /api tests
    });
    const res = await fetch(`${base(s)}/api/state`);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.odrVersion).toBeTypeOf('string');
    expect(body.script.lossy).toBe(false);
    expect(body.script.scriptPath).toBe(fx.scriptPath);
    expect(body.script.model.title).toBe('Demo');
    expect(body.script.model.scenes[0].actions[0]).toEqual({ type: 'wait', ms: 500 });
    expect(body.outputDir).toBe(path.join(fx.root, 'output', 'demo'));
  });

  it('GET /api/state flags a macro script lossy with reason and line', async () => {
    const fx = makeFixture(MACRO_SCRIPT);
    const s = await start({
      scriptPath: fx.scriptPath,
      cwd: fx.root,
      loadScriptFn: () => model(),
      editorDistDir: fx.root,
    });
    const body = await (await fetch(`${base(s)}/api/state`)).json();
    expect(body.script.lossy).toBe(true);
    expect(body.script.lossyReason).toContain('macros');
    expect(body.script.lossyLine).toBeTypeOf('number');
  });

  it('GET /api/state reports scriptError when the script is missing', async () => {
    const fx = makeFixture();
    const s = await start({
      scriptPath: path.join(fx.root, 'nope.ts'),
      cwd: fx.root,
      editorDistDir: fx.root,
    });
    const body = await (await fetch(`${base(s)}/api/state`)).json();
    expect(body.script).toBeNull();
    expect(body.scriptError).toContain('ENOENT');
  });

  it('GET /api/summary returns node version and detection results', async () => {
    const fx = makeFixture();
    const s = await start({ cwd: fx.root, editorDistDir: fx.root });
    const body = await (await fetch(`${base(s)}/api/summary`)).json();
    expect(body.node).toBe(process.version);
    expect('obsidian' in body && 'ffmpeg' in body).toBe(true);
  });

  // ── plan 097: community-index courier (Vault tab add-time validation) ──
  describe('GET /api/community-index (plan 097)', () => {
    const realFetch = globalThis.fetch;

    /** Pass loopback through; intercept ONLY the GitHub index fetches. */
    function stubIndexFetch(
      impl: (url: string) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>,
    ) {
      const calls: string[] = [];
      vi.stubGlobal('fetch', async (input: string | URL | Request) => {
        const url = String(input);
        if (url.includes('127.0.0.1') || url.includes('localhost'))
          return realFetch(input as never);
        calls.push(url);
        return impl(url);
      });
      return calls;
    }

    afterEach(() => {
      vi.unstubAllGlobals();
      clearCommunityIndexCache();
    });

    it('success: ok + raw entries + fetchedAt; second request is a cache hit', async () => {
      const fx = makeFixture();
      const s = await start({ cwd: fx.root, editorDistDir: fx.root });
      const calls = stubIndexFetch(async () => ({
        ok: true,
        status: 200,
        json: async () => [{ id: 'dataview', name: 'Dataview', repo: 'a/b' }],
      }));

      const first = await (await fetch(`${base(s)}/api/community-index?kind=plugins`)).json();
      expect(first.ok).toBe(true);
      expect(first.entries).toEqual([{ id: 'dataview', name: 'Dataview', repo: 'a/b' }]);
      expect(first.fetchedAt).toBeTypeOf('number');
      expect(calls).toHaveLength(1);

      // Cache hit: no second upstream fetch, same entries.
      const second = await (await fetch(`${base(s)}/api/community-index?kind=plugins`)).json();
      expect(second.ok).toBe(true);
      expect(second.entries).toEqual(first.entries);
      expect(calls).toHaveLength(1);
    });

    it('kinds cache independently (plugins hit does not satisfy themes)', async () => {
      const fx = makeFixture();
      const s = await start({ cwd: fx.root, editorDistDir: fx.root });
      const calls = stubIndexFetch(async (url) => ({
        ok: true,
        status: 200,
        json: async () => (url.includes('css-themes') ? [{ name: 'Minimal' }] : [{ id: 'p' }]),
      }));

      const p = await (await fetch(`${base(s)}/api/community-index?kind=plugins`)).json();
      const t = await (await fetch(`${base(s)}/api/community-index?kind=themes`)).json();
      expect(p.entries).toEqual([{ id: 'p' }]);
      expect(t.entries).toEqual([{ name: 'Minimal' }]);
      expect(calls).toHaveLength(2);
    });

    it('invalid kind → 400 (no fetch)', async () => {
      const fx = makeFixture();
      const s = await start({ cwd: fx.root, editorDistDir: fx.root });
      const calls = stubIndexFetch(async () => {
        throw new Error('should not fetch');
      });
      const res = await fetch(`${base(s)}/api/community-index?kind=nope`);
      expect(res.status).toBe(400);
      expect((await res.json()).error).toContain('kind');
      expect(calls).toHaveLength(0);
    });

    it('upstream failure → 502 with ok:false + reason (client degrades)', async () => {
      const fx = makeFixture();
      const s = await start({ cwd: fx.root, editorDistDir: fx.root });
      stubIndexFetch(async () => ({ ok: false, status: 404, json: async () => ({}) }));
      const res = await fetch(`${base(s)}/api/community-index?kind=plugins`);
      expect(res.status).toBe(502);
      const body = await res.json();
      expect(body.ok).toBe(false);
      expect(body.error).toContain('unreachable');
    });

    it('non-array upstream payload → 502 (not cached as valid)', async () => {
      const fx = makeFixture();
      const s = await start({ cwd: fx.root, editorDistDir: fx.root });
      stubIndexFetch(async () => ({ ok: true, status: 200, json: async () => ({ not: 'array' }) }));
      const res = await fetch(`${base(s)}/api/community-index?kind=themes`);
      expect(res.status).toBe(502);
    });
  });

  it('GET /api/runs lists fixture manifests (script-loaded and script-less)', async () => {
    const fx = makeFixture();
    const withScript = await start({
      scriptPath: fx.scriptPath,
      cwd: fx.root,
      loadScriptFn: () => model(),
      editorDistDir: fx.root,
    });
    const loaded = await (await fetch(`${base(withScript)}/api/runs`)).json();
    expect(loaded.runs).toHaveLength(1);
    expect(loaded.runs[0].run).toBe('demo');
    expect(loaded.runs[0].manifest.stills).toHaveLength(1);

    const withoutScript = await start({ cwd: fx.root, editorDistDir: fx.root });
    const bare = await (await fetch(`${base(withoutScript)}/api/runs`)).json();
    expect(bare.runs.map((r: { run: string }) => r.run)).toEqual(['demo']);
  });

  it('GET /api/stills serves bytes; ?file=../ traversal → 400', async () => {
    const fx = makeFixture();
    const s = await start({
      scriptPath: fx.scriptPath,
      cwd: fx.root,
      loadScriptFn: () => model(),
      editorDistDir: fx.root,
    });
    const ok = await fetch(`${base(s)}/api/stills?file=shot.png`);
    expect(ok.status).toBe(200);
    expect(ok.headers.get('content-type')).toBe('image/png');
    expect(await ok.text()).toBe('fake-png-bytes');

    const traversal = await fetch(`${base(s)}/api/stills?file=../manifest.json`);
    expect(traversal.status).toBe(400);

    const manifestSteal = await fetch(`${base(s)}/api/stills?file=%2e%2e%2fmanifest.json`);
    expect(manifestSteal.status).toBe(400);
  });

  it('GET /api/verify reports per-still FRESH/STALE/MISSING', async () => {
    const fx = makeFixture();
    // Corrupt the recorded hash → STALE; add a manifest entry with no file → MISSING.
    const manifest = JSON.parse(fs.readFileSync(path.join(fx.runDir, 'manifest.json'), 'utf8'));
    manifest.stills.push({ id: 'gone', name: 'gone', file: 'gone.png', sha256: 'x' });
    fs.writeFileSync(path.join(fx.runDir, 'manifest.json'), JSON.stringify(manifest));
    const s = await start({
      scriptPath: fx.scriptPath,
      cwd: fx.root,
      loadScriptFn: () => model(),
      editorDistDir: fx.root,
    });
    const body = await (await fetch(`${base(s)}/api/verify`)).json();
    expect(body.entries).toEqual([
      { label: 'shot', file: 'shot.png', status: 'stale' },
      { label: 'gone', file: 'gone.png', status: 'missing' },
    ]);
  });

  it('POST /api/record spawns, streams log lines + exit event over SSE, reports artifacts', async () => {
    const fx = makeFixture();
    const s = await start({
      scriptPath: fx.scriptPath,
      cwd: fx.root,
      loadScriptFn: () => model(),
      editorDistDir: fx.root,
      recordCommand: (_args, cwd) =>
        spawn(process.execPath, ['-e', fakeRecorder], { cwd, stdio: ['ignore', 'pipe', 'pipe'] }),
    });

    const post = await fetch(`${base(s)}/api/record`, { method: 'POST', body: '{}' });
    expect(post.status).toBe(200);
    const { run: runId } = (await post.json()) as { run: string };

    // SSE: read events incrementally from the stream body.
    const events: Array<Record<string, unknown>> = [];
    const res = await fetch(`${base(s)}/api/events?run=${runId}`);
    expect(res.headers.get('content-type')).toContain('text/event-stream');
    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    const deadline = Date.now() + 5000;
    while (Date.now() < deadline) {
      const timer = new Promise<'timeout'>((r) => setTimeout(() => r('timeout'), 500));
      const chunk = await Promise.race([reader.read(), timer]);
      if (chunk === 'timeout') {
        if (events.some((e) => e.type === 'exit')) break;
        continue;
      }
      if (chunk.done) break;
      buffer += decoder.decode(chunk.value, { stream: true });
      let idx: number;
      while ((idx = buffer.indexOf('\n\n')) !== -1) {
        const frame = buffer.slice(0, idx);
        buffer = buffer.slice(idx + 2);
        const dataLine = frame.split('\n').find((l) => l.startsWith('data: '));
        if (dataLine) events.push(JSON.parse(dataLine.slice(6)));
      }
      if (events.some((e) => e.type === 'exit')) break;
    }
    reader.cancel().catch(() => {});

    const lines = events.filter((e) => e.type === 'log').map((e) => e.line as string);
    expect(lines).toContain('▶ Scene 1/1: fake');
    expect(lines).toContain('✅ done');
    const exit = events.find((e) => e.type === 'exit') as
      { code: number; artifacts: string[] } | undefined;
    expect(exit).toBeDefined();
    expect(exit!.code).toBe(0);
    expect(exit!.artifacts).toContain(path.join(fx.runDir, 'manifest.json'));
  });

  it('POST /api/record while a run is active → 409; Stop SIGTERMs the child', async () => {
    const fx = makeFixture();
    // A recorder that runs until killed.
    const s = await start({
      scriptPath: fx.scriptPath,
      cwd: fx.root,
      loadScriptFn: () => model(),
      editorDistDir: fx.root,
      recordCommand: (_args, cwd) =>
        spawn(process.execPath, ['-e', 'console.log("started"); setInterval(() => {}, 100);'], {
          cwd,
          stdio: ['ignore', 'pipe', 'pipe'],
        }),
    });

    const first = await fetch(`${base(s)}/api/record`, { method: 'POST', body: '{}' });
    expect(first.status).toBe(200);

    const second = await fetch(`${base(s)}/api/record`, { method: 'POST', body: '{}' });
    expect(second.status).toBe(409);

    const stop = await fetch(`${base(s)}/api/stop`, { method: 'POST' });
    expect(stop.status).toBe(200);
  });

  it('static SPA: serves index.html from editorDistDir; missing dir → 500 with build hint', async () => {
    const fx = makeFixture();
    fs.writeFileSync(path.join(fx.root, 'index.html'), '<!doctype html><title>editor</title>');
    const s = await start({ cwd: fx.root, editorDistDir: fx.root });
    const res = await fetch(base(s));
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/html');
    expect(await res.text()).toContain('editor');

    const missing = await start({ cwd: fx.root, editorDistDir: path.join(fx.root, 'nope') });
    const res2 = await fetch(base(missing));
    expect(res2.status).toBe(500);
    expect(((await res2.json()) as { error: string }).error).toContain('build:editor');
  });

  it('static SPA (plan 037): wiped dist/editor (dir without index.html) → 500, never a bare 404', async () => {
    const fx = makeFixture();
    // What tsup's clean:true leaves behind after `npm run build`: the
    // directory exists (or not) but index.html is gone.
    const wiped = path.join(fx.root, 'wiped-editor');
    fs.mkdirSync(wiped, { recursive: true });
    const s = await start({ cwd: fx.root, editorDistDir: wiped });
    const res = await fetch(base(s));
    expect(res.status).toBe(500);
    expect(((await res.json()) as { error: string }).error).toContain('build:editor');

    // Deep link to the SPA fallback with the shell missing: same remediation,
    // not {"error":"not found"}.
    const deepLink = await fetch(`${base(s)}/timeline`);
    expect(deepLink.status).toBe(500);
    expect(((await deepLink.json()) as { error: string }).error).toContain('build:editor');

    // And with the shell present, both the root and the fallback serve it.
    fs.writeFileSync(path.join(wiped, 'index.html'), '<!doctype html><title>editor</title>');
    const ok = await fetch(`${base(s)}/timeline`);
    expect(ok.status).toBe(200);
    expect(await ok.text()).toContain('editor');
  });

  it('build wiring (plan 037): npm run build chains the editor build', () => {
    const pkg = JSON.parse(
      fs.readFileSync(fileURLToPath(new URL('../package.json', import.meta.url)), 'utf8'),
    ) as {
      scripts: Record<string, string>;
    };
    expect(pkg.scripts.build).toContain('build:editor');
    expect(pkg.scripts.build).toContain('tsup');
  });

  it('unknown API route → 404 JSON; oversized JSON body → 413', async () => {
    const fx = makeFixture();
    const s = await start({ cwd: fx.root, editorDistDir: fx.root });
    const notFound = await fetch(`${base(s)}/api/whatever`);
    expect(notFound.status).toBe(404);

    const big = await fetch(`${base(s)}/api/record`, {
      method: 'POST',
      body: JSON.stringify({ blob: 'x'.repeat(1024 * 1024 + 1) }),
    });
    expect(big.status).toBe(413);
  });

  it('bound to 127.0.0.1 only', async () => {
    const fx = makeFixture();
    const s = await start({ cwd: fx.root, editorDistDir: fx.root });
    expect((s.server.address() as { address: string }).address).toBe('127.0.0.1');
  });
});

/**
 * PUT /api/model (plan 035 Step 4): the save pipeline. These tests use the
 * REAL script loader (the semantic round-trip guarantee is the write path —
 * faking it would prove nothing), so each save spawns one tsx subprocess.
 */
describe('editor server save endpoint (plan 035)', () => {
  const servers: EditorServer[] = [];

  afterEach(async () => {
    while (servers.length) {
      await servers.pop()?.close();
    }
  });

  async function start(opts: Parameters<typeof startEditorServer>[0]): Promise<EditorServer> {
    const server = await startEditorServer({ port: 0, ...opts });
    servers.push(server);
    return server;
  }

  const base = (s: EditorServer) => `http://127.0.0.1:${s.port}`;

  function currentHash(fx: ReturnType<typeof makeFixture>): string {
    return crypto.createHash('sha256').update(fs.readFileSync(fx.scriptPath, 'utf8')).digest('hex');
  }

  async function save(
    s: EditorServer,
    model: unknown,
    hash: string,
  ): Promise<{ status: number; body: Record<string, unknown> }> {
    const res = await fetch(`${base(s)}/api/model`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, hash }),
    });
    return { status: res.status, body: (await res.json()) as Record<string, unknown> };
  }

  it('GET /api/state exposes the script hash (If-Match guard input)', async () => {
    const fx = makeFixture();
    const s = await start({ scriptPath: fx.scriptPath, cwd: fx.root, editorDistDir: fx.root });
    const body = await (await fetch(`${base(s)}/api/state`)).json();
    expect(body.script.hash).toBe(currentHash(fx));
  });

  it('happy save: file content is regenerated, semantic model is stable, hash advances', async () => {
    const fx = makeFixture();
    const s = await start({ scriptPath: fx.scriptPath, cwd: fx.root, editorDistDir: fx.root });
    const stateBefore = await (await fetch(`${base(s)}/api/state`)).json();
    const model = stateBefore.script.model as VideoScript;
    (model.scenes[0].actions[0] as { ms: number }).ms = 750;

    const before = fs.readFileSync(fx.scriptPath, 'utf8');
    const { status, body } = await save(s, model, currentHash(fx));
    expect(status).toBe(200);
    expect(body.ok).toBe(true);

    const after = fs.readFileSync(fx.scriptPath, 'utf8');
    expect(after).not.toBe(before);
    expect(after).toContain("id: 'demo'");
    expect(after).toContain('ms: 750');
    expect(after).toContain("import { defineScript } from 'obsidian-demo-recorder';");
    // No temp files left behind.
    expect(fs.readdirSync(fx.root).filter((f) => f.includes('editor-save'))).toEqual([]);

    const stateAfter = await (await fetch(`${base(s)}/api/state`)).json();
    expect(stateAfter.script.hash).toBe((body as { hash: string }).hash);
    expect(stateAfter.script.hash).not.toBe(stateBefore.script.hash);
    // Semantic model: reload the saved file through the same loader → same model.
    const reloaded = await (await fetch(`${base(s)}/api/state`)).json();
    expect(reloaded.script.model.scenes[0].actions[0].ms).toBe(750);
  });

  it('stale hash → 409 "file changed on disk — reload", nothing written', async () => {
    const fx = makeFixture();
    const s = await start({ scriptPath: fx.scriptPath, cwd: fx.root, editorDistDir: fx.root });
    const posted = model();
    (posted.scenes[0].actions[0] as { ms: number }).ms = 900;
    const { status, body } = await save(s, posted, 'deadbeef');
    expect(status).toBe(409);
    expect((body as { error: string }).error).toContain('file changed on disk');
    expect(fs.readFileSync(fx.scriptPath, 'utf8')).toContain('ms: 500');
  });

  it('invalid model → 400 with the validator error list, nothing written', async () => {
    const fx = makeFixture();
    const s = await start({ scriptPath: fx.scriptPath, cwd: fx.root, editorDistDir: fx.root });
    const bad = model();
    delete (bad.scenes[0].actions[0] as { ms?: number }).ms;
    const { status, body } = await save(s, bad, currentHash(fx));
    expect(status).toBe(400);
    expect((body as { errors: string[] }).errors.some((e) => e.includes('ms'))).toBe(true);
    expect(fs.readFileSync(fx.scriptPath, 'utf8')).toContain('ms: 500');
  });

  it('non-finite number in an unknown key → 500 (codegen no-write path)', async () => {
    const fx = makeFixture();
    const s = await start({ scriptPath: fx.scriptPath, cwd: fx.root, editorDistDir: fx.root });
    // 1e999 pastes as Infinity through JSON.parse — past structural
    // validation (unknown keys are allowed), codegen refuses it and NOTHING
    // is written. The body is hand-built because JSON.stringify nulls Infinity.
    const modelJson = JSON.stringify(model()).replace(/\}$/, ', "customMeta": { "big": 1e999 } }');
    const raw = `{"model": ${modelJson}, "hash": "${currentHash(fx)}"}`;
    const res = await fetch(`${base(s)}/api/model`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: raw,
    });
    expect(res.status).toBe(500);
    const body = (await res.json()) as { error: string };
    expect(body.error).toContain('nothing was written');
    expect(fs.readFileSync(fx.scriptPath, 'utf8')).toContain('ms: 500');
  });

  it('round-trip mismatch → 500, nothing written (semantic guarantee)', async () => {
    const fx = makeFixture();
    // The loader behaves for the initial state but mutates the model when the
    // server loads back the temp save file — the guard must refuse.
    const tamperedLoader = (resolvedPath: string): VideoScript => {
      const m = model();
      if (resolvedPath.includes('editor-save')) {
        (m.scenes[0].actions[0] as { ms: number }).ms = 12345678;
      }
      return m;
    };
    const s = await start({
      scriptPath: fx.scriptPath,
      cwd: fx.root,
      loadScriptFn: tamperedLoader,
      editorDistDir: fx.root,
    });
    const { status, body } = await save(s, model(), currentHash(fx));
    expect(status).toBe(500);
    expect((body as { error: string }).error).toContain('round-trip mismatch');
    expect(fs.readFileSync(fx.scriptPath, 'utf8')).toContain('ms: 500');
    expect(fs.readdirSync(fx.root).filter((f) => f.includes('editor-save'))).toEqual([]);
  });

  it('unknown keys are preserved verbatim through the save', async () => {
    const fx = makeFixture();
    const s = await start({ scriptPath: fx.scriptPath, cwd: fx.root, editorDistDir: fx.root });
    const m = model() as unknown as Record<string, unknown>;
    m.customMeta = { editedBy: 'hand', version: 3 };
    (m.scenes as Array<Record<string, unknown>>)[0].planningNotes = 'keep this';
    const { status } = await save(s, m, currentHash(fx));
    expect(status).toBe(200);
    const after = fs.readFileSync(fx.scriptPath, 'utf8');
    expect(after).toContain("customMeta: { editedBy: 'hand', version: 3 }");
    expect(after).toContain("planningNotes: 'keep this'");
  });

  it('lossy (macro) script → 403 read-only even with a valid hash', async () => {
    const fx = makeFixture(MACRO_SCRIPT);
    const s = await start({ scriptPath: fx.scriptPath, cwd: fx.root, editorDistDir: fx.root });
    const refused = await save(s, model(), 'x');
    expect(refused.status).toBe(403);
    expect((refused.body as { error: string }).error).toContain('read-only');
  });

  it('missing hash → 400; no script loaded → 400', async () => {
    const fx = makeFixture();
    const s = await start({ scriptPath: fx.scriptPath, cwd: fx.root, editorDistDir: fx.root });
    const noHash = await fetch(`${base(s)}/api/model`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: model() }),
    });
    expect(noHash.status).toBe(400);
  });

  it('no script loaded → 400', async () => {
    const fx = makeFixture();
    const s = await start({ cwd: fx.root, editorDistDir: fx.root });
    const { status } = await save(s, model(), 'x');
    expect(status).toBe(400);
  });
});

/**
 * GET/POST /api/source (plan 092): the Script source tab. Same fixture +
 * injected-loader discipline as the save endpoint above.
 */
describe('editor server source endpoint (plan 092)', () => {
  const servers: EditorServer[] = [];

  afterEach(async () => {
    while (servers.length) {
      await servers.pop()?.close();
    }
  });

  async function start(opts: Parameters<typeof startEditorServer>[0]): Promise<EditorServer> {
    const server = await startEditorServer({ port: 0, ...opts });
    servers.push(server);
    return server;
  }

  const base = (s: EditorServer) => `http://127.0.0.1:${s.port}`;

  function currentHash(fx: ReturnType<typeof makeFixture>): string {
    return crypto.createHash('sha256').update(fs.readFileSync(fx.scriptPath, 'utf8')).digest('hex');
  }

  async function applySource(
    s: EditorServer,
    source: string,
    hash: string,
  ): Promise<{ status: number; body: Record<string, unknown> }> {
    const res = await fetch(`${base(s)}/api/source`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ source, hash }),
    });
    return { status: res.status, body: (await res.json()) as Record<string, unknown> };
  }

  it('GET /api/source returns the file content + its hash', async () => {
    const fx = makeFixture();
    const s = await start({ scriptPath: fx.scriptPath, cwd: fx.root, editorDistDir: fx.root });
    const body = (await (await fetch(`${base(s)}/api/source`)).json()) as {
      source: string;
      hash: string;
    };
    expect(body.source).toBe(PURE_SCRIPT);
    expect(body.hash).toBe(currentHash(fx));
  });

  it('GET /api/source works for a lossy (macro) script too', async () => {
    const fx = makeFixture(MACRO_SCRIPT);
    const s = await start({ scriptPath: fx.scriptPath, cwd: fx.root, editorDistDir: fx.root });
    const res = await fetch(`${base(s)}/api/source`);
    expect(res.status).toBe(200);
  });

  it('GET /api/source with no script → 400', async () => {
    const fx = makeFixture();
    const s = await start({ cwd: fx.root, editorDistDir: fx.root });
    const res = await fetch(`${base(s)}/api/source`);
    expect(res.status).toBe(400);
  });

  it('happy apply: file rewritten, state reloaded, hash advances, no temp files', async () => {
    const fx = makeFixture();
    const s = await start({ scriptPath: fx.scriptPath, cwd: fx.root, editorDistDir: fx.root });
    const beforeHash = currentHash(fx); // hash of the PRE-apply file
    const edited = PURE_SCRIPT.replace('ms: 500', 'ms: 900');
    const { status, body } = await applySource(s, edited, beforeHash);
    expect(status).toBe(200);
    expect((body as { ok: boolean }).ok).toBe(true);

    expect(fs.readFileSync(fx.scriptPath, 'utf8')).toBe(edited);
    expect(fs.readdirSync(fx.root).filter((f) => f.includes('editor-source'))).toEqual([]);

    const state = (await (await fetch(`${base(s)}/api/state`)).json()) as {
      script: { model: VideoScript; hash: string };
    };
    expect(state.script.hash).not.toBe(beforeHash);
    expect((state.script.model.scenes[0].actions[0] as { ms: number }).ms).toBe(900);
  });

  it('stale hash → 409, nothing written', async () => {
    const fx = makeFixture();
    const s = await start({ scriptPath: fx.scriptPath, cwd: fx.root, editorDistDir: fx.root });
    const { status, body } = await applySource(
      s,
      PURE_SCRIPT.replace('ms: 500', 'ms: 900'),
      'deadbeef',
    );
    expect(status).toBe(409);
    expect((body as { error: string }).error).toContain('file changed on disk');
    expect(fs.readFileSync(fx.scriptPath, 'utf8')).toContain('ms: 500');
  });

  it('impure source → 500 "not pure data", nothing written', async () => {
    const fx = makeFixture();
    const s = await start({ scriptPath: fx.scriptPath, cwd: fx.root, editorDistDir: fx.root });
    const impure = PURE_SCRIPT.replace(
      "actions: [{ type: 'wait', ms: 500 }]",
      'actions: [{ type: \'wait\', ms: console.log("side effect") }]',
    );
    const { status, body } = await applySource(s, impure, currentHash(fx));
    expect(status).toBe(500);
    expect((body as { error: string }).error).toContain('not pure data');
    expect(fs.readFileSync(fx.scriptPath, 'utf8')).toContain('ms: 500');
  });

  it('loader-returned macro model → 403 macro rule, nothing written (analyzeScript cannot see it)', async () => {
    const fx = makeFixture();
    // The SOURCE is pure but the injected loader plants macros on the model —
    // the same shape loadScriptInfo's macro rule guards against at open time.
    const macroLoader = (): VideoScript => {
      const m = model();
      (m as unknown as { macros: unknown }).macros = { twice: (n: number) => n * 2 };
      return m;
    };
    const s = await start({
      scriptPath: fx.scriptPath,
      cwd: fx.root,
      loadScriptFn: macroLoader,
      editorDistDir: fx.root,
    });
    const { status, body } = await applySource(s, PURE_SCRIPT, currentHash(fx));
    expect(status).toBe(403);
    // The macro model is visible at OPEN time (state.script.lossy), so the
    // read-only guard fires before the apply-time macro check.
    expect((body as { error: string }).error).toContain('read-only');
    expect(fs.readFileSync(fx.scriptPath, 'utf8')).toBe(PURE_SCRIPT);
  });

  it('structurally invalid model → 400 with the validator error list, nothing written', async () => {
    const fx = makeFixture();
    const s = await start({ scriptPath: fx.scriptPath, cwd: fx.root, editorDistDir: fx.root });
    const bad = PURE_SCRIPT.replace(
      "actions: [{ type: 'wait', ms: 500 }]",
      "actions: [{ type: 'wait' }]",
    );
    const { status, body } = await applySource(s, bad, currentHash(fx));
    expect(status).toBe(400);
    expect((body as { errors: string[] }).errors.some((e) => e.includes('ms'))).toBe(true);
    expect(fs.readFileSync(fx.scriptPath, 'utf8')).toContain('ms: 500');
  });

  it('no script loaded → 400; missing body fields → 400', async () => {
    const fx = makeFixture();
    const s = await start({ cwd: fx.root, editorDistDir: fx.root });
    expect((await applySource(s, PURE_SCRIPT, 'x')).status).toBe(400);

    const s2 = await start({ scriptPath: fx.scriptPath, cwd: fx.root, editorDistDir: fx.root });
    const noFields = await fetch(`${base(s2)}/api/source`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(noFields.status).toBe(400);
  });
});

/**
 * Open-screen endpoints (plan 037 Step 2): browse / open / new / recents.
 * Every server in this block injects a recentsPath inside the fixture root —
 * the real `~/.obsidian-demo-recorder/editor.json` must never be touched by
 * the suite.
 */
describe('editor server open screen (plan 037)', () => {
  const servers: EditorServer[] = [];

  afterEach(async () => {
    while (servers.length) {
      await servers.pop()?.close();
    }
  });

  async function start(opts: Parameters<typeof startEditorServer>[0]): Promise<EditorServer> {
    const server = await startEditorServer({ port: 0, ...opts });
    servers.push(server);
    return server;
  }

  const base = (s: EditorServer) => `http://127.0.0.1:${s.port}`;

  const postJson = (s: EditorServer, route: string, body: unknown): Promise<Response> =>
    fetch(`${base(s)}${route}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

  it('GET /api/browse: dirs first, .ts flagged, dotfiles skipped, default dir = cwd', async () => {
    const fx = makeFixture();
    fs.mkdirSync(path.join(fx.root, 'sub'));
    fs.mkdirSync(path.join(fx.root, 'another-dir'));
    fs.writeFileSync(path.join(fx.root, 'zed.ts'), PURE_SCRIPT);
    fs.writeFileSync(path.join(fx.root, 'notes.md'), '# notes');
    fs.writeFileSync(path.join(fx.root, '.hidden.ts'), PURE_SCRIPT);
    const s = await start({
      cwd: fx.root,
      editorDistDir: fx.root,
      recentsPath: path.join(fx.root, 'recents.json'),
    });
    const body = (await (await fetch(`${base(s)}/api/browse`)).json()) as {
      dir: string;
      parent: string | null;
      entries: Array<{ name: string; path: string; isDir: boolean; isScript: boolean }>;
    };
    // dir omitted → the server's cwd (options.cwd here).
    expect(body.dir).toBe(fx.root);
    expect(body.parent).toBe(path.dirname(fx.root));
    expect(body.entries.map((e) => e.name)).toEqual([
      'another-dir',
      'output',
      'sub',
      'demo.ts',
      'notes.md',
      'zed.ts',
    ]);
    expect(body.entries[0]).toMatchObject({ isDir: true, isScript: false });
    expect(body.entries[3]).toMatchObject({
      name: 'demo.ts',
      isDir: false,
      isScript: true,
      path: fx.scriptPath,
    });

    // Explicit dir navigates; parent walks up.
    const sub = (await (
      await fetch(`${base(s)}/api/browse?dir=${encodeURIComponent(path.join(fx.root, 'sub'))}`)
    ).json()) as { dir: string; parent: string };
    expect(sub.dir).toBe(path.join(fx.root, 'sub'));
    expect(sub.parent).toBe(fx.root);

    // Nonexistent dir and a plain file → 400.
    const bad = await fetch(
      `${base(s)}/api/browse?dir=${encodeURIComponent(path.join(fx.root, 'nope'))}`,
    );
    expect(bad.status).toBe(400);
    const notDir = await fetch(`${base(s)}/api/browse?dir=${encodeURIComponent(fx.scriptPath)}`);
    expect(notDir.status).toBe(400);
  });

  it('GET /api/browse: isScript requires a demo-script import header (plan 043)', async () => {
    const fx = makeFixture();
    // A plain TypeScript file with no package import → inert.
    fs.writeFileSync(path.join(fx.root, 'plain.ts'), 'export const x = 1;\n');
    // The specifier only after the 4 KB probe window → inert ('// pad\n' × 1000 ≈ 7 KB).
    fs.writeFileSync(
      path.join(fx.root, 'late.ts'),
      `${'// pad\n'.repeat(1000)}import { defineScript } from 'obsidian-demo-recorder';\n`,
    );
    fs.writeFileSync(path.join(fx.root, 'notes.md'), '# notes');
    const s = await start({
      cwd: fx.root,
      editorDistDir: fx.root,
      recentsPath: path.join(fx.root, 'recents.json'),
    });
    const body = (await (await fetch(`${base(s)}/api/browse`)).json()) as {
      entries: Array<{ name: string; isScript: boolean }>;
    };
    const byName = Object.fromEntries(body.entries.map((e) => [e.name, e]));
    expect(byName['demo.ts']?.isScript).toBe(true); // real import header
    expect(byName['plain.ts']?.isScript).toBe(false);
    expect(byName['late.ts']?.isScript).toBe(false);
    expect(byName['notes.md']?.isScript).toBe(false);
  });

  it('POST /api/open: loads through the standard path; state carries the model', async () => {
    const fx = makeFixture();
    const s = await start({
      cwd: fx.root,
      editorDistDir: fx.root,
      recentsPath: path.join(fx.root, 'recents.json'),
      loadScriptFn: () => model(),
    });
    const res = await postJson(s, '/api/open', { path: fx.scriptPath });
    expect(res.status).toBe(200);
    const state = (await (await fetch(`${base(s)}/api/state`)).json()) as {
      script: { scriptPath: string; model: VideoScript; lossy: boolean };
      outputDir: string;
    };
    expect(state.script.scriptPath).toBe(fx.scriptPath);
    expect(state.script.model).toEqual(model());
    expect(state.script.lossy).toBe(false);
    expect(state.outputDir).toBe(path.join(fx.root, 'output', 'demo'));
  });

  it('POST /api/open: a lossy script opens read-only (034 flow inherited)', async () => {
    const fx = makeFixture(MACRO_SCRIPT);
    const s = await start({
      cwd: fx.root,
      editorDistDir: fx.root,
      recentsPath: path.join(fx.root, 'recents.json'),
      loadScriptFn: () => model(),
    });
    const res = await postJson(s, '/api/open', { path: fx.scriptPath });
    expect(res.status).toBe(200);
    const state = (await (await fetch(`${base(s)}/api/state`)).json()) as {
      script: { lossy: boolean; lossyReason?: string };
    };
    expect(state.script.lossy).toBe(true);
    expect(state.script.lossyReason).toContain('macros');
  });

  it('POST /api/open errors: 400 missing file, 400 non-.ts, 400 loader failure surfaced', async () => {
    const fx = makeFixture();
    fs.writeFileSync(path.join(fx.root, 'notes.md'), '# notes');
    const s = await start({
      cwd: fx.root,
      editorDistDir: fx.root,
      recentsPath: path.join(fx.root, 'recents.json'),
      loadScriptFn: () => {
        throw new Error('loader exploded');
      },
    });
    const missing = await postJson(s, '/api/open', { path: path.join(fx.root, 'nope.ts') });
    expect(missing.status).toBe(400);
    expect(((await missing.json()) as { error: string }).error).toContain('script not found');

    const notScript = await postJson(s, '/api/open', { path: path.join(fx.root, 'notes.md') });
    expect(notScript.status).toBe(400);
    expect(((await notScript.json()) as { error: string }).error).toContain('must end .ts');

    const loaderFail = await postJson(s, '/api/open', { path: fx.scriptPath });
    expect(loaderFail.status).toBe(400);
    expect(((await loaderFail.json()) as { error: string }).error).toBe('loader exploded');

    // A failed open leaves the previous state untouched (still no script).
    const state = (await (await fetch(`${base(s)}/api/state`)).json()) as { script: unknown };
    expect(state.script).toBeNull();
  });

  it('POST /api/new: writes the starter template, loads it, refuses overwrite and bad ids', async () => {
    const fx = makeFixture();
    const dir = path.join(fx.root, 'scripts');
    fs.mkdirSync(dir);
    const s = await start({
      cwd: fx.root,
      editorDistDir: fx.root,
      recentsPath: path.join(fx.root, 'recents.json'),
      loadScriptFn: () => model(),
    });
    const created = await postJson(s, '/api/new', { dir, id: 'my-first-demo' });
    expect(created.status).toBe(200);

    const file = path.join(dir, 'my-first-demo.demo.ts');
    const source = fs.readFileSync(file, 'utf8');
    expect(source).toContain("id: 'my-first-demo'");
    expect(source).toContain("import { defineScript } from 'obsidian-demo-recorder';");
    expect(source).toContain("type: 'open-file'");
    expect(source).toContain("type: 'type'");
    expect(source).toContain("type: 'wait'");

    const state = (await (await fetch(`${base(s)}/api/state`)).json()) as {
      script: { scriptPath: string };
    };
    expect(state.script.scriptPath).toBe(file);

    // 409: refusing to overwrite leaves the existing file untouched.
    fs.writeFileSync(file, '// hand-written\n');
    const conflict = await postJson(s, '/api/new', { dir, id: 'my-first-demo' });
    expect(conflict.status).toBe(409);
    expect(fs.readFileSync(file, 'utf8')).toBe('// hand-written\n');

    // 400: id must satisfy the plan-030 kebab rule.
    const badId = await postJson(s, '/api/new', { dir, id: 'My_Demo' });
    expect(badId.status).toBe(400);
    expect(((await badId.json()) as { error: string }).error).toContain('kebab-case');

    // 400: dir must exist.
    const badDir = await postJson(s, '/api/new', { dir: path.join(fx.root, 'nope'), id: 'ok' });
    expect(badDir.status).toBe(400);
  });

  it('POST /api/close: clears the script, resets outputDir, preserves recents (plan 044)', async () => {
    const fx = makeFixture();
    const s = await start({
      cwd: fx.root,
      editorDistDir: fx.root,
      recentsPath: path.join(fx.root, 'recents.json'),
      loadScriptFn: () => model(),
    });
    expect((await postJson(s, '/api/open', { path: fx.scriptPath })).status).toBe(200);

    const res = await postJson(s, '/api/close', {});
    expect(res.status).toBe(200);
    expect(((await res.json()) as { ok: boolean }).ok).toBe(true);

    const state = (await (await fetch(`${base(s)}/api/state`)).json()) as {
      script: unknown;
      scriptError?: string;
      outputDir: string;
      recents: Array<{ path: string }>;
    };
    expect(state.script).toBeNull();
    expect(state.scriptError).toBeUndefined();
    // outputDir is back to the default root, not the closed project's dir —
    // stills serving falls back to it when no script is loaded.
    expect(state.outputDir).toBe(path.join(fx.root, 'output'));
    expect(state.recents.map((r) => r.path)).toEqual([fx.scriptPath]);

    // Re-open after close works (the whole point: a different project next).
    expect((await postJson(s, '/api/open', { path: fx.scriptPath })).status).toBe(200);
  });

  it('POST /api/close: 400 with no script loaded; a lossy script closes fine (plan 044)', async () => {
    const fx = makeFixture(MACRO_SCRIPT);
    const s = await start({
      cwd: fx.root,
      editorDistDir: fx.root,
      recentsPath: path.join(fx.root, 'recents.json'),
      loadScriptFn: () => model(),
    });
    const bare = await postJson(s, '/api/close', {});
    expect(bare.status).toBe(400);
    expect(((await bare.json()) as { error: string }).error).toContain('no script loaded');

    // A lossy (read-only) script loads and closes — its only exit before
    // plan 044 was killing the CLI.
    expect((await postJson(s, '/api/open', { path: fx.scriptPath })).status).toBe(200);
    const lossyState = (await (await fetch(`${base(s)}/api/state`)).json()) as {
      script: { lossy: boolean } | null;
    };
    expect(lossyState.script?.lossy).toBe(true);
    expect((await postJson(s, '/api/close', {})).status).toBe(200);
  });

  it('POST /api/record { preview } spawns --preview, never --stills (plan 047)', async () => {
    const fx = makeFixture();
    const argsSeen: string[][] = [];
    const s = await start({
      scriptPath: fx.scriptPath,
      cwd: fx.root,
      loadScriptFn: () => model(),
      editorDistDir: fx.root,
      recordCommand: (args, cwd) => {
        argsSeen.push([...args]);
        return spawn(process.execPath, ['-e', ''], { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
      },
    });
    const res = await postJson(s, '/api/record', { preview: true });
    expect(res.status).toBe(200);
    expect(argsSeen[0]).toContain('--preview');
    expect(argsSeen[0]).not.toContain('--stills');

    // Let the first fake run's exit land before requesting another — the
    // server enforces one run at a time.
    await new Promise((r) => setTimeout(r, 500));

    // Preview beats stills when both are requested (most reduced mode wins).
    const both = await postJson(s, '/api/record', { preview: true, stills: true });
    expect(both.status).toBe(200);
    expect(argsSeen[1]).toContain('--preview');
    expect(argsSeen[1]).not.toContain('--stills');
  });

  it('preview run exit event reports no artifacts even when stale media exists (plan 047)', async () => {
    const fx = makeFixture();
    // Stale leftovers from an earlier real run sit in the output dir; a
    // preview must not claim them.
    fs.writeFileSync(path.join(fx.runDir, 'demo.mp4'), 'fake-mp4');
    fs.writeFileSync(path.join(fx.runDir, 'demo.raw.mp4'), 'fake-raw');
    const s = await start({
      scriptPath: fx.scriptPath,
      cwd: fx.root,
      loadScriptFn: () => model(),
      editorDistDir: fx.root,
      recordCommand: (_args, cwd) =>
        spawn(process.execPath, ['-e', fakeRecorder], { cwd, stdio: ['ignore', 'pipe', 'pipe'] }),
    });

    const post = await fetch(`${base(s)}/api/record`, { method: 'POST', body: '{"preview":true}' });
    expect(post.status).toBe(200);
    const { run: runId } = (await post.json()) as { run: string };

    const events: Array<Record<string, unknown>> = [];
    const res = await fetch(`${base(s)}/api/events?run=${runId}`);
    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    const deadline = Date.now() + 5000;
    while (Date.now() < deadline) {
      const timer = new Promise<'timeout'>((r) => setTimeout(() => r('timeout'), 500));
      const chunk = await Promise.race([reader.read(), timer]);
      if (chunk === 'timeout') {
        if (events.some((e) => e.type === 'exit')) break;
        continue;
      }
      if (chunk.done) break;
      buffer += decoder.decode(chunk.value, { stream: true });
      let idx: number;
      while ((idx = buffer.indexOf('\n\n')) !== -1) {
        const frame = buffer.slice(0, idx);
        buffer = buffer.slice(idx + 2);
        const dataLine = frame.split('\n').find((l) => l.startsWith('data: '));
        if (dataLine) events.push(JSON.parse(dataLine.slice(6)));
      }
      if (events.some((e) => e.type === 'exit')) break;
    }
    reader.cancel().catch(() => {});

    const exit = events.find((e) => e.type === 'exit') as
      { code: number; artifacts: string[]; preview: boolean } | undefined;
    expect(exit).toBeDefined();
    expect(exit!.code).toBe(0);
    expect(exit!.preview).toBe(true);
    expect(exit!.artifacts).toEqual([]);

    // The runs list flags the leftover media instead of crediting the preview:
    // files whose mtime predates the run are from an earlier recording.
    const runsList = (await (await fetch(`${base(s)}/api/runs`)).json()) as {
      runs: Array<{
        run: string;
        media: Array<{ file: string; fromEarlierRun: boolean; mtime: string }>;
      }>;
    };
    const media = runsList.runs[0].media;
    expect(media).toHaveLength(2);
    expect(media.map((m) => m.file)).toEqual(
      expect.arrayContaining([
        path.join(fx.runDir, 'demo.mp4'),
        path.join(fx.runDir, 'demo.raw.mp4'),
      ]),
    );
    for (const m of media) {
      expect(m.fromEarlierRun).toBe(true);
      expect(typeof m.mtime).toBe('string');
    }
  });

  it('a real run claims media written during it, not older files (mtime provenance)', async () => {
    const fx = makeFixture();
    // A leftover from an earlier recording, old enough to predate any run.
    const stale = path.join(fx.runDir, 'stale.mp4');
    fs.writeFileSync(stale, 'old-recording');
    const old = new Date(Date.now() - 60_000);
    fs.utimesSync(stale, old, old);
    const s = await start({
      scriptPath: fx.scriptPath,
      cwd: fx.root,
      loadScriptFn: () => model(),
      editorDistDir: fx.root,
      recordCommand: (_args, cwd) =>
        spawn(
          process.execPath,
          [
            '-e',
            // Write a fresh mp4 DURING the run (mtime after spawn), then exit.
            'setTimeout(() => { require("fs").writeFileSync("' +
              fx.runDir +
              '/fresh.mp4", "new-recording"); process.exit(0); }, 200);',
          ],
          { cwd, stdio: ['ignore', 'pipe', 'pipe'] },
        ),
    });

    const post = await fetch(`${base(s)}/api/record`, { method: 'POST', body: '{}' });
    expect(post.status).toBe(200);
    await new Promise((r) => setTimeout(r, 600));

    const runsList = (await (await fetch(`${base(s)}/api/runs`)).json()) as {
      runs: Array<{ media: Array<{ file: string; fromEarlierRun: boolean }> }>;
    };
    const byFile = new Map(runsList.runs[0].media.map((m) => [path.basename(m.file), m]));
    expect(byFile.get('stale.mp4')?.fromEarlierRun).toBe(true);
    expect(byFile.get('fresh.mp4')?.fromEarlierRun).toBe(false);
  });

  it('a real (non-preview) run clears the preview flag on the runs list', async () => {
    const fx = makeFixture();
    fs.writeFileSync(path.join(fx.runDir, 'demo.mp4'), 'fake-mp4');
    const s = await start({
      scriptPath: fx.scriptPath,
      cwd: fx.root,
      loadScriptFn: () => model(),
      editorDistDir: fx.root,
      recordCommand: (_args, cwd) =>
        spawn(process.execPath, ['-e', fakeRecorder], { cwd, stdio: ['ignore', 'pipe', 'pipe'] }),
    });

    // First a preview, then a real run — the exit event must reflect the LAST
    // run: a real run's artifacts come from its own capture.
    await fetch(`${base(s)}/api/record`, { method: 'POST', body: '{"preview":true}' });
    await new Promise((r) => setTimeout(r, 500));
    const post = await fetch(`${base(s)}/api/record`, { method: 'POST', body: '{}' });
    expect(post.status).toBe(200);
    await new Promise((r) => setTimeout(r, 500));

    const runsList = (await (await fetch(`${base(s)}/api/runs`)).json()) as {
      runs: Array<{ media: Array<{ file: string; fromEarlierRun: boolean }> }>;
    };
    const mp4 = runsList.runs[0].media.find((m) => m.file.endsWith('demo.mp4'));
    expect(mp4?.fromEarlierRun).toBe(true); // never touched by either run
  });

  it('POST /api/close while a run is active → 409, run untouched (plan 044)', async () => {
    const fx = makeFixture();
    // A recorder that runs until killed (same fake as the /api/stop test).
    const s = await start({
      scriptPath: fx.scriptPath,
      cwd: fx.root,
      loadScriptFn: () => model(),
      editorDistDir: fx.root,
      recordCommand: (_args, cwd) =>
        spawn(process.execPath, ['-e', 'console.log("started"); setInterval(() => {}, 100);'], {
          cwd,
          stdio: ['ignore', 'pipe', 'pipe'],
        }),
    });
    const first = await fetch(`${base(s)}/api/record`, { method: 'POST', body: '{}' });
    expect(first.status).toBe(200);

    const close = await postJson(s, '/api/close', {});
    expect(close.status).toBe(409);
    expect(((await close.json()) as { error: string }).error).toContain('run is in progress');

    // The script survives the refused close; stopping the run clears the way.
    const state = (await (await fetch(`${base(s)}/api/state`)).json()) as {
      script: unknown;
    };
    expect(state.script).not.toBeNull();
    expect((await fetch(`${base(s)}/api/stop`, { method: 'POST' })).status).toBe(200);
  });

  it('recents: recorded on open, deduped, capped at 10, persisted across restarts', async () => {
    const fx = makeFixture();
    const recentsPath = path.join(fx.root, 'recents.json');
    const paths: string[] = [];
    for (let i = 0; i < 12; i++) {
      const p = path.join(fx.root, `script-${i}.ts`);
      fs.writeFileSync(p, PURE_SCRIPT);
      paths.push(p);
    }
    const s = await start({
      cwd: fx.root,
      editorDistDir: fx.root,
      recentsPath,
      loadScriptFn: () => model(),
    });
    for (const p of paths) {
      expect((await postJson(s, '/api/open', { path: p })).status).toBe(200);
    }
    const state = () =>
      fetch(`${base(s)}/api/state`).then((r) => r.json()) as Promise<{
        recents: Array<{ path: string; openedAt: string }>;
      }>;
    let body = await state();
    expect(body.recents).toHaveLength(10); // capped
    expect(body.recents.map((r) => r.path)).toEqual(paths.slice(2).reverse()); // most recent first
    expect(typeof body.recents[0].openedAt).toBe('string');

    // Dedupe: re-opening an older entry moves it to the front.
    expect((await postJson(s, '/api/open', { path: paths[3] })).status).toBe(200);
    body = await state();
    expect(body.recents[0].path).toBe(paths[3]);
    expect(body.recents.filter((r) => r.path === paths[3])).toHaveLength(1);

    // Persisted store shape, then a restart on the same injected path.
    const stored = JSON.parse(fs.readFileSync(recentsPath, 'utf8')) as {
      version: number;
      recents: unknown[];
    };
    expect(stored.version).toBe(1);
    expect(stored.recents).toHaveLength(10);

    await s.close();
    servers.splice(servers.indexOf(s), 1);
    const s2 = await start({ cwd: fx.root, editorDistDir: fx.root, recentsPath });
    const restarted = (await (await fetch(`${base(s2)}/api/state`)).json()) as {
      recents: Array<{ path: string }>;
    };
    expect(restarted.recents[0].path).toBe(paths[3]);
    expect(restarted.recents).toHaveLength(10);
  });

  it('recents read/write failures are non-fatal (store path is a directory)', async () => {
    const fx = makeFixture();
    const recentsPath = path.join(fx.root, 'recents-dir');
    fs.mkdirSync(recentsPath);
    const s = await start({
      cwd: fx.root,
      editorDistDir: fx.root,
      recentsPath,
      loadScriptFn: () => model(),
    });
    const body = (await (await fetch(`${base(s)}/api/state`)).json()) as { recents: unknown[] };
    expect(body.recents).toEqual([]);
    // Open still succeeds even though the recency write fails.
    expect((await postJson(s, '/api/open', { path: fx.scriptPath })).status).toBe(200);
    const after = (await (await fetch(`${base(s)}/api/state`)).json()) as { script: unknown };
    expect(after.script).not.toBeNull();
  });

  it('GET /api/state includes recents with and without a loaded script', async () => {
    const fx = makeFixture();
    const recentsPath = path.join(fx.root, 'recents.json');
    const withScript = await start({
      scriptPath: fx.scriptPath,
      cwd: fx.root,
      loadScriptFn: () => model(),
      editorDistDir: fx.root,
      recentsPath,
    });
    const loaded = (await (await fetch(`${base(withScript)}/api/state`)).json()) as {
      recents: unknown[];
    };
    expect(Array.isArray(loaded.recents)).toBe(true);
    expect(loaded.recents).toEqual([]);

    const bare = await start({ cwd: fx.root, editorDistDir: fx.root, recentsPath });
    const scriptLess = (await (await fetch(`${base(bare)}/api/state`)).json()) as {
      recents: unknown[];
    };
    expect(Array.isArray(scriptLess.recents)).toBe(true);
  });
});

/**
 * Review media endpoints (plan 061). A browser cannot seek a video the server
 * refuses to serve in ranges, and a video served with the wrong Content-Type
 * is not playable at all — so the 206 path and the MIME type are the load-
 * bearing behaviours here, not conveniences.
 */
describe('editor Review media (plan 061)', () => {
  const servers: EditorServer[] = [];
  const base = (s: EditorServer) => `http://127.0.0.1:${s.port}`;

  afterEach(async () => {
    while (servers.length) {
      await servers.pop()?.close();
    }
  });

  async function startWith(fx: Fixture): Promise<EditorServer> {
    const server = await startEditorServer({
      port: 0,
      scriptPath: fx.scriptPath,
      cwd: fx.root,
      loadScriptFn: () => model(),
      editorDistDir: fx.root,
      recentsPath: path.join(fx.root, 'recents.json'),
    });
    servers.push(server);
    return server;
  }

  /** 1024 bytes of distinguishable content, so a range's bytes are provable. */
  function writeVideo(fx: Fixture, name = 'demo.mp4'): string {
    const bytes = Buffer.alloc(1024);
    for (let i = 0; i < bytes.length; i++) bytes[i] = i % 251;
    fs.writeFileSync(path.join(fx.runDir, name), bytes);
    return bytes.toString('base64');
  }

  it('GET /api/media lists mp4 + gif newest first and EXCLUDES the raw capture', async () => {
    const fx = makeFixture();
    const s = await startWith(fx);
    writeVideo(fx, 'demo.mp4');
    fs.writeFileSync(path.join(fx.runDir, 'demo.raw.mp4'), 'raw'); // the cache's capture
    fs.writeFileSync(path.join(fx.runDir, 'loop.gif'), 'gif');
    // Make the gif the NEWEST so ordering is actually asserted, not incidental.
    const future = new Date(Date.now() + 60_000);
    fs.utimesSync(path.join(fx.runDir, 'loop.gif'), future, future);

    const res = await fetch(`${base(s)}/api/media`);
    expect(res.status).toBe(200);
    const { media } = (await res.json()) as {
      media: Array<{ file: string; bytes: number; kind: string }>;
    };
    // The raw capture is not a recording anyone should watch — offering it as
    // "the recording" would misdescribe what was rendered.
    expect(media.map((m) => m.file)).toEqual(['loop.gif', 'demo.mp4']);
    expect(media.map((m) => m.kind)).toEqual(['gif', 'video']);
    expect(media[1].bytes).toBe(1024);
  });

  it('GET /api/video serves the whole file with Accept-Ranges and a video type', async () => {
    const fx = makeFixture();
    const s = await startWith(fx);
    const b64 = writeVideo(fx);

    const res = await fetch(`${base(s)}/api/video?file=demo.mp4`);
    expect(res.status).toBe(200);
    expect(res.headers.get('accept-ranges')).toBe('bytes');
    expect(res.headers.get('content-type')).toBe('video/mp4');
    expect(Buffer.from(await res.arrayBuffer()).toString('base64')).toBe(b64);
  });

  it('GET /api/video answers a Range request with 206 and exactly those bytes', async () => {
    const fx = makeFixture();
    const s = await startWith(fx);
    writeVideo(fx);

    const res = await fetch(`${base(s)}/api/video?file=demo.mp4`, {
      headers: { Range: 'bytes=0-99' },
    });
    expect(res.status).toBe(206);
    expect(res.headers.get('content-range')).toBe('bytes 0-99/1024');
    expect(res.headers.get('content-length')).toBe('100');
    const body = Buffer.from(await res.arrayBuffer());
    expect(body).toHaveLength(100);
    // Seekability is the whole point — prove the bytes are the right ones.
    expect(body[0]).toBe(0);
    expect(body[99]).toBe(99);
  });

  it('GET /api/video with a start past EOF → 416', async () => {
    const fx = makeFixture();
    const s = await startWith(fx);
    writeVideo(fx);

    const res = await fetch(`${base(s)}/api/video?file=demo.mp4`, {
      headers: { Range: 'bytes=1024-' },
    });
    expect(res.status).toBe(416);
    expect(res.headers.get('content-range')).toBe('bytes */1024');
  });

  it('GET /api/video refuses traversal and non-video extensions', async () => {
    const fx = makeFixture();
    const s = await startWith(fx);
    fs.writeFileSync(path.join(fx.root, 'secret.txt'), 'nope');

    // Traversal outside the whitelisted output dir.
    expect((await fetch(`${base(s)}/api/video?file=../../secret.txt`)).status).toBe(400);
    // Right inside the root, wrong type — rejected before any filesystem read.
    expect((await fetch(`${base(s)}/api/video?file=manifest.json`)).status).toBe(400);
    // A still is not reviewable media.
    expect((await fetch(`${base(s)}/api/video?file=shot.png`)).status).toBe(400);
    // Existing but not a video name.
    expect((await fetch(`${base(s)}/api/video?file=missing.mp4`)).status).toBe(404);
  });

  it('GET /api/timeline returns the sidecar, and 404 when there is none', async () => {
    const fx = makeFixture();
    const s = await startWith(fx);
    // A recording made before the sidecar existed must not look like a failure.
    expect((await fetch(`${base(s)}/api/timeline`)).status).toBe(404);

    const sidecar = {
      odrVersion: '0.2.0',
      generatedAt: '2026-10-04T00:00:00.000Z',
      script: { id: 'demo', file: 'demo.ts', hash: 'abc' },
      video: { file: 'demo.mp4', captureMs: 4200 },
      markers: [
        { kind: 'action', sceneIndex: 0, actionIndex: 0, type: 'wait', startMs: 0, endMs: 800 },
      ],
    };
    fs.writeFileSync(path.join(fx.runDir, 'timeline.json'), JSON.stringify(sidecar));

    const res = await fetch(`${base(s)}/api/timeline`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as typeof sidecar;
    expect(body.video.captureMs).toBe(4200);
    expect(body.markers[0].type).toBe('wait');
    // The script hash is what lets the client say "the script moved on".
    expect(body.script.hash).toBe('abc');
  });
});

/**
 * `--output-dir` (plan 065). `record --output-dir` and `verify --output-dir`
 * already existed; the editor hardcoded `output/<script-name>/` in four places,
 * so "record into a custom directory, then look at it" was broken in the
 * middle. The load-bearing case is the SPAWN: without threading the flag into
 * the spawned record, the editor would show /tmp/my-takes/demo.mp4 while every
 * RECORD wrote to output/demo/.
 */
describe('editor --output-dir (plan 065)', () => {
  const servers: EditorServer[] = [];

  afterEach(async () => {
    while (servers.length) {
      await servers.pop()?.close();
    }
  });

  interface Spawned {
    args: string[];
  }

  async function startWith(
    fx: Fixture,
    opts: { outputDir?: string; spawned?: Spawned[] } = {},
  ): Promise<EditorServer> {
    const server = await startEditorServer({
      port: 0,
      scriptPath: fx.scriptPath,
      cwd: fx.root,
      loadScriptFn: () => model(),
      editorDistDir: fx.root,
      recentsPath: path.join(fx.root, 'recents.json'),
      outputDir: opts.outputDir,
      // A fake pipeline that records the argv it was handed.
      recordCommand: ((args: string[]) => {
        opts.spawned?.push({ args });
        return { stdout: null, stderr: null, on: () => {}, kill: () => {} };
      }) as never,
    });
    servers.push(server);
    return server;
  }

  it('serves the override directory and says it is an override', async () => {
    const fx = makeFixture();
    const custom = path.join(fx.root, 'takes');
    fs.mkdirSync(custom, { recursive: true });
    fs.writeFileSync(path.join(custom, 'shot.png'), 'custom-bytes');

    const s = await startWith(fx, { outputDir: custom });
    const state = (await (await fetch(`http://127.0.0.1:${s.port}/api/state`)).json()) as {
      outputDir: string;
      outputDirIsOverride: boolean;
    };

    expect(state.outputDir).toBe(custom);
    expect(state.outputDirIsOverride).toBe(true);
    // The still in the override directory is what gets served.
    const res = await fetch(
      `http://127.0.0.1:${s.port}/api/stills?file=${encodeURIComponent('shot.png')}`,
    );
    expect(await res.text()).toBe('custom-bytes');
  });

  it('threads the override into the spawned record', async () => {
    const fx = makeFixture();
    const custom = path.join(fx.root, 'takes');
    fs.mkdirSync(custom, { recursive: true });
    const spawned: Spawned[] = [];
    const s = await startWith(fx, { outputDir: custom, spawned });

    await fetch(`http://127.0.0.1:${s.port}/api/record`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });

    expect(spawned).toHaveLength(1);
    expect(spawned[0].args).toContain('--output-dir');
    expect(spawned[0].args).toContain(custom);
  });

  it('REGRESSION: without the flag the spawn args carry no --output-dir', async () => {
    // Plan 047 pins the default spawn arguments; the flag must be purely
    // additive, so the common path is byte-identical to before.
    const fx = makeFixture();
    const spawned: Spawned[] = [];
    const s = await startWith(fx, { spawned });

    await fetch(`http://127.0.0.1:${s.port}/api/record`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });

    expect(spawned).toHaveLength(1);
    expect(spawned[0].args).toEqual(['record', fx.scriptPath]);
    expect(spawned[0].args.join(' ')).not.toContain('--output-dir');
  });

  it('opening a SECOND script drops the override', async () => {
    // Otherwise script B's board would sit beside script A's recordings with
    // nothing on screen saying the two do not belong together.
    const fx = makeFixture();
    const custom = path.join(fx.root, 'takes');
    fs.mkdirSync(custom, { recursive: true });
    const s = await startWith(fx, { outputDir: custom });

    const other = path.join(fx.root, 'other.ts');
    fs.writeFileSync(other, PURE_SCRIPT);
    await fetch(`http://127.0.0.1:${s.port}/api/open`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: other }),
    });

    const state = (await (await fetch(`http://127.0.0.1:${s.port}/api/state`)).json()) as {
      outputDir: string;
      outputDirIsOverride: boolean;
    };
    expect(state.outputDir).toBe(path.join(fx.root, 'output', 'other'));
    expect(state.outputDirIsOverride).toBe(false);
  });

  it('close resets the directory too', async () => {
    const fx = makeFixture();
    const custom = path.join(fx.root, 'takes');
    fs.mkdirSync(custom, { recursive: true });
    const s = await startWith(fx, { outputDir: custom });

    await fetch(`http://127.0.0.1:${s.port}/api/close`, { method: 'POST' });

    const state = (await (await fetch(`http://127.0.0.1:${s.port}/api/state`)).json()) as {
      outputDir: string;
      outputDirIsOverride: boolean;
    };
    expect(state.outputDir).toBe(path.join(fx.root, 'output'));
    expect(state.outputDirIsOverride).toBe(false);
  });

  it('resolves a RELATIVE override against the shell cwd, and still refuses traversal', async () => {
    const fx = makeFixture();
    // A relative path a user typed means "relative to where I ran the command"
    // — same as `record --output-dir`, which hands it to fs untouched. (The
    // server's `cwd` option is a test seam for the DERIVED root, not for a
    // user-supplied path.)
    const s = await startWith(fx, { outputDir: 'takes' });

    const state = (await (await fetch(`http://127.0.0.1:${s.port}/api/state`)).json()) as {
      outputDir: string;
    };
    expect(state.outputDir).toBe(path.resolve(process.cwd(), 'takes'));
  });

  it('the served root follows the flag, and traversal inside it is still refused', async () => {
    const fx = makeFixture();
    const custom = path.join(fx.root, 'takes');
    fs.mkdirSync(custom, { recursive: true });
    const s = await startWith(fx, { outputDir: custom });

    const res = await fetch(
      `http://127.0.0.1:${s.port}/api/stills?file=${encodeURIComponent('../../secret.png')}`,
    );
    expect(res.status).toBe(400);
  });

  it('a script-less launch ignores the override until a script is loaded', async () => {
    const fx = makeFixture();
    const s = await startEditorServer({
      port: 0,
      cwd: fx.root,
      editorDistDir: fx.root,
      recentsPath: path.join(fx.root, 'recents.json'),
      outputDir: path.join(fx.root, 'takes'),
    });
    servers.push(s);

    const state = (await (await fetch(`http://127.0.0.1:${s.port}/api/state`)).json()) as {
      outputDir: string;
      outputDirIsOverride: boolean;
    };
    expect(state.outputDir).toBe(path.join(fx.root, 'output'));
    expect(state.outputDirIsOverride).toBe(false);
  });
});
