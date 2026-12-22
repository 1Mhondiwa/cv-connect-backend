const js = require('@eslint/js');
const globals = require('globals');

module.exports = [
  { ignores: ['node_modules/', 'coverage/'] },
  js.configs.recommended,
  {
    languageOptions: { ecmaVersion: 'latest', sourceType: 'commonjs', globals: globals.node },
    rules: {
      // Everything logs through utils/logger, so levels work everywhere
      'no-console': 'error',
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      'prefer-const': 'error',
      eqeqeq: 'error'
    }
  },
  { files: ['src/utils/logger.js', 'scripts/**'], rules: { 'no-console': 'off' } },
  { files: ['tests/**'], languageOptions: { globals: globals.jest } }
];
