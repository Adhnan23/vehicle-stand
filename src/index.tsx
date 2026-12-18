import { Hono, type Context } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { csrf } from 'hono/csrf'
import { HTTPException } from 'hono/http-exception'
import { secureHeaders } from 'hono/secure-headers'
import { isLang, texts, type Lang } from './i18n'
import { ADMIN_SITE, SITE, askCutoff, checkCode, cleanPhone, colomboHour, cutoff, addDays, ALLOWED, getModels, getSettings, isVehicleType, LIST, MINUTE, MOMENT, monthStart, parseRegistration, randomToken, oldestPaid, sha256, today, vehicleTypes, type Form, type Settings, type VehicleType } from './lib'
import { admin } from './admin'
import icon192 from '../assets/icon-192.png'
import iconAdmin from '../assets/icon-admin.png'
import icon512 from '../assets/icon-512.png'
import latin from '../assets/fonts/latin.woff2'
import sinhala from '../assets/fonts/sinhala.woff2'
import tamil from '../assets/fonts/tamil.woff2'
import threeWheeler from '../assets/vehicles/three_wheeler.webp'
import motorbike from '../assets/vehicles/motorbike.webp'
import car from '../assets/vehicles/car.webp'
import van from '../assets/vehicles/van.webp'
import lorry from '../assets/vehicles/lorry.webp'
import sharePng from '../assets/share-2.png'
import posterPng from '../assets/poster-6.png'
import { driverPageScript, isPushService, notify, publicKey, serviceWorker } from './push'
import { DEMO, DriverHome, ErrorPage, LanguagePicker, Login, OpenLink, Passenger, Pending, QrPage, Register, Stopped, type Listed, type State } from './views'

export type App = { Bindings: Env; Variables: { lang: Lang } }
export type Ctx = Context<App>
type Driver = { id: number; status: string; vehicle_number: string; vehicle_type: VehicleType; waiting_since: number | null; last_confirmed_at: number | null; paid_until: string | null; blocked_reason: string | null }

const SESSION_DAYS = 365 // a driver stays logged in; unpaid and blocked drivers are stopped by ALLOWED, not by logging out
const app = new Hono<App>()

// Printed stickers hold https://go.karots.lk/v forever. 302, so phones never remember the target and it can change.
const moved = (url: URL) => {
  if (url.hostname === 'go.karots.lk') return `${SITE}/`
  if (url.origin === SITE && /^\/admin(\/|$)/.test(url.pathname)) return ADMIN_SITE + url.pathname
  if (url.origin === ADMIN_SITE && url.pathname === '/') return `${ADMIN_SITE}/admin`
}
app.use(async (c, next) => {
  const to = moved(new URL(c.req.url))
  if (to) return c.redirect(to, 302)
  await next()
})
app.use(secureHeaders())
app.use(csrf())
app.use(async (c, next) => {
  const lang = getCookie(c, 'lang')
  c.set('lang', isLang(lang) ? lang : 'si')
  await next()
  if (!c.res.headers.has('Cache-Control')) c.header('Cache-Control', 'no-store')
})

const errorPage = (c: Ctx, status: 404 | 500) => {
  const admin = c.req.path.startsWith('/admin')
  return c.html(<ErrorPage lang={admin ? 'en' : (c.var.lang ?? 'si')} status={status} admin={admin} />, status)
}
app.notFound((c) => errorPage(c, 404))
app.onError((err, c) => {
  if (err instanceof HTTPException) return err.getResponse()
  console.error(JSON.stringify({ path: c.req.path, error: err.stack ?? String(err) }))
  return errorPage(c, 500)
})

const pages = ['/', LIST, '/driver', '/driver/qr', '/register']
export const longCookie = (c: Ctx, days: number) =>
  ({ path: '/', httpOnly: true, sameSite: 'Lax', secure: new URL(c.req.url).protocol === 'https:', maxAge: days * 86400 }) as const

app.get('/lang/:lang', (c) => {
  const lang = c.req.param('lang')
  if (!isLang(lang)) return c.notFound()
  setCookie(c, 'lang', lang, longCookie(c, 365))
  const to = c.req.query('to') ?? '/'
  return c.redirect(pages.includes(to) || to === DEMO ? to : '/')
})

// First visit: choose a language before anything else.
app.use(async (c, next) => {
  if (c.req.method === 'GET' && pages.includes(c.req.path) && !getCookie(c, 'lang')) return c.html(<LanguagePicker path={c.req.path} />)
  await next()
})

