import { hour, minute, occupied, openFor, status, distance, price } from './parking.js'
import { profiles, request } from './client.js'
import { esc, icon, money, filters, schedule, button, empty, plan, bayName,
  range, receipt, dashboard, listingForm } from './ui.js'
import { mapResults, pickEntrance, revenue } from './visuals.js'

const $ = selector => document.querySelector(selector)
const modal = $('dialog')
const main = $('main')
const query = { area: '', vehicle: 'Car', hours: 2, when: '' }
let state, offset = 0, page = 'find', selection, toastTimer, busy = false
let center = { lat: 21.1912, lng: 81.3508 }, located = false
let generation = 0
const now = () => Date.now() + offset
const owner = () => state.user?.role === 'host'
const byId = id => state.lots.find(l => l.id === id)
const ticket = id => state.tickets.find(b => b.id === id)
const stay = () => {
  const start = query.when ? Date.parse(query.when + ':00+05:30') : minute(now())
  return { start, end: start + hour * query.hours }
}

function notify(message) {
  clearTimeout(toastTimer)
  if (modal.open) {
    $('#error').textContent = message
    return
  }
  $('#toast').hidden = false
  $('#toast').textContent = message
  toastTimer = setTimeout(() => { $('#toast').hidden = true }, 4000)
}

function show(title, content) {
  modal.innerHTML = `<div class="split"><h2 id="title">${esc(title)}</h2>
    <button class="close" aria-label="Close" data-action="close">${icon('cross')}</button></div>
    ${content}<div id="error" role="alert"></div>`
  if (!modal.open) modal.showModal()
  modal.scrollTop = 0
}

function navigation() {
  const { user, demo } = state
  const link = (target, text) => button(target, text, '', page === target ? 'nav active' : 'nav')
  $('header').innerHTML = `<div class="bar">
    <button class="brand" data-action="find"><img src="/mark.svg" alt="">ParkZen</button>
    <nav>${link('find', 'Find parking')}
      ${owner() ? link('host', 'My spaces') : link('trips', 'My bookings')}
      ${!owner() && (demo || !user) ? link('host', 'List a space') : ''}</nav>
    ${user ? button('profile', `<b>${esc(user.name[0].toUpperCase())}</b>
      <span>${demo ? 'Demo · ' : ''}${esc(user.name.split(' ')[0])}</span>${icon('down')}`, '', 'profile')
      : button('login', 'Sign in')}</div>`
}

function discover() {
  main.innerHTML = `<section class="hero">
    <div class="copy"><div class="eyebrow"><i></i> ${state.demo ? 'Bhilai · Demo city' : 'Neighbourhood parking'}</div>
    <h1>Find a spot.<br><em>Skip the circle.</em></h1>
    <p>Reserve a parking bay from a local owner<br class="wide"> before you leave home.</p></div>
    <img src="/city.svg" alt="Illustrated parking lot with an available bay">
  </section>${filters(query, now())}
  <section id="results"></section>`
  results()
}

function results() {
  const { start, end } = stay()
  const found = state.lots.filter(l => l.active && l.vehicle === query.vehicle &&
    (l.name + ' ' + l.address).toLowerCase().includes(query.area.toLowerCase()))
    .map(l => ({ ...l, km: distance(center, l), free: l.capacity - occupied(state.blocks, l.id, start, end).size }))
    .sort((a, b) => a.km - b.km)
  $('#results').innerHTML = `<div class="split resultsTitle">
    <h2>${query.area ? 'Search results' : 'Nearby parking'} <sup>${found.length}</sup></h2>
    ${button('locate', icon('target') + (located ? ' Location updated' : ' Use my location'), '', 'text')}</div>
    <div class="results"><div><small>Distances from ${located ? 'your position' : 'Civic Centre, Bhilai'} · straight line</small>
    ${found.map((l, index) => {
      const open = openFor(l, start, end)
      return `<button class="place" data-action="lot" data-key="${l.id}">
        <span class="tile t${index % 3}"><b>P</b></span>
        <span class="grow"><strong>${esc(l.name)}</strong><small>${esc(l.address)}</small>
        <span class="detail"><span class="${open && l.free ? 'free' : ''}">${!open ? schedule(l) : l.free ? l.free + ' free' : 'Full'}</span> · ${l.km.toFixed(1)} km</span></span>
        <span class="rate">${money(l.rate)}<small>/hour</small></span>${icon('arrow')}</button>`
    }).join('') || empty('No spaces match this search. Try another vehicle or locality.')}
    </div><div class="map" id="map"></div></div>`
  mapResults(found, center, id => run('lot', id))
}

