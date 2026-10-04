import path from 'path';
import { printBrandHeader } from '../brand.js';
import {
  collectReviewMedia,
  openBrowser,
  resolvePortOption,
  startEditorServer,
  type EditorServer,
} from './editor.js';
import { verifyTimeline } from './verify.js';

/**
 * `review` (plan 064): one command from "I have a recording" to the video
 * playing against its script in the browser.
 *
 * The shortcut is the gift; the PREFLIGHT is the feature. Right now
 * "there is nothing to review" is a discovery you make by looking at an empty
 * panel. This command resolves the output directory up front and, when there
 * is no recording in it, says so in one line, names the command that fixes it,
 * and exits non-zero — without opening a browser at all (Invariant 6, and the
 * same posture `doctor` and `validate` already take).
 *
 * Two rules are imported rather than reimplemented: 061's collectReviewMedia
 * (which files count as recordings — notably NOT the `.raw.mp4` cache capture)
 * and 062's verifyTimeline (the four timing states). A preflight that disagreed
 * with the editor it is about to open would be worse than no preflight.
 */
export async function run(
  scriptPath: string,
  opts: { port?: string; outputDir?: string; openFn?: (url: string) => void },
): Promise<EditorServer> {
  const resolvedPath = path.resolve(scriptPath);
  // Deliberately NOT loading the script: a script that no longer parses must
  // still let you watch its last recording — the video is the artefact under
  // discussion, and gating on the script would block exactly the case you reach
  // for review after breaking something. The server reports scriptError itself.

  // 065's rule: an explicit --output-dir wins, verbatim (no <script-name>
  // appended, because `record --output-dir` does not append one either).
  const outputDir = opts.outputDir
    ? path.resolve(opts.outputDir)
    : path.join(process.cwd(), 'output', path.basename(resolvedPath, path.extname(resolvedPath)));

  const media = collectReviewMedia(outputDir).filter((m) => m.kind === 'video');
  console.log(`▸ Looking in: ${outputDir}`);

  if (media.length === 0) {
    console.error(`✗ No recording to review in ${outputDir}`);
    console.error(`  record one first: obsidian-demo-recorder record ${scriptPath}`);
    process.exit(1);
  }

  for (const m of media) {
    // ISO seconds are for machines; minutes are for choosing a take by eye.
    const when = m.mtime.slice(0, 16).replace('T', ' ');
    console.log(`  · ${m.file} — ${(m.bytes / 1024 / 1024).toFixed(1)} MB, ${when} UTC`);
  }

  // One vocabulary, three surfaces: the CLI preflight, `verify`, and the
  // editor's status chip all read the same sidecar through the same function.
  const timeline = await verifyTimeline(outputDir, { scriptPath: resolvedPath });
  if (timeline.status === 'fresh') {
    console.log('▸ Timing: exact (timeline.json)');
  } else if (timeline.status === 'none') {
    console.log('! Timing: estimates only — no timeline.json, so clip positions are approximate');
  } else if (timeline.status === 'stale') {
    console.log('! Timing: the script changed since this recording — positions may be off');
  } else {
    console.log('! Timing: the sidecar’s video is gone — falling back to estimates');
  }

  let port: number;
  try {
    port = resolvePortOption(opts.port);
  } catch (err: any) {
    console.error(`✗ ${err.message}`);
    process.exit(1);
  }

  printBrandHeader();

  const editor = await startEditorServer({
    scriptPath,
    port,
    outputDir: opts.outputDir,
  });

  if (editor.state.scriptError) {
    console.error(`! Script failed to load: ${editor.state.scriptError}`);
  }
  const url = `http://127.0.0.1:${editor.port}/#review`;
  console.log(`▸ Review: ${url}`);
  (opts.openFn ?? openBrowser)(url);
  return editor;
}
