import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist', 'wof/**', 'playwright-report/**', 'test-results/**'] },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': [
        'warn',
        { allowConstantExport: true },
      ],
    },
  },
  // Brief 15–16 / D1: turn stage modules are owned by resolveTurn only.
  // useGame, fateAutoplay and liveDrive call resolveTurn — not stage modules directly.
  {
    files: ['src/game/useGame.ts', 'src/game/fateAutoplay.ts', 'src/game/liveDrive.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: './factGate',
              message: 'Turn stages live in resolveTurn — import applyFactGate only there (brief 15–16 / D1).',
            },
            {
              name: './factLocks',
              message: 'Turn stages live in resolveTurn — import applyFactLocks only there (brief 15–16 / D1).',
            },
            {
              name: './stateTx',
              importNames: ['commitTurnRecord'],
              message: 'Turn stages live in resolveTurn — import commitTurnRecord only there (brief 15–16 / D1).',
            },
            {
              name: './aiService',
              importNames: ['callGm', 'callGmCheck', 'callGmRepair'],
              message: 'Turn stages live in resolveTurn — import callGm only there (brief 15–16 / D1).',
            },
            {
              name: './parser',
              importNames: ['extractUpdates'],
              message: 'Turn stages live in resolveTurn — import extractUpdates only there (brief 15–16 / D1).',
            },
          ],
        },
      ],
    },
  }
);