function render() {
  navigation()
  document.title = 'ParkZen | ' + ({ find: 'Find parking', trips: 'Bookings', host: 'My spaces' })[page]
  if (page === 'host' && owner()) {
    const lots = state.lots.filter(l => l.owner === state.user.id)
    main.innerHTML = dashboard(lots, state.tickets, now())
    revenue(state.tickets, now())
  } else if (page === 'trips' && !owner()) {
    main.innerHTML = `<section class="intro"><div class="eyebrow">Driver dashboard</div><h1>My bookings</h1></section>` +
      (state.tickets.map(b => receipt(b, byId(b.lot), now(), false)).join('') ||
      empty('No bookings yet. Choose a parking space to get started.')) + button('find', 'Find parking', '', 'soft')
  } else discover()
}

function profile() {
  show(state.demo ? 'Switch demo profile' : state.user.name, state.demo ?
    `<p>Try both sides of a booking. This demo shares data across tabs in this browser only.</p>
    <div class="stack">${profiles.map(p => button('switch',
      esc(p.name) + ' · ' + (p.role === 'host' ? 'Space owner' : 'Driver'), p.id,
      p.id === state.user.id ? '' : 'soft')).join('')}
    ${button('reset', 'Reset demo data', '', 'text')}</div>` :
    `<p>Signed in as a ${owner() ? 'space owner' : 'driver'}.</p>${button('logout', 'Sign out')}`)
}

function auth(signup = false, host = false) {
  show(signup ? 'Create an account' : 'Sign in', `<form id="${signup ? 'signup' : 'login'}" class="stack">
    ${signup ? `<label>Name<input name="name" autocomplete="name" required maxlength="40"></label>
    <label>Account type<select name="role"><option value="driver">Driver</option>
    <option value="host" ${host ? 'selected' : ''}>Space owner</option></select></label>` : ''}
    <label>Email<input name="email" type="email" autocomplete="email" required maxlength="150"></label>
    <label>Password<input name="password" type="password" autocomplete="${signup ? 'new' : 'current'}-password" minlength="8" required placeholder="At least 8 characters"></label>
    <button>${signup ? 'Create account' : 'Sign in'}</button>
    ${button(signup ? 'login' : 'signup', signup ? 'Already registered? Sign in' : 'Create an account', '', 'text')}
  </form>`)
}

function selectLot(id) {
  const search = $('#search')
  if (search.elements.when.value && !search.reportValidity()) return
  query.when = search.elements.when.value ? search.elements.arrival.value : ''
  const lot = byId(id)
  if (!lot?.active) return notify('This space is unavailable.')
  if (owner()) return notify('Use a driver account to reserve a bay.')
  const window = stay()
  if (window.start < minute(now())) return notify('Choose a new arrival time.')
  if (!openFor(lot, window.start, window.end)) return notify('Outside operating hours. ' + schedule(lot))
  selection = { lot: id, vehicle: lot.vehicle, ...window }
  show(lot.name, plan(lot, state.blocks, selection))
}

function review() {
  if (!state.user) return auth()
  const lot = byId(selection.lot)
  show('Confirm reservation', `<div class="stack"><h3>${esc(lot.name)} · ${bayName(selection.bay)}</h3>
    <div>${range(selection)}<small>${lot.vehicle} · ${money(lot.rate)}/hr</small></div>
    <div class="split summary"><strong>Total</strong><h2>${money(price(lot, selection.start, selection.end))}</h2></div>
    <small>Simulated checkout. No money will be taken.</small>
    ${button('book', 'Simulate payment & reserve')}
    ${button('lot', 'Change bay', lot.id, 'text')}</div>`)
}

