import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts', 'src/cli.ts', 'src/commands/editor.ts'],
  format: ['esm'],
  dts: true,
  clean: true,
  sourcemap: true,
  splitting: false,
  // analyze-script.ts (editor) uses the TypeScript compiler API at runtime;
  // bundling typescript.js breaks (its internal dynamic requires don't survive
  // the ESM wrapper), so it stays an external import — installed from source,
  // devDependencies are present.
  external: ['typescript'],
});
