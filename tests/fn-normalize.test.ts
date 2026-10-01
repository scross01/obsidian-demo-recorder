import { describe, it, expect } from 'vitest';
import { normalizeFnString } from '../src/fn-eval.js';

// Plan 036: contract tests for the single fn-string normalization point.
// Playwright evaluates string args as expressions — definitions must be
// wrapped in an invocation; IIFEs and plain expressions pass through intact.
describe('normalizeFnString', () => {
  it('wraps an arrow definition', () => {
    expect(normalizeFnString('() => { return true; }')).toBe('(() => { return true; })()');
  });

  it('wraps an async arrow definition', () => {
    expect(normalizeFnString('async () => { return true; }')).toBe(
      '(async () => { return true; })()',
    );
  });

  it('wraps a named function declaration', () => {
    expect(normalizeFnString('function check() { return true; }')).toBe(
      '(function check() { return true; })()',
    );
  });

  it('wraps an async function declaration', () => {
    expect(normalizeFnString('async function check() { return true; }')).toBe(
      '(async function check() { return true; })()',
    );
  });

  it('wraps a single-identifier arrow definition', () => {
    expect(normalizeFnString('el => el.visible')).toBe('(el => el.visible)()');
  });

  it('leaves an already-invoked IIFE unchanged', () => {
    const iife = '(async () => { return true; })()';
    expect(normalizeFnString(iife)).toBe(iife);
  });

  it('leaves an IIFE with a trailing semicolon unchanged (after the strip)', () => {
    expect(normalizeFnString('(() => { return true; })();')).toBe('(() => { return true; })()');
  });

  it('leaves plain expressions unchanged', () => {
    expect(normalizeFnString('document.title')).toBe('document.title');
    expect(normalizeFnString('!!window.app')).toBe('!!window.app');
  });

  it('trims surrounding whitespace before deciding', () => {
    expect(normalizeFnString('  () => { return true; }  ')).toBe('(() => { return true; })()');
    expect(normalizeFnString('  document.title  ')).toBe('document.title');
  });

  it('strips one trailing semicolon from a plain expression', () => {
    expect(normalizeFnString('document.title;')).toBe('document.title');
  });

  it('strips one trailing semicolon from a definition before wrapping', () => {
    expect(normalizeFnString('() => { return true; };')).toBe('(() => { return true; })()');
  });

  it('does not wrap a call expression that merely ends with a call', () => {
    // A plain expression ending in `()` (not `)()`-shaped IIFE) stays an expression…
    expect(normalizeFnString('window.app.commands.executeCommandById("app:reload")')).toBe(
      'window.app.commands.executeCommandById("app:reload")',
    );
  });
});
