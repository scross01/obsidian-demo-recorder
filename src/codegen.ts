import ts from 'typescript';
import type { Action, VideoScript } from './types.js';
import { ACTION_FIELDS } from './editor-schema.js';

/**
 * Codegen (plan 035, Design decisions 3+6): regenerate clean TypeScript from
 * the editor's canonical JSON model. The AST is built with `ts.factory` and
 * printed with the TypeScript printer, then passed through prettier
 * programmatically (the printer emits no line breaks — prettier is the
 * formatting bar, and untouched re-saves must be byte-identical, which is
 * guaranteed because generation is a pure function of the model).
 *
 * Property order follows `types.ts` declaration order; action order is
 * derived from ACTION_FIELDS (whose key order mirrors types.ts). Unknown keys
 * are preserved verbatim and emitted as plain properties after the known
 * ones (Design decision 6, "keep as-is").
 *
 * The round-trip guarantee (Design decision 4e) lives in the save endpoint:
 * generate → temp-write → loadScript → canonical-JSON compare.
 */

export class CodegenError extends Error {}

// ── Property orders (types.ts declaration order) ───────────────────────────

const ROOT_ORDER: readonly string[] = [
  'id',
  'title',
  'format',
  'width',
  'height',
  'fps',
  'scenes',
  'titleCard',
  'endCard',
  'settings',
  'corePlugins',
  'setup',
  'stills',
];
const SCENE_ORDER: readonly string[] = [
  'id',
  'name',
  'actions',
  'narration',
  'duration',
  'backgroundColor',
];
const CARD_ORDER: readonly string[] = [
  'text',
  'subtitle',
  'duration',
  'background',
  'color',
  'accentColor',
  'fontSize',
  'fontFamily',
];
const SETUP_ORDER: readonly string[] = [
  'vault',
  'plugins',
  'pluginSettings',
  'themes',
  'settings',
  'corePlugins',
  'windowSize',
  'hideLeftSidebar',
  'hideRightSidebar',
  'hideRibbon',
  'hideStatusBar',
];
const SETTINGS_ORDER: readonly string[] = [
  'theme',
  'themeMode',
  'baseFontSize',
  'readableLineLength',
  'showFrontmatter',
];
const STILLS_ORDER: readonly string[] = ['mode', 'scale'];

function actionOrder(type: Action['type']): readonly string[] {
  return ['type', ...ACTION_FIELDS[type].map((f) => f.key)];
}

/**
 * Known keys in `order` first (present ones only), then unknown keys in their
 * original order. Keys with `undefined` values are treated as absent (the
 * JSON semantic the editor model obeys — patches delete on undefined).
 */
function orderedKeys(obj: Record<string, unknown>, order?: readonly string[]): string[] {
  const keys = Object.keys(obj).filter((k) => obj[k] !== undefined);
  if (!order) return keys;
  return [...order.filter((k) => keys.includes(k)), ...keys.filter((k) => !order.includes(k))];
}

// ── Literal builders ───────────────────────────────────────────────────────

const IDENTIFIER_RE = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

/**
 * Property names print as bare identifiers when the key is a valid
 * identifier; anything else (dashes, leading digits, empty) must be a quoted
 * string literal — the printer happily emits `obsidian-demo-plugin:` for a
 * bare identifier, which does not parse.
 */
function propertyName(key: string): ts.PropertyName {
  return IDENTIFIER_RE.test(key)
    ? ts.factory.createIdentifier(key)
    : ts.factory.createStringLiteral(key);
}

function literal(value: unknown, where: string): ts.Expression {
  if (value === null) return ts.factory.createNull();
  switch (typeof value) {
    case 'string':
      return ts.factory.createStringLiteral(value);
    case 'number':
      if (!Number.isFinite(value)) {
        throw new CodegenError(`${where}: non-finite number cannot be emitted`);
      }
      if (value < 0) {
        // The printer refuses a leading '-' on a numeric literal; negatives
        // must be a prefix unary minus (analyze-script accepts that shape).
        return ts.factory.createPrefixUnaryExpression(
          ts.SyntaxKind.MinusToken,
          ts.factory.createNumericLiteral(String(-value)),
        );
      }
      return ts.factory.createNumericLiteral(String(value));
    case 'boolean':
      return value ? ts.factory.createTrue() : ts.factory.createFalse();
    case 'object':
      break;
    default:
      throw new CodegenError(
        `${where}: unsupported value of type ${typeof value} — the editor model must be pure JSON data`,
      );
  }
  if (Array.isArray(value)) {
    return ts.factory.createArrayLiteralExpression(
      value.map((v, i) => literal(v, `${where}[${i}]`)),
      /* multiLine */ false,
    );
  }
  const obj = value as Record<string, unknown>;
  return ts.factory.createObjectLiteralExpression(
    orderedKeys(obj).map((key) =>
      ts.factory.createPropertyAssignment(propertyName(key), literal(obj[key], `${where}.${key}`)),
    ),
    /* multiLine */ false,
  );
}