function pass(id) {
  const b = ticket(id)
  const lot = byId(b.lot)
  const current = status(b, now())
  const live = ['Reserved', 'Parked'].includes(current)
  show('Parking pass', `<div class="pass"><span class="tag">${current}</span>
    <h2>${esc(lot.name)}</h2>${esc(lot.address)}
    <div class="split summary"><strong>${bayName(b.bay)} · ${lot.vehicle}</strong>${money(b.amount)} · simulated</div>
    ${range(b)}<div id="timer"></div>
    ${live ? `<div id="qr"></div><strong class="code">${b.code}</strong>
      <small>Show this code to the space owner at arrival.</small>` : ''}
    ${current === 'Reserved' ? button('cancel', 'Cancel reservation', id, 'text') : ''}</div>`)
  if (live && window.qrcode) {
    const qr = qrcode(0, 'M')
    qr.addData(b.code)
    qr.make()
    $('#qr').innerHTML = qr.createSvgTag(6, 4)
  }
  function tick() {
    if (!modal.open || !$('#timer') || ticketTimer !== $('#timer')) return
    const left = Math.ceil(((b.start > now() ? b.start : b.end) - now()) / 1000)
    if (left <= 0) return pass(id)
    ticketTimer.textContent = (b.start > now() ? 'Starts in ' : 'Ends in ') +
      [Math.floor(left / 3600), Math.floor(left / 60) % 60, left % 60].map(n => String(n).padStart(2, '0')).join(':')
    setTimeout(tick, 1000)
  }
  const ticketTimer = $('#timer')
  if (live) tick()
}

async function refresh(command) {
  const version = ++generation
  const next = await request(command)
  if (version !== generation) return false
  state = next
  offset = state.now - Date.now()
  return true
}

async function save(command) {
  await refresh(command)
  modal.close()
  const action = command.action
  if (['signup','login','switch','logout','reset'].includes(action)) {
    page = owner() ? 'host' : 'find'
    if (action !== 'login' && action !== 'signup') selection = null
    scrollTo(0, 0)
  }
  if (action === 'book') page = 'trips'
  render()
  if (action === 'book') {
    selection = null
    scrollTo(0, 0)
    pass(state.tickets[0].id)
  } else if (selection && ['signup', 'login'].includes(action) && !owner()) {
    if (byId(selection.lot)?.active) review()
  } else if (action === 'list') notify('Space published. Drivers can now reserve it.')
  else if (action === 'enter') notify('Ticket verified. Vehicle checked in.')
  else if (action === 'exit') notify('Checked out. Bay released.')
}

