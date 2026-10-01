// Ambient declaration for the package's own name. The bare-specifier fixture
// (tests/fixtures/bare-specifier.ts) imports `obsidian-demo-recorder` by
// self-name: at runtime the demo-script loader registers a resolver for it,
// but TypeScript cannot see a self-reference (package.json has no `exports`
// field), so declare the module's public surface here. Keep in sync with
// src/index.ts.
declare module 'obsidian-demo-recorder' {
  export { defineScript } from '../src/index.js';
}