export const formOf = async (c: Ctx): Promise<Form> => {
  const body = await c.req.parseBody()
  return Object.fromEntries(Object.entries(body).filter((e): e is [string, string] => typeof e[1] === 'string'))
}
const limited = async (c: Ctx, what = 'auth') => !(await c.env.AUTH_LIMIT.limit({ key: `${what}:${c.req.header('CF-Connecting-IP') ?? 'local'}` })).success

app.get('/', async (c) => {
  // Opening the site or an app takes a logged-in driver to their button. Links inside the site use LIST, so they can still see the list.
  if (c.req.query('type') === undefined && (await currentDriver(c))) return c.redirect('/driver')
  const type = c.req.query('type') ?? ''
  const now = Date.now()
  const s = await getSettings(c.env.DB)
  const wanted = isVehicleType(type) ? type : undefined
  // Named columns only: the NIC must never reach this page.
  const { results } = await c.env.DB.prepare(
    `SELECT id, name, phone, vehicle_type, vehicle_number, model, colour, waiting_since FROM drivers
     WHERE ${ALLOWED} AND last_confirmed_at > ${MOMENT} AND vehicle_type = COALESCE(?, vehicle_type)
     ORDER BY waiting_since, id`,
  ).bind(oldestPaid(now, s), cutoff(now, s), wanted ?? null).all<Listed>()
  return c.html(<Passenger lang={c.var.lang} drivers={results} type={wanted} now={now} />)
})

// Counts taps on Call, so drivers can see what they get for their fee.
app.post('/called/:id', async (c) => {
  if (await limited(c, 'call')) return c.body(null, 429)
  await c.env.DB.prepare('INSERT INTO call_taps SELECT id, ? FROM drivers WHERE id = ?').bind(Date.now(), c.req.param('id')).run()
  return c.body(null, 204)
})

app.get('/sw.js', (c) => c.body(serviceWorker, 200, { 'Content-Type': 'text/javascript; charset=utf-8' }))
const types: Record<string, string> = { woff2: 'font/woff2', webp: 'image/webp', png: 'image/png' }
const files: Record<string, ArrayBuffer> = {
  'fonts/latin-2.woff2': latin, 'fonts/sinhala-2.woff2': sinhala, 'fonts/tamil-2.woff2': tamil,
  'files/share-2.png': sharePng, 'files/poster-6.png': posterPng,
  'img/three_wheeler.webp': threeWheeler, 'img/motorbike.webp': motorbike, 'img/car.webp': car, 'img/van.webp': van, 'img/lorry.webp': lorry,
}
// Kept by the phone for a year: rename a file when its content changes.
for (const [path, data] of Object.entries(files))
  app.get(`/${path}`, (c) => c.body(data, 200, { 'Content-Type': types[path.split('.').pop() ?? ''] ?? 'application/octet-stream', 'Cache-Control': 'public, max-age=31536000, immutable' }))
app.get('/icon-192.png', (c) => c.body(icon192, 200, { 'Content-Type': 'image/png' }))
app.get('/icon-admin.png', (c) => c.body(iconAdmin, 200, { 'Content-Type': 'image/png' }))
app.get('/icon-512.png', (c) => c.body(icon512, 200, { 'Content-Type': 'image/png' }))
// Two installable apps: customers open the list, drivers open their button.
for (const [file, start] of [['customer', '/'], ['manifest', '/driver']] as const)
  app.get(`/${file}.webmanifest`, (c) =>
    c.body(JSON.stringify({
      id: start, name: start === '/' ? 'CallHire' : 'CallHire Driver', short_name: start === '/' ? 'CallHire' : 'CH Driver', start_url: start, scope: '/', display: 'standalone',
      background_color: '#ffc81f', theme_color: '#ffc81f',
      icons: [192, 512].map((n) => ({ src: `/icon-${n}.png`, sizes: `${n}x${n}`, type: 'image/png', purpose: 'any maskable' })),
    }), 200, { 'Content-Type': 'application/manifest+json' }))

// One phone at a time: logging in on a new phone logs the old one out.
async function startSession(c: Ctx, driverId: number) {
  const token = randomToken()
  const now = Date.now()
  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM sessions WHERE driver_id = ?').bind(driverId),
    c.env.DB.prepare('UPDATE drivers SET phone_verified_at = COALESCE(phone_verified_at, ?) WHERE id = ?').bind(now, driverId),
    c.env.DB.prepare('INSERT INTO sessions VALUES (?, ?, ?)').bind(await sha256(token), driverId, now + SESSION_DAYS * 24 * 60 * MINUTE),
  ])
  setCookie(c, 'session', token, longCookie(c, SESSION_DAYS))
}

