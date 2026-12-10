import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';

const dexieRestriction = {
  paths: [
    {
      name: 'dexie',
      message:
        'Only src/infrastructure/storage-local may import Dexie. Use repositories/services via src/lib/services.ts.',
    },
    {
      name: 'dexie-react-hooks',
      message: 'Use useLiveQuery from src/hooks (backed by the LiveQueryPort) instead.',
    },
  ],
};

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/consistent-type-imports': [
        'error',
        { prefer: 'type-imports', fixStyle: 'inline-type-imports' },
      ],
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none' },
      ],
      'no-restricted-imports': ['error', dexieRestriction],
      eqeqeq: ['error', 'smart'],
      'no-console': ['warn', { allow: ['warn', 'error', 'info'] }],
    },
  },
  {
    // UI layers must not reach into infrastructure adapters directly (ports & adapters).
    files: ['src/app/**', 'src/features/**', 'src/components/**', 'src/hooks/**'],
    ignores: ['src/app/sw.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          ...dexieRestriction,
          patterns: [
            {
              group: ['@/infrastructure/*', '@/infrastructure/**'],
              message: 'UI code must use services from src/lib/services.ts, not infrastructure.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/infrastructure/storage-local/**'],
    rules: { 'no-restricted-imports': 'off' },
  },
  {
    files: ['scripts/**', 'tests/**', '*.config.*'],
    rules: { 'no-console': 'off' },
  },
  globalIgnores([
    '.github/modernize/.runtime/**',
    '.next/**',
    '.scratch/**',
    'out/**',
    'build/**',
    'coverage/**',
    'playwright-report/**',
    'test-results/**',
    'next-env.d.ts',
    'public/sw.js',
    'public/swe-worker*',
  ]),
]);

export default eslintConfig;
