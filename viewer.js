'use strict'

const frame = document.querySelector('iframe')
const heading = document.querySelector('h1')
const detail = document.querySelector('p')
const progress = document.querySelector('#load')
const retry = document.querySelector('button')
retry.onclick = () => location.reload()

const fragment = /^#([a-zA-Z0-9_-]{43})(?:\.([a-e]))?$/.exec(location.hash)
const decoder = new TextDecoder()

function errorScreen(error) {
  const wrongLink = error.name === 'OperationError'
  heading.textContent = wrongLink ? '공유 링크를 확인해 주세요' : '미리보기를 열지 못했어요'
  detail.textContent = wrongLink ? '전달받은 링크를 끝까지 복사해 열어 주세요.' : '인터넷 연결을 확인하고 다시 시도해 주세요.'
  progress.hidden = true
  frame.hidden = true
  retry.hidden = wrongLink
}

async function openPreview(token, initial = 'd') {
  heading.textContent = '디자인 미리보기'
  detail.textContent = '시안을 불러오고 있어요.'
  progress.hidden = false
  const raw = atob(token.replace(/-/g, '+').replace(/_/g, '/') + '=')
  const key = await crypto.subtle.importKey('raw', Uint8Array.from(raw, c => c.charCodeAt(0)), 'AES-GCM', false, ['decrypt'])

  async function load(name) {
    const response = await fetch(name + (name === 'preview.bin' || name === 'e.bin' ? '?v=2' : ''), { credentials: 'omit', redirect: 'error' })
    if (!response.ok) throw new Error('Unavailable')
    const encrypted = await response.arrayBuffer()
    return crypto.subtle.decrypt({
      name: 'AES-GCM',
      iv: encrypted.slice(0, 12),
      additionalData: new TextEncoder().encode(name)
    }, key, encrypted.slice(12))
  }

  const template = decoder.decode(await load('preview.bin'))
  const resources = ['a', 'b', 'c', 'f']
  const order = resources.includes(initial) ? [initial, ...resources.filter(id => id !== initial)] : resources
  const requested = new Set()
  async function send(id) {
    if (requested.has(id)) return
    requested.add(id)
    try {
      const bytes = await load(id + '.bin')
      frame.contentWindow.postMessage({id, bytes}, location.origin, [bytes])
    } catch (error) {
      requested.delete(id)
      throw error
    }
  }
  const loaded = new Promise(resolve => { frame.onload = resolve })
  window.addEventListener('message', event => {
    if (event.origin !== location.origin || event.source !== frame.contentWindow) return
    const movie = event.data?.movie
    if (movie === 'd' || movie === 'e') {
      send(movie).catch(() => { /* Fall back to the embedded poster. */ })
      return
    }
    const id = event.data?.variant
    if (typeof id !== 'string' || !/^[a-e]$/.test(id)) return
    history.replaceState(null, '', '#' + token + (id === 'd' ? '' : '.' + id))
  })
  frame.srcdoc = template.replace('data-initial="d"', 'data-initial="' + initial + '"')
  await loaded

  function display() {
    if (!frame.hidden) return
    frame.hidden = false
    progress.hidden = true
    frame.focus()
  }
  if (initial === 'd' || initial === 'e') display()
  await Promise.all(order.map(async id => {
    await send(id)
    if (id === initial) display()
  }))
}

if (fragment) openPreview(fragment[1], fragment[2]).catch(errorScreen)
window.addEventListener('hashchange', () => location.reload())
