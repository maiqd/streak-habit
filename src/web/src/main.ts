import { mount } from 'svelte'
import './app.css'
// Bundled (not Google Fonts) so the offline PWA renders the same type; latin subsets keep it small.
import '@fontsource/instrument-sans/latin-400.css'
import '@fontsource/instrument-sans/latin-600.css'
import '@fontsource/instrument-serif/latin-400.css'
import App from './App.svelte'
import { auth } from './lib/auth.svelte'
import { browserPush } from './lib/pushEnv'
import { createReminders } from './lib/reminders.svelte'
import { router } from './lib/router.svelte'
import { createStore } from './lib/store.svelte'
import { createSync } from './lib/sync.svelte'

const store = createStore(localStorage, () => new Date())
const sync = createSync({ store, auth, storage: localStorage })
const reminders = createReminders({ store, auth, storage: localStorage, env: browserPush })
sync.start()
reminders.start()
void auth.refresh() // its answer starts the first sync and reminder check
// An explicit "#/" is never redirected, so "Use without login" works.
if (!location.hash && store.firstLaunch) router.go('/login')

const app = mount(App, { target: document.getElementById('app')!, props: { store, sync, reminders } })

export default app
