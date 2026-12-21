// Lint rules: neostandard, the maintained successor to `standard`.
const neostandard = require('neostandard')

module.exports = [
  ...neostandard({
    ignores: ['app/main/js/*.min.js', 'dist/**', 'flatpak-build/**', 'flatpak-repo/**'],
    globals: ['nook']
  })
]
