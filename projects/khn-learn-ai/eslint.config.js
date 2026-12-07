// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*'],
  },
  {
    // Edge Functions run on Deno: server-only packages come from supabase/functions/deno.json,
    // not from the app's node_modules (and must never be bundled into the app).
    files: ['supabase/functions/**/*.ts'],
    rules: {
      'import/no-unresolved': ['error', { ignore: ['^@anthropic-ai/sdk(/.*)?$'] }],
    },
  },
]);