async function currentDriver(c: Ctx) {
  const token = getCookie(c, 'session')
  if (!token) return null
  return c.env.DB.prepare(
    `SELECT d.id, d.status, d.vehicle_number, d.vehicle_type, d.waiting_since, d.last_confirmed_at, d.paid_until, d.blocked_reason FROM sessions s JOIN drivers d ON d.id = s.driver_id
     WHERE s.token_hash = ? AND s.expires_at > ?`,
  ).bind(await sha256(token), Date.now()).first<Driver>()
}

app.get('/register', async (c) => c.html(<Register lang={c.var.lang} models={await getModels(c.env.DB)} />))
app.post('/register', async (c) => {
  const form = await formOf(c)
  const fail = async (error: Parameters<typeof Register>[0]['error'], status: 400 | 409 | 429) =>
    c.html(<Register lang={c.var.lang} models={await getModels(c.env.DB)} error={error} form={form} />, status)
  if (await limited(c)) return fail('tooMany', 429)
  const r = parseRegistration(form)
  if (r.error) return fail(r.error, 400)
  const v = r.value
  const now = Date.now()
  const { meta } = await c.env.DB.prepare(
    `INSERT INTO drivers (name, nic, phone, vehicle_type, vehicle_number, model, colour, lang, consented_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`,
  ).bind(v.name, v.nic, v.phone, v.type, v.number, v.model, v.colour, c.var.lang, now, now).run()
  if (!meta.changes) return fail('taken', 409)
  // No login yet: the link sent to this number after approval is what proves the number is theirs.
  return c.html(<Pending lang={c.var.lang} phone={v.phone} />)
})

const loginPage = async (c: Ctx, status: 200 | 401 | 429 = 200, error?: 'badCode' | 'badLink' | 'tooMany', phone?: string) =>
  c.html(<Login lang={c.var.lang} office={(await getSettings(c.env.DB)).officePhone} error={error} phone={phone} />, status)

app.get('/login/:token', async (c) => {
  const row = await c.env.DB.prepare('SELECT d.lang FROM login_links l JOIN drivers d ON d.id = l.driver_id WHERE l.token_hash = ? AND l.expires_at > ?')
    .bind(await sha256(c.req.param('token')), Date.now()).first<{ lang: string }>()
  // Tapping an old link again should just open the app for a driver who is already in.
  if (!row) return (await currentDriver(c)) ? c.redirect('/driver') : loginPage(c, 401, 'badLink')
  if (!getCookie(c, 'lang') && isLang(row.lang)) {
    setCookie(c, 'lang', row.lang, longCookie(c, 365))
    c.set('lang', row.lang)
  }
  return c.html(<OpenLink lang={c.var.lang} />)
})
app.post('/login/:token', async (c) => {
  // Deleting decides the winner if the same link arrives twice.
  const used = await c.env.DB.prepare('DELETE FROM login_links WHERE token_hash = ? AND expires_at > ? RETURNING driver_id')
    .bind(await sha256(c.req.param('token')), Date.now()).first<{ driver_id: number }>()
  if (!used) return (await currentDriver(c)) ? c.redirect('/driver', 303) : loginPage(c, 401, 'badLink')
  await startSession(c, used.driver_id)
  return c.redirect('/driver', 303)
})

// The code from the same message, for an installed iPhone app that does not share the browser's login.
app.post('/login', async (c) => {
  const form = await formOf(c)
  if (await limited(c)) return loginPage(c, 429, 'tooMany', form.phone)
  const phone = cleanPhone(form.phone ?? '') ?? ''
  // Count the try before checking it, so parallel guesses cannot get past five. The link itself is not affected.
  const row = await c.env.DB.prepare(
    `UPDATE login_links SET attempts = attempts + 1 WHERE driver_id = (SELECT id FROM drivers WHERE phone = ?) AND attempts < 5 AND expires_at > ? RETURNING driver_id, code_hash`,
  ).bind(phone, Date.now()).first<{ driver_id: number; code_hash: string }>()
  if (!row || !(await checkCode(phone, (form.code ?? '').trim(), row.code_hash, c.env.CODE_SECRET))) return loginPage(c, 401, 'badCode', form.phone)
  const used = await c.env.DB.prepare('DELETE FROM login_links WHERE driver_id = ? AND code_hash = ? RETURNING 1').bind(row.driver_id, row.code_hash).first()
  if (!used) return loginPage(c, 401, 'badCode', form.phone)
  await startSession(c, row.driver_id)
  return c.redirect('/driver', 303)
})

