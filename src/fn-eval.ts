/**
 * fn-string normalization (plan 036): Playwright evaluates string arguments as
 * *expressions*, so a script string that merely *defines* a function
 * (`() => { … }`) evaluates to a Function object — always truthy, never
 * invoked. This made `wait-for fn` waits pass instantly without polling and
 * `evaluate` bodies silently do nothing.
 *
 * `normalizeFnString` is the single normalization point: function-definition
 * strings are wrapped in an immediate invocation so their body actually runs,
 * while already-invoked IIFEs and plain expressions pass through byte-for-byte.
 */

/** Matches strings that define (rather than call) a function. */
const FN_DEFINITION = /^(async\s+)?(function\b|\([^)]*\)\s*=>|[A-Za-z_$][\w$]*\s*=>)/;

/** Matches strings that already invoke themselves (IIFE) — safe to evaluate as-is. */
const SELF_INVOKED = /\)\(\)$|\}\)\(\);$/;

export function normalizeFnString(fn: string): string {
  let result = fn.trim();
  if (result.endsWith(';')) result = result.slice(0, -1);
  // Already self-invoked (with or without the trailing `;` we just stripped):
  // evaluating it runs the body — leave it byte-for-byte intact.
  if (SELF_INVOKED.test(result)) return result;
  // A string that defines a function evaluates to a Function object (always
  // truthy, body never executed) — wrap it in an immediate invocation.
  if (FN_DEFINITION.test(result)) return `(${result})()`;
  // Plain expression: evaluate as-is.
  return result;
}
