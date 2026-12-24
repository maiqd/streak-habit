// Uses the web app's vitest: this folder has no packages of its own. From src/web: npx vitest run --root ../scriptable
export default { test: { globals: true, include: ['test/*.test.mjs'] } }
