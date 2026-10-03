import path from 'path';
import { execFileSync } from 'child_process';

/** Local fail-fast for gif numeric flags (commands stay independent files). */
function requirePositiveInt(value: unknown, flag: string): number | null {
  const n = Number(value);
  if (!Number.isFinite(n) || !Number.isInteger(n) || n <= 0) {
    console.error(`✗ ${flag} must be a positive integer`);
    process.exitCode = 1;
    return null;
  }
  return n;
}

export async function run(input: string, opts: Record<string, any>): Promise<void> {
  const resolvedInput = path.resolve(input);
  const parsed = path.parse(resolvedInput);
  const output = path.join(parsed.dir, `${parsed.name}.gif`);
  // Case-insensitive: `clip.GIF` would otherwise resolve to `clip.gif` and
  // -y would overwrite the source on macOS/Windows (case-insensitive FS).
  if (output.toLowerCase() === resolvedInput.toLowerCase()) {
    console.error(`✗ Refusing to overwrite input file: ${input}`);
    process.exitCode = 1;
    return;
  }
  const fps = requirePositiveInt(opts.fps ?? 12, 'gif fps');
  const width = requirePositiveInt(opts.width ?? 800, 'gif width');
  if (fps === null || width === null) return;

  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-i',
      input,
      '-vf',
      `fps=${fps},scale=${width}:-1:flags=lanczos,split[s0][s1];[s0]palettegen[p];[s1][p]paletteuse`,
      ...(opts.loop !== false ? ['-loop', '0'] : []),
      output,
    ],
    { stdio: 'inherit' },
  );

  console.log(`✓ GIF saved: ${output}`);
}
