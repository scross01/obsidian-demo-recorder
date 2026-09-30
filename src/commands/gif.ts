import path from 'path';
import { execFileSync } from 'child_process';

export async function run(input: string, opts: Record<string, any>): Promise<void> {
  const resolvedInput = path.resolve(input);
  const parsed = path.parse(resolvedInput);
  const output = path.join(parsed.dir, `${parsed.name}.gif`);
  if (path.resolve(output) === resolvedInput) {
    console.error(`❌ Refusing to overwrite input file: ${input}`);
    process.exitCode = 1;
    return;
  }
  const fps = opts.fps || 12;
  const width = opts.width || 800;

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

  console.log(`✅ GIF saved: ${output}`);
}
