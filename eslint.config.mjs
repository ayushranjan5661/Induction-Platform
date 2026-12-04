import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import prettier from 'eslint-config-prettier';

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/dist-candidate/**',
      '**/node_modules/**',
      '**/storage/**',
      'assets/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['apps/api/**/*.ts', 'packages/shared/**/*.ts', '*.mjs', '.claude/**/*.mjs'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['apps/web/**/*.{ts,tsx}'],
    languageOptions: { globals: globals.browser },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
      // The browser draws these at the top of the window in its own style; use the centred
      // in-app dialogs instead (askConfirm / askText in components/dialogs.tsx).
      'no-restricted-properties': [
        'error',
        ...['confirm', 'prompt', 'alert'].map((property) => ({
          object: 'window',
          property,
          message: 'Use askConfirm / askText from components/dialogs.tsx.',
        })),
      ],
      'no-restricted-globals': [
        'error',
        ...['confirm', 'prompt', 'alert'].map((name) => ({
          name,
          message: 'Use askConfirm / askText from components/dialogs.tsx.',
        })),
      ],
    },
  },
  prettier,
);