app.post('/logout', async (c) => {
  const driver = await currentDriver(c)
  const token = getCookie(c, 'session')
  // A logged-out driver cannot turn the button off, so do it for them.
  if (driver) await c.env.DB.batch([
    offEvent(c.env.DB, driver.id, 'logout'),
    c.env.DB.prepare('UPDATE drivers SET waiting_since = NULL, last_confirmed_at = NULL WHERE id = ?').bind(driver.id),
    c.env.DB.prepare('DELETE FROM push_subscriptions WHERE driver_id = ?').bind(driver.id),
  ])
  if (token) await c.env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256(token)).run()
  deleteCookie(c, 'session', { path: '/' })
  return c.redirect('/driver', 303)
})

const allowed = (d: Driver, now: number, s: { payGraceDays: number }) => d.status === 'approved' && d.blocked_reason === null && (d.paid_until ?? '') >= oldestPaid(now, s)
function timing(d: Driver, { timers }: Settings, now: number) {
  const s = timers[d.vehicle_type]
  const askAt = (d.last_confirmed_at ?? 0) + s.ask * MINUTE
  const endAt = askAt + s.grace * MINUTE
  const state: State = now >= endAt ? 'off' : now >= askAt ? 'grace' : 'on'
  return { state, left: (state === 'on' ? askAt : endAt) - now, total: (state === 'on' ? s.ask : s.grace) * MINUTE }
}

app.get('/driver', async (c) => {
  const d = await currentDriver(c)
  const lang = c.var.lang
  if (!d) return loginPage(c)
  const now = Date.now()
  const s = await getSettings(c.env.DB)
  if (d.blocked_reason !== null) return c.html(<Stopped lang={lang} reason={d.blocked_reason} office={s.officePhone} />)
  const paidUntil = d.paid_until ?? today(now)
  const payment = !allowed(d, now, s) ? 'unpaid' : paidUntil < today(now) ? 'late' : paidUntil <= addDays(today(now), 3) ? 'soon' : 'ok'
  const time = timing(d, s, now)
  if (payment === 'unpaid') time.state = 'off' // hidden from passengers, whatever the timer says
  const calls = await c.env.DB.prepare('SELECT COUNT(*) AS n FROM call_taps WHERE driver_id = ? AND at >= ?').bind(d.id, monthStart(now)).first<number>('n')
  return c.html(<DriverHome lang={lang} plate={d.vehicle_number} type={d.vehicle_type} {...time} waited={now - (d.waiting_since ?? now)}
    paidUntil={paidUntil} fee={s.monthlyFee} payment={payment} office={s.officePhone} posterPhone={s.posterPhone} payBy={payment === 'late' ? addDays(paidUntil, s.payGraceDays) : paidUntil} calls={calls ?? 0} script={driverPageScript(publicKey(c.env))} />)
})

// Nothing private or live here, so phones keep it for a day. The language and number are in the address, so a kept page is never an old one.
app.get('/driver/qr', async (c) => {
  const { posterPhone } = await getSettings(c.env.DB)
  if (c.req.query('l') === c.var.lang && c.req.query('p') === posterPhone) c.header('Cache-Control', 'private, max-age=86400')
  return c.html(<QrPage lang={c.var.lang} phone={posterPhone} />)
})

// Covers both "turn on" and "still available": a listed driver keeps their place, anyone else joins the back.
app.post('/driver/on', async (c) => {
  const d = await currentDriver(c)
  if (d) {
    const now = Date.now()
    const s = await getSettings(c.env.DB)
    const since = await c.env.DB.prepare(
      `UPDATE drivers SET waiting_since = CASE WHEN last_confirmed_at > ${MOMENT} THEN waiting_since ELSE ? END, last_confirmed_at = ?
       WHERE ${ALLOWED} AND id = ? RETURNING waiting_since`,
    ).bind(cutoff(now, s), now, now, oldestPaid(now, s), d.id).first<number>('waiting_since')
    // A fresh place in the queue means the driver was off until now.
    if (since === now) await c.env.DB.prepare("INSERT INTO driver_events VALUES (?, 'on', ?)").bind(d.id, now).run()
  }
  return c.redirect('/driver', 303)
})

// From the notification button. Only extends: an old notification must not switch on a driver who has a hire.
app.post('/driver/renew', async (c) => {
  const d = await currentDriver(c)
  if (!d) return c.body(null, 401)
  const now = Date.now()
  const s = await getSettings(c.env.DB)
  const { meta } = await c.env.DB.prepare(`UPDATE drivers SET last_confirmed_at = ? WHERE ${ALLOWED} AND id = ? AND last_confirmed_at > ${MOMENT}`)
    .bind(now, oldestPaid(now, s), d.id, cutoff(now, s)).run()
  return c.body(null, meta.changes ? 204 : 409)
})