async function handle(action, key, data) {
  if (action === 'close') { selection = null; return modal.close() }
  if (action === 'profile') return profile()
  if (action === 'login' || action === 'signup') return data ? save({ action, ...data }) : auth(action === 'signup')
  if (action === 'switch') return save({ action, id: key })
  if (action === 'logout') return save({ action })
  if (action === 'reset') {
    if (confirm('Replace all local listings and reservations with the sample data?')) return save({ action })
    return
  }
  if (['find','host','trips'].includes(action)) {
    if (action === 'host' && !owner()) return state.demo ? save({ action: 'switch', id: 'h1' }) : auth(true, true)
    if (action === 'trips' && !state.user) return auth()
    page = action
    render()
    return scrollTo(0, 0)
  }
  if (action === 'locate') {
    if (!navigator.geolocation) return notify('Location is unavailable.')
    return navigator.geolocation.getCurrentPosition(({ coords }) => {
      center = { lat: coords.latitude, lng: coords.longitude }
      located = true
      if ($('#results')) results()
    }, () => notify('Location unavailable. Using the previous reference point.'), { timeout: 10000 })
  }
  if (action === 'search') {
    Object.assign(query, { area: data.area.trim(), vehicle: data.vehicle, hours: +data.hours,
      when: data.when ? data.arrival : '' })
    if (stay().start < minute(now())) return notify('Choose a future time.')
    await refresh()
    results()
    $('#search').scrollIntoView({ block: 'start' })
    return
  }
  if (action === 'lot') return selectLot(key)
  if (action === 'bay') {
    selection.bay = +key
    document.querySelectorAll('.bay').forEach(el => el.setAttribute('aria-pressed', el.dataset.key === key))
    const next = $('[data-action="review"]')
    next.disabled = false
    next.textContent = 'Reserve ' + bayName(+key)
    return
  }
  if (action === 'review') return review()
  if (action === 'book') {
    if (!query.when) Object.assign(selection, stay())
    return save({ action, ...selection })
  }
  if (action === 'ticket') return pass(key)
  if (action === 'cancel') {
    if (confirm('Cancel this booking and release the bay?')) return save({ action, booking: key })
    return
  }
  if (action === 'toggle') return save({ action, lot: key, active: !byId(key).active })
  if (action === 'list') {
    if (!data) {
      show('List a parking space', listingForm(center))
      return pickEntrance(center)
    }
    for (const name of ['capacity', 'rate', 'lat', 'lng']) data[name] = +data[name]
    for (const name of ['open', 'close']) data[name] = parseInt(data[name], 10)
    return save({ action, ...data })
  }
  if (action === 'enter') {
    if (data) return save({ action, ...data })
    const b = ticket(key)
    return show('Verify ' + bayName(b.bay), `<form id="enter" class="stack">${range(b)}
      <input type="hidden" name="booking" value="${key}">
      <label>Driver’s ticket code<input name="code" autocomplete="off" required minlength="10" maxlength="10" placeholder="Enter or paste QR contents"></label>
      <button>Verify and check in</button></form>`)
  }
  if (action === 'exit' && confirm('Check out this vehicle and release the bay?')) return save({ action, booking: key })
}

async function run(action, key, data) {
  if (busy) return
  busy = true
  document.body.setAttribute('aria-busy', 'true')
  try {
    await handle(action, key, data)
  } catch (err) {
    if (action === 'book') {
      modal.close()
      await refresh().then(render).catch(() => {})
    }
    notify(err.message)
  } finally {
    busy = false
    document.body.removeAttribute('aria-busy')
  }
}

document.addEventListener('click', event => {
  const target = event.target.closest('[data-action]')
  if (target) run(target.dataset.action, target.dataset.key)
})
document.addEventListener('submit', event => {
  event.preventDefault()
  run(event.target.id, '', Object.fromEntries(new FormData(event.target)))
})
document.addEventListener('change', event => {
  if (!event.target.closest('#search')) return
  if (event.target.name === 'vehicle' || event.target.name === 'hours') {
    query.vehicle = $('#search').elements.vehicle.value
    query.hours = +$('#search').elements.hours.value
    results()
    return
  }
  if (event.target.name !== 'when') return
  const later = !!event.target.value
  $('#later').hidden = !later
  $('#later input').disabled = !later
  $('#later input').required = later
})

async function sync() {
  if (busy || modal.open || document.hidden || !state) return
  const before = state
  try {
    if (!await refresh() || modal.open || busy) return
    if (before.user?.id !== state.user?.id) {
      page = owner() ? 'host' : 'find'
      render()
    } else if (page !== 'find') {
      const expanded = $('details')?.open
      if (!document.activeElement.closest('article,details')) {
        render()
        if (expanded && $('details')) $('details').open = true
      }
    } else if (JSON.stringify([before.blocks, before.lots]) !== JSON.stringify([state.blocks, state.lots])) results()
  } catch { notify('Could not refresh availability. Check your connection.') }
}

try {
  await refresh()
  page = owner() ? 'host' : 'find'
  render()
  window.addEventListener('storage', sync)
  window.addEventListener('focus', sync)
  setInterval(sync, 30000)
} catch (err) {
  main.innerHTML = empty(esc(err.message)) + '<a href="/">Retry</a>'
}
