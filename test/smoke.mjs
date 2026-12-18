// End-to-end check of the rules that matter. Uses a temporary database and a fake push service.
import assert from 'node:assert/strict'
import { createPublicKey, verify } from 'node:crypto'
import { execFileSync, spawn } from 'node:child_process'
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const dir = mkdtempSync(join(tmpdir(), 'vehicle-stand-'))
const PIN = /^ADMIN_PIN=(["']?)(.+)\1$/m.exec(readFileSync('.dev.vars', 'utf8'))[2]
const base = 'http://localhost:8791'
// sql() blocks this process for seconds; the server drops idle connections meanwhile, so never reuse one.
const keepAliveFetch = globalThis.fetch
const fetch = (url, o = {}) => keepAliveFetch(url, { ...o, headers: { ...o.headers, connection: 'close' } })
const pushes = []
let pushStatus = 201
const pushService = createServer((req, res) => {
  pushes.push({ url: req.url, ...req.headers })
  res.writeHead(pushStatus).end()
}).listen(8799)

// Higher request limit for the test only; the five-try limit below is the real one.
const config = join(process.cwd(), '.wrangler-test.json')
const makeConfig = () => {
  const c = JSON.parse(readFileSync('wrangler.jsonc', 'utf8').replace(/^\s*\/\/.*$/gm, ''))
  c.ratelimits[0].simple.limit = 1000
  writeFileSync(config, JSON.stringify(c))
}
const wrangler = (...a) => execFileSync('npx', ['wrangler', ...a, '--config', config, '--persist-to', dir], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
const sql = (q) => JSON.parse(wrangler('d1', 'execute', 'DB', '--local', '--json', '--command', q))[0].results

let server
async function start() {
  server = spawn('npx', ['wrangler', 'dev', '--test-scheduled', '--config', config, '--port', '8791', '--persist-to', dir], { detached: true, stdio: ['ignore', 'pipe', 'pipe'] })
  let log = ''
  server.stdout.on('data', (d) => (log += d)); server.stderr.on('data', (d) => (log += d))
  for (let i = 0; i < 120; i++) {
    try { await fetch(base); return } catch { await new Promise((r) => setTimeout(r, 500)) }
  }
  throw new Error('server did not start\n' + log)
}
const stop = async () => {
  if (!server || server.exitCode !== null) return
  const gone = new Promise((r) => server.once('exit', r))
  process.kill(-server.pid, 'SIGTERM')
  await gone
}

const client = () => {
  const jar = { lang: 'en' }
  const request = async (path, form, origin = base, json = false) => {
    const res = await fetch(base + path, {
      method: form ? 'POST' : 'GET', redirect: 'manual', body: form && (json ? JSON.stringify(form) : new URLSearchParams(form)),
      headers: { cookie: Object.entries(jar).map((e) => e.join('=')).join('; '), ...(form && { origin }), ...(json && { 'content-type': 'application/json' }) },
    })
    for (const c of res.headers.getSetCookie()) { const [k, v] = c.split(';')[0].split('='); jar[k] = v }
    return { status: res.status, text: await res.text(), to: res.headers.get('location') }
  }
  request.json = (path, body) => request(path, body, base, true)
  return request
}
const driver = (n) => ({ name: `Driver${n}`, nic: `19900000000${n}`, phone: `+94 77 000 000${n}`, vehicle_type: 'car', vehicle_number: `cab 000${n}`, model: 'Alto', colour: 'red', consent: 'yes' })
const idOf = (n) => sql(`SELECT id FROM drivers WHERE phone = '077000000${n}'`)[0].id
const age = (n, minutes) => sql(`UPDATE drivers SET last_confirmed_at = last_confirmed_at - ${minutes * 60000}, waiting_since = waiting_since - ${minutes * 60000} WHERE phone = '077000000${n}'`)

try {
  makeConfig()
  wrangler('d1', 'migrations', 'apply', 'DB', '--local')
  await start()
  const guest = client(), admin = client(), a = client(), b = client()
  assert.equal((await admin('/admin/login', { pin: PIN })).status, 303)
  const list = async () => (await guest('/')).text

  // Registration waits for approval and gives no login
  const sendLink = async (n) => {
    const html = (await admin(`/admin/drivers/${idOf(n)}/login-link`, {})).text
    const message = decodeURIComponent(/wa\.me\/(9477000000\d)\?text=([^"]+)"/.exec(html)[2])
    assert.ok(html.includes(`wa.me/9477000000${n}?`))
    return { path: /\/login\/[0-9a-f]{64}/.exec(message)[0], code: /\b\d{6}\b/.exec(message.replace(/\/login\/\S+/, ''))[0], message }
  }
  assert.equal((await a('/register', { ...driver(1), nic: 'x' })).status, 400)
  assert.match((await a('/register', driver(1))).text, /Waiting for approval[\s\S]*077 000 0001/)
  assert.match((await a('/driver')).text, /action="\/login"[\s\S]*href="\/register"/, 'registering does not log in; login links to registration')
  assert.equal((await b('/register', { ...driver(2), vehicle_number: 'WP CAB-0001' })).status, 409, 'same vehicle refused')
  assert.match((await admin(`/admin/drivers/${idOf(1)}/login-link`, {})).to, /stale/, 'no link before approval')
  await b('/register', { ...driver(2), vehicle_type: 'lorry' })
  for (const n of [1, 2]) assert.match((await admin(`/admin/drivers/${idOf(n)}/approve`, { amount: 2500, months: 2 })).to, /approved/)

  // WhatsApp link: previews do not use it up, it works once, and a newer one replaces it
  const old = await sendLink(1), link = await sendLink(1)
  assert.ok(link.message.startsWith('Hello Driver1'), 'message is in the language used when registering')
  assert.equal((await client()(old.path, {})).status, 401, 'older link is dead')
  await client()(link.path); await client()(link.path)
  assert.equal((await a(link.path, {})).status, 303)
  assert.equal((await client()(link.path, {})).status, 401, 'link works once')
  assert.equal((await a(link.path, {})).to, '/driver', 'tapping it again when logged in opens the app')
  // The code: five tries, once
  const l2 = await sendLink(2), wrong = l2.code === '000000' ? '000001' : '000000'
  for (let i = 0; i < 5; i++) assert.equal((await b('/login', { phone: '0770000002', code: wrong })).status, 401)
  assert.equal((await b('/login', { phone: '0770000002', code: l2.code })).status, 401, 'five wrong tries kill the code')
  const l3 = await sendLink(2)
  assert.equal((await b('/login', { phone: '0770000002', code: l3.code })).status, 303)
  assert.equal((await client()(l3.path, {})).status, 401, 'using the code uses up the link')
  await a('/driver/on', {}); await b('/driver/on', {})
  let page = await list()
  assert.ok(page.indexOf('Driver1') > 0 && page.indexOf('Driver1') < page.indexOf('Driver2'), 'longest waiting first')
  assert.ok(!page.includes('19900000000'), 'NIC never public')
  assert.ok(page.includes('href="/driver"') && !page.includes('href="/register"'), 'customer page links to driver login')
  assert.ok(!(await guest('/?type=van')).text.includes('Driver1'), 'type filter')
  assert.ok((await guest('/?type=lorry')).text.includes('Driver2'), 'lorry filter')

  // Colours are shown as typed; new models become suggestions once approved
  const twoPage = '/admin/drivers/' + sql("SELECT id FROM drivers WHERE phone = '0770000002'")[0].id
  await admin(twoPage + '/edit', { ...driver(2), vehicle_type: 'lorry', colour: 'Maroon', model: 'My  Special</script>' })
  const form = (await guest('/register')).text
  assert.ok(form.includes('My Special\\u003c/script>') && !form.includes('My Special</script>'), 'suggestions are escaped')
  await admin(twoPage + '/edit', { ...driver(2), vehicle_type: 'lorry', colour: 'Maroon' })
  assert.ok((await list()).includes('Maroon'))

  // Timers
  age(1, 31)
  assert.match((await a('/driver')).text, /Still available\?/)
  age(1, 8)
  assert.ok((await list()).includes('Driver1'), 'listed at 39 minutes')
  await a('/driver/on', {}); page = await list()
  assert.ok(page.indexOf('Driver1') < page.indexOf('Driver2'), 'renewing keeps place')
  age(1, 41)
  assert.ok(!(await list()).includes('Driver1'), 'gone after 40 minutes')
  await a('/driver/on', {}); page = await list()
  assert.ok(page.indexOf('Driver1') > page.indexOf('Driver2'), 'late renewal joins the back')
  await b('/driver/off', {})
  assert.ok(!(await list()).includes('Driver2'), 'off removes at once')
  age(1, 20); const settings = { registration: 2500, months: 2, monthly: 500, paygrace: 3, office: '0112345678', poster: '0769626396' }
  await admin('/admin/settings', settings)
  // Each vehicle type has its own timers; Driver1 has a car
  const timers = (changes) => ({ ...Object.fromEntries(['three_wheeler', 'motorbike', 'car', 'van', 'lorry'].flatMap((v) => [[`ask_${v}`, 30], [`grace_${v}`, 10]])), ...changes })
  const setTimers = (changes) => admin('/admin/settings/timers', timers(changes))
  await setTimers({ ask_lorry: 10, grace_lorry: 5 })
  assert.ok((await list()).includes('Driver1'), 'a lorry timer does not touch cars')
  await setTimers({ ask_car: 10, grace_car: 5 })
  assert.ok(!(await list()).includes('Driver1'), 'new timers apply at once')
  await setTimers({ ask_car: 180 })
  assert.ok((await list()).includes('Driver1') && (await a('/driver')).text.includes('class="sign on"'), 'a longer timer keeps the driver listed')
  assert.match((await setTimers({ ask_car: 1 })).to, /bad/)
  assert.equal(sql("SELECT value FROM settings WHERE key = 'ask_minutes_car'")[0].value, '180', 'bad timers refused')
  await setTimers({})

  // Money: double taps, cancelling, expiry, blocking
  const paidUntil = () => sql("SELECT paid_until FROM drivers WHERE phone = '0770000001'")[0].paid_until
  const one = '/admin/drivers/' + sql("SELECT id FROM drivers WHERE phone = '0770000001'")[0].id
  const first = paidUntil()
  assert.match((await admin(one + '/approve', { amount: 2500, months: 2 })).to, /stale/, 'approving twice does nothing')
  assert.match((await admin(one + '/pay', { amount: 500, months: 1, before: first })).to, /paid/)
  const second = paidUntil()
  assert.ok(second > first)
  assert.match((await admin(one + '/pay', { amount: 500, months: 1, before: first })).to, /stale/, 'double tap records one payment')
  assert.equal(paidUntil(), second)
  const ids = sql('SELECT id FROM payments WHERE driver_id = (SELECT id FROM drivers WHERE phone = \'0770000001\') ORDER BY id').map((p) => p.id)
  assert.match((await admin(`${one}/payments/${ids[0]}/cancel`, { note: 'x' })).to, /stale/, 'only the latest payment can be cancelled')
  assert.match((await admin(`${one}/payments/${ids[1]}/cancel`, { note: 'mistake' })).to, /cancelled/)
  assert.equal(paidUntil(), first)
  await a('/driver/on', {})
  assert.ok((await list()).includes('Driver1'))
  // A special price: 3 months for 1000, then cancelled again
  sql("UPDATE drivers SET paid_until = '2099-01-31' WHERE phone = '0770000001'")
  assert.match((await admin(one + '/pay', { amount: 1000, months: 25, before: '2099-01-31' })).to, /bad/)
  assert.match((await admin(one + '/pay', { amount: 1000, months: 3, before: '2099-01-31' })).to, /paid/)
  assert.equal(paidUntil(), '2099-04-30')
  const special = await admin(one)
  assert.match(special.text, /Rs\. 1,000<\/strong> monthly, 3 months/)
  await admin(`${one}/payments/${sql('SELECT MAX(id) AS id FROM payments')[0].id}/cancel`, { note: 'test' })
  assert.equal(paidUntil(), '2099-01-31')

  // Fake payments: a reused bank slip is refused, and a driver cannot reach anything that records money
  const paid = (reference) => admin(one + '/pay', { amount: 500, months: 1, before: paidUntil(), reference })
  assert.match((await paid('TX 99-ab')).to, /paid/)
  const afterSlip = paidUntil()
  assert.match((await paid('tx99AB')).to, /used/, 'same slip twice')
  assert.equal(paidUntil(), afterSlip, 'a refused slip adds no time')
  await admin(`${one}/payments/${sql('SELECT MAX(id) AS id FROM payments')[0].id}/cancel`, { note: 'test' })
  assert.match((await paid('TX99AB')).to, /paid/, 'usable again after cancelling')
  await admin(`${one}/payments/${sql('SELECT MAX(id) AS id FROM payments')[0].id}/cancel`, { note: 'test' })
  assert.equal((await a(one + '/pay', { amount: 1, months: 24, before: paidUntil() })).status, 401, 'a driver cannot record a payment')
  await client()('/register', { ...driver(4), status: 'approved', paid_until: '2099-01-01' })
  assert.deepEqual(sql("SELECT status, paid_until FROM drivers WHERE phone = '0770000004'")[0], { status: 'pending', paid_until: null }, 'extra form fields are ignored')
  await admin(`/admin/drivers/${idOf(4)}/reject`, {})

  // The driver page warns from 3 days before the date, and says so when it is late
  for (const [days, cls] of [[4, null], [3, 'warn'], [0, 'warn'], [-1, 'bad']]) {
    const date = new Date(Date.now() + 5.5 * 3600000 + days * 86400000).toISOString().slice(0, 10)
    sql(`UPDATE drivers SET paid_until = '${date}' WHERE phone = '0770000001'`)
    const alert = /class="notice (\w+)" role="alert"/.exec((await a('/driver')).text)
    assert.equal(alert?.[1] ?? null, cls, `payment warning ${days} days before the date`)
  }

  // Three grace days for late payment
  const day = (n) => new Date(Date.now() + 5.5 * 3600000 + n * 86400000).toISOString().slice(0, 10)
  const setPaid = (d) => sql(`UPDATE drivers SET paid_until = '${d}' WHERE phone = '0770000001'`)
  setPaid(day(-3))
  assert.ok((await list()).includes('Driver1'), 'third late day is still listed')
  assert.ok((await a('/driver')).text.includes(`<strong>${new Date(day(0)).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })}. Rs. 500</strong>`), 'driver sees the last day to pay')
  setPaid(day(-4))
  assert.ok(!(await list()).includes('Driver1'), 'hidden after the grace days')
  await admin('/admin/settings', { ...settings, paygrace: 0 }); setPaid(day(-1))
  assert.ok(!(await list()).includes('Driver1'), 'zero grace days hides at once')
  await admin('/admin/settings', settings)
  sql("UPDATE drivers SET paid_until = '2020-01-31' WHERE phone = '0770000001'")
  assert.ok(!(await list()).includes('Driver1'), 'unpaid is hidden at once')
  assert.match((await a('/driver')).text, /notice bad[\s\S]*Monthly payment is due[\s\S]*main-button" disabled[\s\S]*0112345678/, 'unpaid driver sees a red warning and a disabled button')
  await a('/driver/on', {})
  assert.ok(!(await list()).includes('Driver1'), 'sending the form anyway does not list an unpaid driver')
  await admin(one + '/block', { reason: 'Complaint' })
  await admin(one + '/pay', { amount: 500, months: 1, before: '2020-01-31' })
  assert.ok(paidUntil() > new Date().toISOString().slice(0, 10), 'a long lapse does not charge for the missed months')
  await a('/driver/on', {})
  assert.ok(!(await list()).includes('Driver1'), 'paying does not lift a block')
  assert.match((await a('/driver')).text, /Complaint/)
  await admin(one + '/unblock', {}); await a('/driver/on', {})
  assert.ok((await list()).includes('Driver1'), 'unblocked and paid works again')
  const edit = { ...driver(1), name: 'Renamed1' }
  await admin(one + '/edit', edit)
  assert.ok((await a('/driver')).text.includes('id="bell"'), 'editing a name keeps the driver logged in')
  assert.match((await admin(one + '/edit', { ...edit, vehicle_number: 'CAB-0002' })).to, /taken/)

  // Logging out turns the driver off
  assert.ok((await list()).includes('Renamed1'))
  await a('/logout', {})
  assert.ok(!(await list()).includes('Renamed1'), 'logging out turns the driver off')
  assert.equal((await a((await sendLink(1)).path, {})).status, 303)
  await a('/driver/on', {})

  // The QR poster carries the phone number from Settings
  assert.ok((await a('/driver')).text.includes('href="/driver/qr?l=en&amp;p=0769626396"'))
  const kept = async (path) => (await fetch(base + path, { headers: { cookie: 'lang=en' } })).headers.get('cache-control')
  assert.match(await kept('/driver/qr?l=en&p=0769626396'), /max-age/)
  assert.ok((await a('/driver/qr')).text.includes('data-phone="076 962 6396"'))
  for (const page of [await a('/driver/qr'), await admin('/admin/poster')]) assert.match(page.text, /id="send-poster"/)
  assert.match((await admin('/admin/settings', { ...settings, poster: '12345' })).to, /bad/)
  await admin('/admin/settings', { ...settings, poster: '+94 77 123 4567' })
  assert.ok((await a('/driver/qr')).text.includes('data-phone="077 123 4567"'))
  for (const path of ['/', '/driver', '/driver/qr', '/driver/qr?l=si', '/driver/qr?l=en&p=0769626396']) assert.equal(await kept(path), 'no-store', path + ' is never kept')
  await admin('/admin/settings', settings)
  const png = Buffer.from(await (await fetch(`${base}/files/poster-6.png`)).arrayBuffer())
  assert.equal(png.subarray(0, 4).toString('latin1'), '\x89PNG')

  // Calls
  const did = one.split('/').at(-1)
  await fetch(base + '/called/' + did, { method: 'POST', headers: { origin: base } })
  assert.match((await a('/driver')).text, /Calls this month<\/dt><dd>1</)
  assert.match((await admin(one)).text, /Call taps today<\/dt><dd>1<\/dd><dt>Call taps this month<\/dt><dd>1</)
  assert.match((await admin('/admin')).text, /<b>1<\/b> today, <b>1<\/b> this month/)

  // Practice page: every state, and no button that reaches a real driver
  assert.equal((await a('/admin/demo')).status, 401, 'practice page needs the admin PIN')
  for (const [q, sign] of [['', 'off'], ['?s=on', 'on'], ['?s=grace', 'grace'], ['?s=unpaid', 'off']]) {
    const { text } = await admin('/admin/demo' + q)
    assert.match(text, new RegExp(`class="sign ${sign}"`))
    assert.match(text, /DEMO-1234/)
    assert.doesNotMatch(text, /method="post"|action="\/(driver|logout)/)
  }
  assert.equal((await admin('/lang/en?to=/admin/demo')).to, '/admin/demo')

  // Notifications
  const post = async (endpoint) => (await a.json('/driver/push', { endpoint })).status
  assert.equal(await post('http://localhost:8799/push'), 400, 'only real push services accepted')
  assert.equal(await post('https://fcm.googleapis.com.evil.example/x'), 400)
  assert.equal(await post('https://fcm.googleapis.com/fcm/send/x'), 204)
  sql("UPDATE push_subscriptions SET endpoint = 'http://localhost:8799/push/1'")
  const cron = async () => assert.equal((await fetch(base + '/cdn-cgi/local/scheduled?cron=*+*+*+*+*')).status, 200)
  await cron(); assert.equal(pushes.length, 0, 'not asked early')
  assert.equal((await a('/driver/renew', {})).status, 204)
  age(1, 31); await cron(); await cron()
  assert.equal(pushes.length, 1, 'asked exactly once')
  const [, jwt, key] = /^vapid t=(.+), k=(.+)$/.exec(pushes[0].authorization)
  const raw = Buffer.from(key, 'base64url'), [h, p, sig] = jwt.split('.')
  const pub = createPublicKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: raw.subarray(1, 33).toString('base64url'), y: raw.subarray(33).toString('base64url') } })
  assert.ok(verify('sha256', Buffer.from(`${h}.${p}`), { key: pub, dsaEncoding: 'ieee-p1363' }, Buffer.from(sig, 'base64url')), 'signature is valid')
  assert.equal(JSON.parse(Buffer.from(p, 'base64url')).aud, 'http://localhost:8799')
  assert.equal(JSON.parse((await a('/driver/notice')).text).title, 'Still available?')
  assert.equal((await a('/driver/renew', {})).status, 204)
  await a('/driver/off', {})
  assert.equal((await a('/driver/renew', {})).status, 409, 'old notification cannot switch on')
  assert.ok(!(await list()).includes('Renamed1'))
  await a('/driver/on', {}); age(1, 31); sql('UPDATE drivers SET prompted_at = NULL'); pushStatus = 410; await cron()
  assert.equal(pushes.length, 2)
  assert.equal(sql('SELECT COUNT(*) AS n FROM push_subscriptions')[0].n, 0, 'dead subscription is removed')
  // On and off log
  age(1, 10); await cron(); await cron()
  assert.equal(sql("SELECT COUNT(*) AS n FROM driver_events WHERE event = 'timeout' AND at > " + (Date.now() - 60000))[0].n, 1, 'timer running out is logged once')
  const activity = (await admin('/admin/activity?from=2000-01-01T00:00')).text
  assert.ok(['Turned on', 'Turned off', 'Timer ran out'].every((s) => activity.includes(s)), 'on and off log')
  assert.ok(!(await admin('/admin/activity?from=2000-01-01T00:00&to=2000-01-02T00:00')).text.includes('Turned on'), 'date filter')

  // Every admin page opens, and leaving deletes personal details but keeps the money
  for (const path of ['/admin', '/admin?show=soon', '/admin?q=CAB0002', '/admin/settings', '/admin/settings/timers', '/admin/poster', one]) assert.equal((await admin(path)).status, 200, path)
  assert.ok((await admin('/admin?q=CAB0002')).text.includes('Driver2'))
  const money = (await admin('/admin/payments')).text
  assert.ok(money.includes('Rs. 5,500') && money.includes('Cancelled: mistake'), 'two registrations and one month; cancelled is not counted')
  const thisYear = new Date(Date.now() + 5.5 * 3600000).getUTCFullYear(), oldPayment = sql('SELECT MAX(id) AS id FROM payments')[0].id
  sql(`UPDATE payments SET paid_at = ${Date.parse('2024-02-29T23:30:00+05:30')}, amount = 777 WHERE id = ${oldPayment}`)
  const total = async (q) => /class="total">Rs. ([\d,]+)/.exec((await admin('/admin/payments' + q)).text)[1]
  assert.equal(await total('?year=2024&month=2'), '777', 'last minutes of a month count in that month')
  assert.equal(await total('?year=2024&month=3'), '0')
  assert.equal(await total('?year=2024&month=0'), '777', 'whole year')
  assert.equal(await total(`?year=${thisYear}&month=0`), '5,000')
  await client()('/register', driver(3))
  assert.ok((await admin('/admin/new')).text.includes('Driver3'), 'new registration waits in its own tab')
  assert.match((await admin(`/admin/drivers/${idOf(3)}/reject`, {})).to, /new\?m=rejected/)
  assert.ok(!(await admin('/admin/new')).text.includes('Driver3'))
  const two = '/admin/drivers/' + sql("SELECT id FROM drivers WHERE phone = '0770000002'")[0].id
  await admin(two + '/remove', {})
  assert.ok(!JSON.stringify(sql('SELECT * FROM drivers')).includes('0770000002'))
  assert.equal(sql('SELECT COUNT(*) AS n FROM payments')[0].n, 7, 'payment records stay when a driver is removed')
  await admin(two + '/unblock', {})
  assert.equal(sql(`SELECT blocked_reason FROM drivers WHERE id = ${two.split('/').pop()}`)[0].blocked_reason, 'Left', 'a driver who left cannot be unblocked')

  // A new phone logs the old one out
  const l4 = await sendLink(1), phone2 = client()
  await phone2(l4.path, {})
  assert.match((await a('/driver')).text, /action="\/login"/)
  assert.ok((await phone2('/driver')).text.includes('id="bell"'))

  // First visit, before a language is chosen
  for (const path of ['/', '/driver']) { const res = await fetch(base + path); assert.equal(res.status, 200); assert.match(await res.text(), /rel="manifest"/) }

  // Everyone is asked to install the app, with their own reason
  assert.ok((await a('/driver')).text.includes('id="install-popup"'))
  assert.ok((await phone2('/driver')).text.includes('id="install-popup"'))
  assert.match((await a('/')).text, /id="install-popup".*No need to scan again/s)

  // Opening the site takes a logged-in driver to the button, and they can still look at the list
  assert.equal((await phone2('/')).to, '/driver')
  assert.equal((await phone2('/?type=all')).status, 200)
  assert.equal((await phone2('/lang/en?to=/?type=all')).to, '/?type=all')
  assert.equal((await a('/')).status, 200, 'a logged-out phone sees the list')

  // The link to pass on is always the permanent one
  for (const page of [await a('/'), await phone2('/driver')]) assert.ok(page.text.includes('https://wa.me/?text=') && page.text.includes('https%3A%2F%2Fgo.karots.lk%2Fv'))

  // Phone numbers stay out of search engines
  for (const path of ['/', '/driver', '/register']) assert.ok((await a(path)).text.includes('content="noindex"'), path)

  // Wrong addresses get a proper page
  for (const [path, link] of [['/nothing', 'href="/?type=all"'], ['/admin/nothing', 'href="/admin"']]) {
    const lost = await admin(path)
    assert.equal(lost.status, 404); assert.ok(lost.text.includes('Page not found') && lost.text.includes(link), path)
  }
  assert.equal((await admin('/admin/drivers/99999')).status, 404)
  for (const [file, start] of [['customer', '/'], ['manifest', '/driver']]) assert.equal(JSON.parse((await a(`/${file}.webmanifest`)).text).start_url, start)

  // Other-site posts are refused, and admin is closed without the PIN
  assert.equal((await admin('/admin/settings', { ask: 60 }, 'https://evil.example')).status, 403)
  const stranger = client()
  for (const path of ['/admin/settings', one]) assert.equal((await stranger(path)).status, 401)
  const closed = await stranger('/admin')
  assert.ok(closed.status === 200 && closed.text.includes('name="pin"') && !closed.text.includes('tabbar'), 'only the PIN page')
  assert.equal((await stranger(one + '/block', { reason: 'x' })).status, 401)
  assert.equal((await stranger('/admin/manifest.webmanifest')).status, 200)
  for (let i = 0; i < 10; i++) assert.equal((await stranger('/admin/login', { pin: 'wrong' })).status, 401)
  assert.equal((await stranger('/admin/login', { pin: PIN })).status, 429, 'ten wrong PINs lock the login')
  assert.equal((await admin('/admin')).status, 200, 'a logged-in phone is not affected')
  await admin('/admin/logout', {})
  assert.equal((await admin('/admin/settings')).status, 401)
  console.log('All checks passed')
} finally {
  await stop().catch(() => {})
  pushService.close()
  rmSync(dir, { recursive: true, force: true })
  rmSync(config, { force: true })
}