/** Object with a known property order; values are plain data. */
function dataObject(
  obj: Record<string, unknown>,
  where: string,
  order?: readonly string[],
): ts.ObjectLiteralExpression {
  return ts.factory.createObjectLiteralExpression(
    orderedKeys(obj, order).map((key) =>
      ts.factory.createPropertyAssignment(propertyName(key), literal(obj[key], `${where}.${key}`)),
    ),
    /* multiLine */ false,
  );
}

function actionObject(action: Record<string, unknown>, where: string): ts.ObjectLiteralExpression {
  const type = action.type;
  if (typeof type !== 'string' || !(type in ACTION_FIELDS)) {
    throw new CodegenError(`${where}: unknown action type ${JSON.stringify(type)}`);
  }
  return dataObject(action, where, actionOrder(type as Action['type']));
}

function sceneObject(scene: Record<string, unknown>, where: string): ts.ObjectLiteralExpression {
  const actions = scene.actions;
  if (!Array.isArray(actions)) {
    throw new CodegenError(`${where}: actions must be an array`);
  }
  const known = orderedKeys(scene, SCENE_ORDER);
  return ts.factory.createObjectLiteralExpression(
    known.map((key) => {
      if (key === 'actions') {
        return ts.factory.createPropertyAssignment(
          'actions',
          ts.factory.createArrayLiteralExpression(
            actions.map((a, i) => {
              if (!a || typeof a !== 'object' || Array.isArray(a)) {
                throw new CodegenError(`${where}.actions[${i}]: action must be an object`);
              }
              return actionObject(a as Record<string, unknown>, `${where}.actions[${i}]`);
            }),
            /* multiLine */ false,
          ),
        );
      }
      return ts.factory.createPropertyAssignment(
        propertyName(key),
        literal(scene[key], `${where}.${key}`),
      );
    }),
    /* multiLine */ false,
  );
}

function scriptObject(model: Record<string, unknown>): ts.ObjectLiteralExpression {
  if ('macros' in model) {
    throw new CodegenError(
      'model has macros — macro-generated actions cannot be emitted; the editor stays read-only for macro scripts',
    );
  }
  const scenes = model.scenes;
  if (!Array.isArray(scenes)) {
    throw new CodegenError('model: scenes must be an array');
  }
  return ts.factory.createObjectLiteralExpression(
    orderedKeys(model, ROOT_ORDER).map((key) => {
      const value = model[key];
      if (key === 'scenes') {
        return ts.factory.createPropertyAssignment(
          'scenes',
          ts.factory.createArrayLiteralExpression(
            scenes.map((s, i) => {
              if (!s || typeof s !== 'object' || Array.isArray(s)) {
                throw new CodegenError(`scenes[${i}]: scene must be an object`);
              }
              return sceneObject(s as Record<string, unknown>, `scenes[${i}]`);
            }),
            /* multiLine */ false,
          ),
        );
      }
      if (key === 'titleCard' || key === 'endCard') {
        return ts.factory.createPropertyAssignment(
          key,
          dataObject(value as Record<string, unknown>, key, CARD_ORDER),
        );
      }
      if (key === 'settings') {
        return ts.factory.createPropertyAssignment(
          key,
          dataObject(value as Record<string, unknown>, 'settings', SETTINGS_ORDER),
        );
      }
      if (key === 'setup') {
        return ts.factory.createPropertyAssignment(
          key,
          setupObject(value as Record<string, unknown>),
        );
      }
      if (key === 'stills') {
        return ts.factory.createPropertyAssignment(
          key,
          dataObject(value as Record<string, unknown>, 'stills', STILLS_ORDER),
        );
      }
      return ts.factory.createPropertyAssignment(propertyName(key), literal(value, key));
    }),
    /* multiLine */ false,
  );
}