app.post('/driver/push', async (c) => {
  const d = await currentDriver(c)
  if (!d) return c.body(null, 401)
  const body = await c.req.json<{ endpoint?: unknown } | null>().catch(() => null)
  if (!isPushService(body?.endpoint)) return c.body(null, 400)
  await c.env.DB.prepare('INSERT OR REPLACE INTO push_subscriptions VALUES (?, ?)').bind(d.id, body.endpoint).run()
  return c.body(null, 204)
})

// What the notification should say right now
app.get('/driver/notice', async (c) => {
  const d = await currentDriver(c)
  if (!d) return c.body(null, 401)
  const t = texts[c.var.lang]
  const now = Date.now()
  const s = await getSettings(c.env.DB)
  if (allowed(d, now, s) && timing(d, s, now).state === 'grace') return c.json({ title: t.grace, body: t.noticeAsk, action: t.renew })
  if (d.status === 'approved' && d.blocked_reason === null && (d.paid_until ?? '') <= addDays(today(now), 3)) return c.json({ title: t.dueTitle, body: `${t.noticeDue}: ${d.paid_until ?? '-'}` })
  return c.json({ title: t.app, body: t.onHint })
})

app.post('/driver/off', async (c) => {
  const d = await currentDriver(c)
  if (d) await c.env.DB.batch([offEvent(c.env.DB, d.id, 'off'), c.env.DB.prepare('UPDATE drivers SET waiting_since = NULL, last_confirmed_at = NULL WHERE id = ?').bind(d.id)])
  return c.redirect('/driver', 303)
})

// Run before switching off, so only a driver who was on gets an entry. An unfinished timer is enough, as the timer is what cron clears.
const offEvent = (db: D1Database, id: number, event: 'off' | 'logout') =>
  db.prepare('INSERT INTO driver_events SELECT id, ?, ? FROM drivers WHERE id = ? AND waiting_since IS NOT NULL').bind(event, Date.now(), id)

app.route('/admin', admin)

// Every minute. Marking before sending means a driver is asked once, never twice.
// ponytail: 40 drivers a minute, because the free plan allows 50 outside requests per run; raise on the paid plan.
async function everyMinute(env: Env) {
  const now = Date.now()
  const s = await getSettings(env.DB)
  // Drivers whose timer ran out: logged, and their queue place cleared so they are logged once.
  const expired = `waiting_since IS NOT NULL AND last_confirmed_at <= ${MOMENT}`
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO driver_events SELECT id, 'timeout', ? FROM drivers WHERE ${expired}`).bind(now, cutoff(now, s)),
    env.DB.prepare(`UPDATE drivers SET waiting_since = NULL WHERE ${expired}`).bind(cutoff(now, s)),
  ])
  const ask = await env.DB.prepare(
    `UPDATE drivers SET prompted_at = ? WHERE id IN (SELECT id FROM drivers WHERE ${ALLOWED} AND last_confirmed_at <= ${MOMENT} AND last_confirmed_at > ${MOMENT}
       AND COALESCE(prompted_at, 0) < last_confirmed_at ORDER BY last_confirmed_at LIMIT 40) RETURNING id, vehicle_type`,
  ).bind(now, oldestPaid(now, s), askCutoff(now, s), cutoff(now, s)).all<{ id: number; vehicle_type: VehicleType }>()
  // A reminder is useless after the grace period, so each type's messages live only that long.
  await Promise.all(vehicleTypes.map((v) => notify(env, ask.results.filter((d) => d.vehicle_type === v).map((d) => d.id), s.timers[v].grace * 60)))
  if (ask.results.length || colomboHour(now) < 8 || colomboHour(now) >= 20) return
  // Two reminders for each due date: shortly before it, and once when it has passed.
  const reminder = "paid_until || CASE WHEN paid_until < ? THEN ' late' ELSE '' END"
  const due = await env.DB.prepare(
    `UPDATE drivers SET reminded_for = ${reminder} WHERE id IN (SELECT id FROM drivers WHERE ${ALLOWED} AND paid_until <= ?
       AND reminded_for IS NOT (${reminder}) LIMIT 40) RETURNING id`,
  ).bind(today(now), oldestPaid(now, s), addDays(today(now), 3), today(now)).all<{ id: number }>()
  await notify(env, due.results.map((d) => d.id), 12 * 3600)
}

export default { fetch: app.fetch, scheduled: (_event, env) => everyMinute(env) } satisfies ExportedHandler<Env>
