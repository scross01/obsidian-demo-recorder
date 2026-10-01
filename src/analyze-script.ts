import ts from 'typescript';

/**
 * Lossy-import analyzer (plan 034, Design decision 3): decide whether a
 * script's default-exported `defineScript({...})` argument is pure data —
 * object/array/string/number/boolean/null literals and property assignments
 * only. Anything else (identifier references, call expressions, template
 * literals, spreads, functions, computed properties) makes the script
 * "lossy": the visual editor cannot round-trip it faithfully, so it loads
 * read-only with a banner naming the first offending line.
 */
export interface LossyResult {
  lossy: boolean;
  reason?: string;
  line?: number;
}

/** Describe the first offending node kind for the banner. */
function describeNode(node: ts.Node): string {
  if (ts.isIdentifier(node)) return `identifier reference "${node.text}"`;
  if (ts.isCallExpression(node)) return 'function call';
  if (ts.isArrowFunction(node) || ts.isFunctionExpression(node)) return 'function';
  if (ts.isTemplateExpression(node) || node.kind === ts.SyntaxKind.NoSubstitutionTemplateLiteral)
    return 'template literal';
  if (ts.isSpreadAssignment(node) || ts.isSpreadElement(node)) return 'spread';
  if (ts.isComputedPropertyName(node)) return 'computed property name';
  if (ts.isShorthandPropertyAssignment(node)) return `shorthand property "${node.name.text}"`;
  if (ts.isBinaryExpression(node)) return 'expression';
  if (ts.isConditionalExpression(node)) return 'conditional expression';
  if (node.kind === ts.SyntaxKind.ThisKeyword) return '`this`';
  return `unsupported syntax (${ts.SyntaxKind[node.kind]})`;
}

/** Nodes whose entire subtree is always safe. */
function isAllowedLeaf(node: ts.Node): boolean {
  return (
    ts.isStringLiteral(node) ||
    ts.isNumericLiteral(node) ||
    node.kind === ts.SyntaxKind.TrueKeyword ||
    node.kind === ts.SyntaxKind.FalseKeyword ||
    node.kind === ts.SyntaxKind.NullKeyword ||
    node.kind === ts.SyntaxKind.UndefinedKeyword
  );
}

/** Find the default-exported object literal: `export default defineScript({...})` or `export default {...}`. */
function findDefaultExportObject(sf: ts.SourceFile): ts.ObjectLiteralExpression | undefined {
  for (const statement of sf.statements) {
    if (!ts.isExportAssignment(statement) || statement.isExportEquals) continue;
    const expr = statement.expression;
    if (ts.isObjectLiteralExpression(expr)) return expr;
    if (
      ts.isCallExpression(expr) &&
      expr.arguments.length === 1 &&
      ts.isObjectLiteralExpression(expr.arguments[0])
    ) {
      return expr.arguments[0];
    }
    // Default export exists but is not an object literal / defineScript call.
    return undefined;
  }
  return undefined;
}

function lossyAt(sf: ts.SourceFile, node: ts.Node, reason: string): LossyResult {
  const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf));
  return { lossy: true, reason, line: line + 1 };
}

/**
 * Walk an expression subtree, allowing only the pure-data shapes the editor
 * can round-trip. Returns the first offending node, or null.
 */
function firstOffense(node: ts.Node): ts.Node | null {
  if (isAllowedLeaf(node)) return null;

  if (ts.isNumericLiteral(node)) return null;

  // Negative numeric literals: `-1` parses as a prefix unary expression.
  if (
    ts.isPrefixUnaryExpression(node) &&
    node.operator === ts.SyntaxKind.MinusToken &&
    ts.isNumericLiteral(node.operand)
  ) {
    return null;
  }

  if (ts.isObjectLiteralExpression(node)) {
    for (const prop of node.properties) {
      if (ts.isPropertyAssignment(prop)) {
        if (prop.name.kind === ts.SyntaxKind.ComputedPropertyName) {
          return prop.name;
        }
        const offense = firstOffense(prop.initializer);
        if (offense) return offense;
        continue;
      }
      return prop;
    }
    return null;
  }

  if (ts.isArrayLiteralExpression(node)) {
    for (const element of node.elements) {
      const offense = firstOffense(element);
      if (offense) return offense;
    }
    return null;
  }

  return node;
}

/**
 * Analyze a script's TypeScript source for editor editability (plan 034,
 * Design decision 3). Pure-data `defineScript` object literals are
 * editable-safe; anything else reports `lossy` with the first offending
 * span's 1-based line.
 */
export function analyzeScript(source: string): LossyResult {
  const sf = ts.createSourceFile(
    'script.ts',
    source,
    ts.ScriptTarget.Latest,
    /* setParentNodes */ true,
  );

  const target = findDefaultExportObject(sf);
  if (!target) {
    return {
      lossy: true,
      reason: 'no default-exported defineScript({...}) object literal found',
      line: 1,
    };
  }

  // `macros:` is an explicit lossy marker even when the value happens to be
  // data: the macro registry is code-shaped by definition (Design decision 3).
  for (const prop of target.properties) {
    if (
      ts.isPropertyAssignment(prop) &&
      (ts.isIdentifier(prop.name) || ts.isStringLiteral(prop.name)) &&
      prop.name.getText(sf).replace(/^['"]|['"]$/g, '') === 'macros'
    ) {
      return lossyAt(sf, prop, 'script uses macros — macro-generated actions cannot be edited');
    }
  }

  const offense = firstOffense(target);
  if (offense) {
    return lossyAt(sf, offense, `not editable: ${describeNode(offense)}`);
  }
  return { lossy: false };
}
