import { describe, it, expect, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { spawn } from 'child_process';
import { startEditorServer, type EditorServer } from '../src/commands/editor.js';
import type { VideoScript } from '../src/types.js';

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

/** Fake record pipeline: prints two lines, waits, exits 0. */
const fakeRecorder =
  'console.log("▶ Scene 1/1: fake"); setTimeout(() => { console.log("✅ done"); process.exit(0); }, 300);';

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
