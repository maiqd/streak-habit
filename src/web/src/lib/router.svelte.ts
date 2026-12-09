export type Path = '/login' | '/'

const read = (): Path => (location.hash === '#/login' ? '/login' : '/')

let path = $state<Path>(read())
window.addEventListener('hashchange', () => { path = read() })

export const router = {
  get path() { return path },
  go(p: Path) {
    location.hash = '#' + p
    path = p
  },
}
