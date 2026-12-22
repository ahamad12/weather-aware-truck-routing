export default {
  'frontend/**/*.{ts,tsx}': ['node scripts/oxlint.mjs --fix --deny-warnings', 'prettier --write'],
  'backend/**/*.py': ['node scripts/ruff.mjs check --fix', 'node scripts/ruff.mjs format'],
  '!(backend/**)*.{js,mjs,json,css,html,md,yml,yaml}': 'prettier --write',
}
