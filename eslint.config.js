// @ts-check
const eslint = require('@eslint/js');
const { defineConfig, globalIgnores } = require('eslint/config');
const tseslint = require('typescript-eslint');
const angular = require('angular-eslint');
const prettierConfig = require('eslint-config-prettier/flat');

module.exports = defineConfig([
  globalIgnores(['dist/', 'out-tsc/', 'coverage/', '.angular/']),
  {
    files: ['**/*.ts'],
    extends: [
      eslint.configs.recommended,
      tseslint.configs.recommended,
      tseslint.configs.stylistic,
      angular.configs.tsRecommended,
    ],
    processor: angular.processInlineTemplates,
    rules: {
      '@angular-eslint/directive-selector': [
        'error',
        {
          type: 'attribute',
          prefix: 'app',
          style: 'camelCase',
        },
      ],
      '@angular-eslint/component-selector': [
        'error',
        {
          type: 'element',
          prefix: 'app',
          style: 'kebab-case',
        },
      ],
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['../*'],
              message:
                'Use path aliases (@core, @shared, @features, @env) instead of parent-relative imports.',
            },
          ],
        },
      ],

      // Code standards.
      // Rule 1: required members first, optional (`?`) members last.
      '@typescript-eslint/member-ordering': [
        'error',
        {
          // Class member order (rule 15) is checked in review, so classes are not ordered here.
          default: 'never',
          interfaces: { memberTypes: 'never', optionalityOrder: 'required-first' },
          typeLiterals: { memberTypes: 'never', optionalityOrder: 'required-first' },
        },
      ],
      // Rule 6: `import type` for type-only imports.
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports' }],
      // Rule 7: no non-null assertions (`!`).
      '@typescript-eslint/no-non-null-assertion': 'error',
      // Rule 8: StrictPascalCase types without `I` prefix, camelCase members, UPPER_CASE or camelCase globals.
      '@typescript-eslint/naming-convention': [
        'error',
        { selector: 'typeLike', format: ['StrictPascalCase'] },
        {
          selector: 'interface',
          format: ['StrictPascalCase'],
          custom: { regex: '^I[A-Z]', match: false },
        },
        {
          selector: 'variable',
          modifiers: ['const', 'global'],
          format: ['camelCase', 'UPPER_CASE'],
        },
        { selector: 'variableLike', format: ['camelCase'] },
        { selector: 'memberLike', format: ['camelCase'] },
        { selector: 'enumMember', format: ['StrictPascalCase'] },
        { selector: 'objectLiteralProperty', format: null },
        { selector: 'import', format: ['camelCase', 'PascalCase'] },
      ],
      // Rule 9: never write `public` (default); use `protected` (template) or `private` (internal).
      '@typescript-eslint/explicit-member-accessibility': ['error', { accessibility: 'no-public' }],
      // Rule 11: every method and function declares its return type, including `void`.
      '@typescript-eslint/explicit-function-return-type': [
        'error',
        { allowExpressions: true, allowTypedFunctionExpressions: true },
      ],
      // Rules 13 and 16: signal-based APIs and lifecycle interfaces.
      '@angular-eslint/prefer-signals': 'error',
      '@angular-eslint/prefer-output-readonly': 'error',
      '@angular-eslint/use-lifecycle-interface': 'error',
    },
  },
  {
    files: ['**/*.html'],
    extends: [angular.configs.templateRecommended, angular.configs.templateAccessibility],
    rules: {
      // Rules 19-21.
      '@angular-eslint/template/prefer-self-closing-tags': 'error',
      '@angular-eslint/template/button-has-type': 'error',
      '@angular-eslint/template/no-inline-styles': 'error',
      'no-restricted-syntax': [
        'error',
        // Rule 30: clean templates; logic lives in the component as signals, computed() or properties.
        // A ternary or `!` on a single value is fine (`isOpen() ? translations().close : translations().open`); comparisons,
        // `&&` / `||`, arithmetic, concatenation and nested ternaries are not.
        ...[
          'Binary',
          'Conditional Conditional',
          'BindingPipe',
          'LetDeclaration',
          'TemplateLiteral',
        ].map((selector) => ({
          selector,
          message:
            'Keep logic out of templates: only a single-value ternary or `!` is allowed. Move comparisons, `&&`/`||`, arithmetic, nested ternaries, pipes and @let to the component as a computed(), property or method.',
        })),
      ],
    },
  },
  // Must stay last: turns off rules that conflict with Prettier.
  prettierConfig,
]);
