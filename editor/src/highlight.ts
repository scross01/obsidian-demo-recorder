/**
 * Plan 092: TypeScript syntax highlighting for the Source tab.
 *
 * highlight.js (core + the typescript language only) — zero build, HTML-safe
 * by construction: hljs escapes the source before wrapping tokens, so the
 * output of `highlightTypeScript` is safe to inject with v-html. Pinned to
 * one language so the bundle stays small (~30 KB gzipped, not Monaco).
 */
import hljs from 'highlight.js/lib/core';
import typescript from 'highlight.js/lib/languages/typescript';

hljs.registerLanguage('typescript', typescript);

export function highlightTypeScript(source: string): string {
  return hljs.highlight(source, { language: 'typescript' }).value;
}
