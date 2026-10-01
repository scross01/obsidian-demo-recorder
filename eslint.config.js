import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default [
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_' }],
      '@typescript-eslint/no-explicit-any': 'warn',
    },
  },
  {
    ignores: [
      'dist/',
      'node_modules/',
      'docs/',
      '.vitepress/',
      'output/',
      // SFCs need eslint-plugin-vue (not installed); editor's .ts files are
      // linted and vue-tsc covers the .vue type safety.
      'editor/**/*.vue',
    ],
  },
];
