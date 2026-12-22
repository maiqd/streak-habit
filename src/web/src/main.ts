import { mount } from 'svelte'
import './app.css'
// Bundled (not Google Fonts) so the offline PWA renders the same type; latin subsets keep it small.
import '@fontsource/instrument-sans/latin-400.css'
import '@fontsource/instrument-sans/latin-600.css'
import '@fontsource/instrument-serif/latin-400.css'
import App from './App.svelte'
import { auth } from './lib/auth.svelte'
import { router } from './lib/router.svelte'
import { createStore } from './lib/store.svelte'

const store = createStore(localStorage, () => new Date())
void auth.refresh()
// An explicit "#/" is never redirected, so "Use without login" works.
if (!location.hash && store.firstLaunch) router.go('/login')

const app = mount(App, { target: document.getElementById('app')!, props: { store } })

export default app
