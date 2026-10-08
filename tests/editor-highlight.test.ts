import { describe, it, expect } from 'vitest';
import { highlightTypeScript } from '../editor/src/highlight';

/**
 * Plan 092: the Source tab injects the highlighted output with v-html, so
 * the highlighter must be escape-safe — no unescaped `<` or `&` from the
 * SOURCE may survive into the markup. hljs escapes by construction; these
 * tests pin that contract so a future highlighter swap cannot regress it.
 */
describe('highlightTypeScript (plan 092)', () => {
  it('escapes angle brackets from the source (script-injection attempt)', () => {
    const out = highlightTypeScript(`const s = '<img src=x onerror=alert(1)>';`);
    // The only `<` allowed are hljs's own <span class=...> wrappers.
    expect(out).toContain('&lt;img');
    expect(out).not.toContain('<img');
    expect(out).toContain('<span');
  });

  it('escapes raw < > & outside of strings too', () => {
    const out = highlightTypeScript('const a = b < c && d > e;');
    expect(out).toContain('&lt;');
    expect(out).toContain('&amp;&amp;');
    // No unescaped < anywhere except hljs's own span tag openings/closings.
    expect(out.replace(/<\/?span[^>]*>/g, '')).not.toContain('<');
  });

  it('highlights recognizable TypeScript tokens', () => {
    const out = highlightTypeScript("import { defineScript } from 'obsidian-demo-recorder';");
    expect(out).toContain('hljs-keyword');
    expect(out).toContain('hljs-string');
  });
});