function setupObject(setup: Record<string, unknown>): ts.ObjectLiteralExpression {
  return ts.factory.createObjectLiteralExpression(
    orderedKeys(setup, SETUP_ORDER).map((key) => {
      const value = setup[key];
      if (key === 'vault' && value && typeof value === 'object' && !Array.isArray(value)) {
        const vault = value as Record<string, unknown>;
        return ts.factory.createPropertyAssignment(
          'vault',
          ts.factory.createObjectLiteralExpression(
            orderedKeys(vault, ['files']).map((vk) => {
              const files = vault[vk];
              if (vk === 'files' && Array.isArray(files)) {
                return ts.factory.createPropertyAssignment(
                  'files',
                  ts.factory.createArrayLiteralExpression(
                    files.map((f, i) => {
                      if (!f || typeof f !== 'object' || Array.isArray(f)) {
                        throw new CodegenError(`setup.vault.files[${i}]: file must be an object`);
                      }
                      return dataObject(f as Record<string, unknown>, `setup.vault.files[${i}]`, [
                        'path',
                        'content',
                      ]);
                    }),
                    /* multiLine */ false,
                  ),
                );
              }
              return ts.factory.createPropertyAssignment(
                propertyName(vk),
                literal(files, `setup.vault.${vk}`),
              );
            }),
            /* multiLine */ false,
          ),
        );
      }
      return ts.factory.createPropertyAssignment(propertyName(key), literal(value, `setup.${key}`));
    }),
    /* multiLine */ false,
  );
}

// ── Printing ───────────────────────────────────────────────────────────────

function printSourceFile(model: Record<string, unknown>): string {
  const factory = ts.factory;
  const statements = [
    factory.createImportDeclaration(
      undefined,
      factory.createImportClause(
        false,
        undefined,
        factory.createNamedImports([
          factory.createImportSpecifier(
            /* isTypeOnly */ false,
            /* propertyName */ undefined,
            factory.createIdentifier('defineScript'),
          ),
        ]),
      ),
      factory.createStringLiteral('obsidian-demo-recorder'),
      undefined,
    ),
    factory.createExportAssignment(
      undefined,
      /* isExportEquals */ false,
      factory.createCallExpression(
        factory.createIdentifier('defineScript'),
        /* typeArguments */ undefined,
        [scriptObject(model)],
      ),
    ),
  ];
  const sourceFile = factory.createSourceFile(
    statements,
    factory.createToken(ts.SyntaxKind.EndOfFileToken),
    ts.NodeFlags.None,
  );
  const printer = ts.createPrinter({ newLine: ts.NewLineKind.LineFeed });
  return printer.printFile(sourceFile);
}

/**
 * Format through prettier (repo formatting bar: semi, singleQuote, trailing
 * commas, width 100 — .prettierrc). Imported dynamically so the module stays
 * loadable where prettier is not installed and the tsup bundle keeps it
 * external (same reason `typescript` is external).
 */
async function prettify(source: string): Promise<string> {
  let prettier: typeof import('prettier');
  try {
    prettier = await import('prettier');
  } catch (err) {
    throw new CodegenError(
      `prettier is required to format generated scripts — install devDependencies (${(err as Error).message})`,
    );
  }
  return prettier.format(source, {
    parser: 'typescript',
    semi: true,
    singleQuote: true,
    trailingComma: 'all',
    printWidth: 100,
    tabWidth: 2,
    endOfLine: 'lf',
  });
}

/**
 * Generate the TypeScript source for a model (plan 035, Design decision 3):
 * `import { defineScript } from 'obsidian-demo-recorder'; export default
 * defineScript({...});` — pure data, prettier-clean, and guaranteed to
 * re-load to a semantically identical model (guarded by the save endpoint's
 * round-trip check and the golden tests).
 */
export async function generateScriptSource(model: VideoScript): Promise<string> {
  if (!model || typeof model !== 'object' || Array.isArray(model)) {
    throw new CodegenError('model must be an object');
  }
  const printed = printSourceFile(model as unknown as Record<string, unknown>);
  return prettify(printed);
}
