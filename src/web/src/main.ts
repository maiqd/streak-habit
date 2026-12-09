import { mount } from 'svelte'
import './app.css'
import App from './App.svelte'
import { router } from './lib/router.svelte'
import { createStore } from './lib/store.svelte'

const store = createStore(localStorage, () => new Date())
// An explicit "#/" is never redirected, so "Use without login" works.
if (!location.hash && store.firstLaunch) router.go('/login')

const app = mount(App, { target: document.getElementById('app')!, props: { store } })

export default app
