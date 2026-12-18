import { Hono } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { raw } from 'hono/html'
import type { Child } from 'hono/jsx'
import { renderSVG } from 'uqr'
import { Colour, ThemeButton, Vehicle } from './style'
import { isLang, texts } from './i18n'
import { formOf, longCookie, type App, type Ctx } from './index'
import { ADMIN_SITE, SITE, ALLOWED, addDays, addMonths, cleanPhone, cutoff, getModels, getSettings, hashCode, MINUTE, MOMENT, newCode, parseRegistration, randomToken, oldestPaid, sha256, today, vehicleTypes, type Form, type Settings, monthStart } from './lib'
import { CallButton, DriverHome, Page, Poster, spaced, VehicleFields, type Listed } from './views'

type AdminDriver = Listed & { status: 'pending' | 'approved'; nic: string; paid_until: string | null; blocked_reason: string | null; phone_verified_at: number | null; lang: string; live: number; allowed: number }
type Payment = { id: number; driver_id: number; kind: string; amount: number; months: number | null; reference: string | null; paid_at: number; recorded_by: string; cancelled_at: number | null; cancelled_by: string | null; cancelled_note: string | null }
type Log = { action: string; reason: string | null; staff: string; at: number }
const t = texts.en
const STAFF = 'Admin' // ponytail: one shared PIN, so one name; give each person a PIN when you have staff

export const admin = new Hono<App>()

const ADMIN_DAYS = 30
const MAX_TRIES = 10 // in 15 minutes, from everywhere together
// The PIN is part of the hash, so changing it logs every device out.
const adminHash = (token: string, env: Env) => sha256(`${token}:${env.ADMIN_PIN}`)

// Browsers fetch the manifest without cookies, so it sits before the login.
admin.get('/manifest.webmanifest', (c) =>
  c.body(JSON.stringify({
    id: '/admin', name: 'CallHire Admin', short_name: 'CH Admin', start_url: '/admin', scope: '/admin', display: 'standalone', background_color: '#16191d', theme_color: '#ffc81f',
    icons: [{ src: '/icon-admin.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }],
  }), 200, { 'Content-Type': 'application/manifest+json' }))

const AdminLogin = ({ error }: { error?: string }) => (
  <Page lang="en" title="CallHire Admin" manifest="/admin/manifest.webmanifest" icon="/icon-admin.png">
    <main>
      <h1>Admin</h1>
      {error && <p class="notice bad" role="alert">{error}</p>}
      <form method="post" action="/admin/login">
        <label>PIN<input name="pin" type="password" autocomplete="current-password" required autofocus /></label>
        <button>Log in</button>
      </form>
    </main>
  </Page>
)

admin.post('/login', async (c) => {
  // A missing or short PIN keeps admin closed instead of open.
  if ((c.env.ADMIN_PIN ?? '').length < 6) return c.html(<AdminLogin error="ADMIN_PIN is not set, or is shorter than 6 characters." />, 503)
  const now = Date.now()
  const since = now - 15 * MINUTE
  // Count the try before checking it, so parallel guesses cannot get past the limit.
  const slot = await c.env.DB.prepare('INSERT INTO admin_attempts SELECT ? WHERE (SELECT COUNT(*) FROM admin_attempts WHERE at > ?) < ? RETURNING 1').bind(now, since, MAX_TRIES).first()
  if (!slot) return c.html(<AdminLogin error="Too many wrong PINs. Try again in 15 minutes." />, 429)
  const digest = (v: string) => crypto.subtle.digest('SHA-256', new TextEncoder().encode(v))
  if (!crypto.subtle.timingSafeEqual(await digest((await formOf(c)).pin ?? ''), await digest(c.env.ADMIN_PIN))) return c.html(<AdminLogin error="Wrong PIN." />, 401)
  const token = randomToken()
  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM admin_attempts'),
    c.env.DB.prepare('DELETE FROM admin_sessions WHERE expires_at < ?').bind(now),
    c.env.DB.prepare('INSERT INTO admin_sessions VALUES (?, ?)').bind(await adminHash(token, c.env), now + ADMIN_DAYS * 1440 * MINUTE),
  ])
  setCookie(c, 'admin', token, { ...longCookie(c, ADMIN_DAYS), path: '/admin' })
  return c.redirect('/admin', 303)
})

admin.use(async (c, next) => {
  const token = getCookie(c, 'admin')
  const ok = token && await c.env.DB.prepare('SELECT 1 FROM admin_sessions WHERE token_hash = ? AND expires_at > ?').bind(await adminHash(token, c.env), Date.now()).first()
  // 200 for the login page itself, or phones refuse to install the app.
  if (!ok) return c.html(<AdminLogin />, c.req.method === 'GET' && c.req.path === '/admin' ? 200 : 401)
  await next()
})

admin.post('/logout', async (c) => {
  await c.env.DB.prepare('DELETE FROM admin_sessions WHERE token_hash = ?').bind(await adminHash(getCookie(c, 'admin') ?? '', c.env)).run()
  deleteCookie(c, 'admin', { path: '/admin' })
  return c.redirect('/admin', 303)
})

const messages: Record<string, string> = {
  approved: 'Driver approved. Now send the login link.', rejected: 'Registration deleted.', saved: 'Saved.', paid: 'Payment saved.', used: 'NOT saved. This bank reference was already used for another payment. The slip may be a copy.', blocked: 'Driver blocked.', unblocked: 'Driver unblocked.',
  cancelled: 'Payment cancelled.', removed: 'Personal details deleted.', bad: 'Not saved. Please check the values.',
  stale: 'Nothing changed. This was already done, so check the details below.', taken: 'Not saved. Another driver has this phone or vehicle number.',
}
const money = (n: number) => `Rs. ${n.toLocaleString('en-US')}`
const months = (n: number) => `${n} month${n === 1 ? '' : 's'}`
const day = (date: string) => new Date(date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
const when = (ms: number) => new Date(ms).toLocaleString('en-GB', { timeZone: 'Asia/Colombo', dateStyle: 'medium', timeStyle: 'short' })
const whole = (v: string | undefined, min: number, max: number) => {
  const n = /^\d+$/.test(v ?? '') ? Number(v) : NaN
  return n >= min && n <= max ? n : null
}
const log = (c: Ctx, id: number | string, action: string, reason: string | null = null) =>
  c.env.DB.prepare('INSERT INTO admin_log (driver_id, action, reason, staff, at) VALUES (?, ?, ?, ?, ?)').bind(id, action, reason, STAFF, Date.now())

type Tab = 'drivers' | 'new' | 'payments' | 'settings'
const Shell = async ({ c, tab, children }: { c: Ctx; tab: Tab; children: Child }) => {
  const waiting = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM drivers WHERE status = 'pending'").first<number>('n')
  const item = (key: Tab, href: string, name: string, count?: number | null) => <a href={href} aria-current={key === tab ? 'page' : undefined}>{name}{!!count && <b>{count}</b>}</a>
  return (
    <Page lang="en" title="CallHire Admin" manifest="/admin/manifest.webmanifest" icon="/icon-admin.png">
      <style>{raw(`body{padding-bottom:5rem}.tabbar{position:fixed;inset:auto 0 0;z-index:2;display:flex;justify-content:center;background:var(--card);border-top:1px solid var(--line);padding-bottom:env(safe-area-inset-bottom)}
.tabbar a{flex:1;max-width:9rem;display:flex;align-items:center;justify-content:center;gap:.35rem;min-height:4rem;text-decoration:none;color:var(--soft);font-size:1.1rem;border-top:3px solid transparent}.tabbar a[aria-current]{color:var(--ink);font-weight:700;border-color:var(--brand)}
.tabbar b{background:var(--brand);color:var(--onbrand);border-radius:99px;min-width:1.6rem;padding:0 .4rem;text-align:center}
.filters{display:flex;flex-wrap:wrap;gap:.5rem;margin:0 0 1rem}.filters a{padding:.5rem .9rem;border-radius:99px;background:var(--card);box-shadow:var(--shadow);text-decoration:none}.filters a[aria-current]{background:var(--strong);color:var(--onstrong)}.filters b{margin-right:.3rem}
.driver{display:flex;gap:1rem;align-items:center;padding:.8rem 0;text-decoration:none}.driver .photo{flex:none;width:3.75rem;height:3rem}.driver p{margin:.1rem 0}.driver+.driver,.entry+.entry{border-top:1px solid var(--line)}.driver+details,.entry+details{border-top:1px solid var(--line)}
.late{color:var(--soft)}.late::before{content:'● ';color:#e08a00}.hidden{color:var(--stop)}.live{color:var(--gotext);font-weight:700}.entry{padding:.8rem 0}.entry p{margin:.1rem 0}.total{font-size:2.2rem;font-weight:700;line-height:1.1;margin:.1rem 0}s{color:var(--soft)}
summary{display:flex;align-items:center;justify-content:space-between;min-height:3rem;cursor:pointer;font-weight:700;list-style:none}summary::-webkit-details-marker{display:none}summary::after{content:'';width:.6rem;height:.6rem;margin:0 .3rem;border:solid var(--soft);border-width:0 2.5px 2.5px 0;transform:rotate(45deg)}details[open]>summary::after{transform:rotate(225deg)}details.card{padding:.35rem 1rem}
.timer{border:0;min-width:0;display:grid;grid-template-columns:1fr 1fr;gap:0 1rem;align-items:end}.timer legend{float:left;grid-column:1/-1;display:flex;align-items:center;gap:.75rem;font-weight:700}.timer legend span{width:3rem;height:2.5rem}.timer label{margin:.5rem 0 0}
.months{display:flex;gap:.5rem;align-items:center;margin-bottom:1rem}.months select{margin:0;flex:1;min-width:0;padding:.5rem}.months .pill{min-width:2.75rem;justify-content:center;padding:0}.months span.pill{opacity:.35}`)}</style>
      <div class="top"><header><a href="/admin">CallHire Admin</a><ThemeButton /></header></div>
      <main>
        {messages[c.req.query('m') ?? ''] && <p class="notice warn" role="status">{messages[c.req.query('m') ?? '']}</p>}
        {children}
      </main>
      {/* Chrome loads the other tabs in the background. Every page load fetches them again, so they are at most a few minutes old. */}
      <script type="speculationrules">{raw(JSON.stringify({ prefetch: [{ where: { selector_matches: '.tabbar a:not([aria-current])' }, eagerness: 'immediate' }] }))}</script>
      <nav class="tabbar">
        {item('drivers', '/admin', 'Drivers')}
        {item('new', '/admin/new', 'New', waiting)}
        {item('payments', '/admin/payments', 'Payments')}
        {item('settings', '/admin/settings', 'Settings')}
      </nav>
    </Page>
  )
}

// The first few, and the rest behind one tap.
const Some = ({ items, first }: { items: Child[]; first: number }) => (
  <>
    {items.slice(0, first)}
    {items.length > first && <details><summary>Show {items.length - first} more</summary>{items.slice(first)}</details>}
  </>
)

const state = (d: AdminDriver): [string, string] => {
  if (d.status === 'pending') return ['late', 'Waiting for approval']
  if (d.blocked_reason !== null) return ['hidden', 'Blocked']
  if (!d.allowed) return ['hidden', `Unpaid since ${d.paid_until ?? 'the start'}, hidden from customers`]
  if ((d.paid_until ?? '') < today()) return ['late', `Payment late, was due ${d.paid_until}`]
  if (d.live) return ['live', 'Available now']
  return ['soft', d.phone_verified_at === null ? 'Has not logged in yet' : `Not available, paid until ${day(d.paid_until ?? today())}`]
}

const Summary = ({ d, href }: { d: AdminDriver; href?: string }) => {
  const [tone, text] = state(d)
  const inside = (
    <>
      <div class="photo"><Vehicle type={d.vehicle_type} /></div>
      <div>
        <p><strong>{d.name}</strong></p>
        <p><span class="plate small">{d.vehicle_number}</span></p>
        <p class={tone}>{text}</p>
      </div>
    </>
  )
  return href ? <a class="driver" href={href}>{inside}</a> : <div class="driver">{inside}</div>
}

const PaymentLine = ({ p, title, children }: { p: Payment; title?: Child; children?: Child }) => {
  const line = <><strong>{money(p.amount)}</strong> {p.kind}{p.months && `, ${months(p.months)}`}</>
  return (
    <div class="entry">
      {title && <p>{title}</p>}
      <p>{p.cancelled_at ? <s>{line}</s> : line}</p>
      <p class="soft">{when(p.paid_at)}{p.reference && `, bank ref. ${p.reference}`}{p.cancelled_at && `. Cancelled: ${p.cancelled_note}`}</p>
      {children}
    </div>
  )
}

// Bind oldestPaid() twice, then cutoff().
const columns = `id, status, name, nic, phone, vehicle_type, vehicle_number, model, colour, waiting_since, paid_until, blocked_reason, phone_verified_at, lang,
  (${ALLOWED}) AS allowed, (${ALLOWED} AND COALESCE(last_confirmed_at, 0) > ${MOMENT}) AS live`
// Taps on Call, not finished calls: the phone never tells the website what happened next.
const callTaps = async (c: Ctx, now: number, driver: number | null = null) =>
  (await c.env.DB.prepare('SELECT COUNT(*) AS month, COALESCE(SUM(at >= ?), 0) AS today FROM call_taps WHERE at >= ? AND driver_id = COALESCE(?, driver_id)')
    .bind(Date.parse(`${today(now)}T00:00:00+05:30`), monthStart(now), driver).first<{ month: number; today: number }>()) ?? { month: 0, today: 0 }
// Drivers who left are never shown.
const visible = "nic != ''"

admin.get('/', async (c) => {
  const now = Date.now()
  const day = today(now)
  const soon = addDays(day, 3)
  const q = (c.req.query('q') ?? '').trim()
  const show = c.req.query('show') ?? 'all'
  const s = await getSettings(c.env.DB)
  // ponytail: loads every driver and filters here; fine for hundreds, page it at thousands
  const { results } = await c.env.DB.prepare(`SELECT ${columns} FROM drivers WHERE ${visible} ORDER BY created_at DESC`)
    .bind(oldestPaid(now, s), oldestPaid(now, s), cutoff(now, s)).all<AdminDriver>()
  const taps = await callTaps(c, now)
  const pending = results.filter((d) => d.status === 'pending')
  const approved = results.filter((d) => d.status === 'approved')
  const open = approved.filter((d) => d.blocked_reason === null)
  const groups: Record<string, [string, AdminDriver[]]> = {
    all: ['Drivers', approved], live: ['Available now', approved.filter((d) => d.live)],
    soon: ['Due in 3 days', open.filter((d) => (d.paid_until ?? '') >= day && (d.paid_until ?? '') <= soon)],
    unpaid: ['Unpaid', open.filter((d) => (d.paid_until ?? '') < day)], blocked: ['Blocked', approved.filter((d) => d.blocked_reason !== null)],
  }
  const [title, group] = groups[show] ?? groups.all!
  const needle = (cleanPhone(q) ?? q).toLowerCase()
  const plain = (v: string) => v.toLowerCase().replace(/[\s-]/g, '')
  const found = q ? results.filter((d) => d.name.toLowerCase().includes(needle) || d.phone.includes(needle) || plain(d.vehicle_number).includes(plain(q))) : group
  return c.html(
    <Shell c={c} tab="drivers">
      {pending.length > 0 && !q && <a class="btn go" href="/admin/new">{pending.length} new to approve</a>}
      <form method="get" action="/admin"><label>Search name, phone or vehicle number<input name="q" type="search" value={q} /></label></form>
      <div class="filters">
        {Object.entries(groups).map(([key, [name, list]]) => <a href={`/admin?show=${key}`} aria-current={!q && key === show ? 'true' : undefined}><b>{list.length}</b>{name}</a>)}
      </div>
      {!q && <p class="soft">Call button taps: <b>{taps.today}</b> today, <b>{taps.month}</b> this month. <a href="/admin/activity">On and off log</a></p>}
      <h2>{q ? `Results for “${q}”` : title} ({found.length})</h2>
      {found.length > 0 ? <div class="card"><Some first={10} items={found.map((d) => <Summary d={d} href={`/admin/drivers/${d.id}`} />)} /></div> : <p class="notice">No drivers here.</p>}
    </Shell>,
  )
})

admin.get('/new', async (c) => {
  const now = Date.now()
  const s = await getSettings(c.env.DB)
  const { results } = await c.env.DB.prepare(`SELECT ${columns} FROM drivers WHERE ${visible} AND status = 'pending' ORDER BY created_at`)
    .bind(oldestPaid(now, s), oldestPaid(now, s), cutoff(now, s)).all<AdminDriver>()
  return c.html(
    <Shell c={c} tab="new">
      <h1>New registrations</h1>
      {results.length > 0 ? (
        <>
          <p>Tap a driver to check the details, then approve or reject.</p>
          <div class="card">{results.map((d) => <Summary d={d} href={`/admin/drivers/${d.id}`} />)}</div>
        </>
      ) : <p class="notice">Nobody is waiting. New registrations from the website appear here.</p>}
    </Shell>,
  )
})

admin.get('/payments', async (c) => {
  const thisYear = Number(today().slice(0, 4))
  const first = await c.env.DB.prepare('SELECT MIN(paid_at) AS at FROM payments').first<number>('at')
  const firstYear = first ? Number(today(first).slice(0, 4)) : thisYear
  const year = whole(c.req.query('year'), firstYear, thisYear) ?? thisYear
  // 0 is the whole year
  const month = whole(c.req.query('month'), 0, 12) ?? (c.req.query('year') ? 0 : Number(today().slice(5, 7)))
  const start = (date: string) => Date.parse(`${date}T00:00:00+05:30`)
  const from = `${year}-${String(month || 1).padStart(2, '0')}-01`
  const step = month ? 1 : 12
  const until = addMonths(from, step)
  const at = (date: string) => `/admin/payments?year=${date.slice(0, 4)}&month=${month ? Number(date.slice(5, 7)) : 0}`
  const earlier = addMonths(from, -step)
  const names = [...Array(12).keys()].map((m) => new Date(Date.UTC(2026, m)).toLocaleString('en-GB', { month: 'short', timeZone: 'UTC' }))
  const { results } = await c.env.DB.prepare(
    `SELECT p.*, d.name, d.vehicle_number FROM payments p JOIN drivers d ON d.id = p.driver_id WHERE p.paid_at >= ? AND p.paid_at < ? ORDER BY p.id DESC`,
  ).bind(start(from), start(until)).all<Payment & { name: string; vehicle_number: string }>()
  const sum = (kind: string) => results.filter((p) => !p.cancelled_at && p.kind === kind).reduce((n, p) => n + p.amount, 0)
  return c.html(
    <Shell c={c} tab="payments">
      <h1>Payments</h1>
      <form class="months" method="get" action="/admin/payments">
        {Number(earlier.slice(0, 4)) >= firstYear ? <a class="pill" href={at(earlier)} aria-label="Earlier">‹</a> : <span class="pill soft" aria-hidden="true">‹</span>}
        <select name="month" aria-label="Month" onchange="this.form.submit()"><option value="0" selected={month === 0}>All year</option>{names.map((n, m) => <option value={m + 1} selected={month === m + 1}>{n}</option>)}</select>
        <select name="year" aria-label="Year" onchange="this.form.submit()">{[...Array(thisYear - firstYear + 1).keys()].map((n) => <option selected={year === thisYear - n}>{thisYear - n}</option>)}</select>
        {until <= today() ? <a class="pill" href={at(until)} aria-label="Later">›</a> : <span class="pill soft" aria-hidden="true">›</span>}
      </form>
      <div class="card">
        <p class="total">{money(sum('registration') + sum('monthly'))}</p>
        <dl class="facts"><dt>Registrations</dt><dd>{money(sum('registration'))}</dd><dt>Monthly fees</dt><dd>{money(sum('monthly'))}</dd></dl>
      </div>
      {results.length > 0 ? (
        <div class="card"><Some first={10} items={results.map((p) => <PaymentLine p={p} title={<a href={`/admin/drivers/${p.driver_id}`}>{p.name} ({p.vehicle_number})</a>} />)} /></div>
      ) : <p class="notice">No payments in this period.</p>}
    </Shell>,
  )
})

const events: Record<string, [string, string]> = {
  on: ['live', 'Turned on'], off: ['', 'Turned off'], logout: ['', 'Logged out, so turned off'], timeout: ['late', 'Timer ran out, so turned off'],
}
const LOG_LIMIT = 500
admin.get('/activity', async (c) => {
  const now = Date.now()
  // The form gives Sri Lanka time without a zone.
  const local = (v: string | undefined) => (/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(v ?? '') ? v! : null)
  const at = (v: string) => Date.parse(`${v}:00+05:30`)
  const from = local(c.req.query('from')) ?? `${today(now)}T00:00`
  const to = local(c.req.query('to'))
  const driver = whole(c.req.query('driver'), 1, 1e9)
  const drivers = (await c.env.DB.prepare(`SELECT id, name, vehicle_number FROM drivers WHERE ${visible} AND status = 'approved' ORDER BY name`)
    .all<{ id: number; name: string; vehicle_number: string }>()).results
  const { results } = await c.env.DB.prepare(
    `SELECT e.event, e.at, d.id, d.name, d.vehicle_number FROM driver_events e JOIN drivers d ON d.id = e.driver_id
     WHERE e.at >= ? AND e.at < ? AND e.driver_id = COALESCE(?, e.driver_id) ORDER BY e.at DESC LIMIT ${LOG_LIMIT}`,
  ).bind(at(from), to ? at(to) + MINUTE : now + MINUTE, driver).all<{ event: string; at: number; id: number; name: string; vehicle_number: string }>()
  return c.html(
    <Shell c={c} tab="drivers">
      <h1>On and off log</h1>
      <form class="card" method="get" action="/admin/activity">
        <label>Driver<select name="driver"><option value="">All drivers</option>{drivers.map((d) => <option value={d.id} selected={d.id === driver}>{d.name} ({d.vehicle_number})</option>)}</select></label>
        <label>From<input name="from" type="datetime-local" required value={from} /></label>
        <label>Until (empty means now)<input name="to" type="datetime-local" value={to ?? ''} /></label>
        <button>Show</button>
      </form>
      {results.length === LOG_LIMIT && <p class="notice warn">Showing the latest {LOG_LIMIT}. Choose a shorter time or one driver to see the rest.</p>}
      {results.length > 0 ? (
        <div class="card"><Some first={50} items={results.map((e) => (
          <div class="entry">
            <p class={events[e.event]?.[0]}>{events[e.event]?.[1] ?? e.event}</p>
            {!driver && <p><a href={`/admin/drivers/${e.id}`}>{e.name} ({e.vehicle_number})</a></p>}
            <p class="soft">{when(e.at)}</p>
          </div>
        ))} /></div>
      ) : <p class="notice">Nothing in this time.</p>}
    </Shell>,
  )
})

const load = async (c: Ctx, s: Settings) =>
  c.env.DB.prepare(`SELECT ${columns} FROM drivers WHERE ${visible} AND id = ?`).bind(oldestPaid(Date.now(), s), oldestPaid(Date.now(), s), cutoff(Date.now(), s), c.req.param('id') ?? '').first<AdminDriver>()

admin.get('/drivers/:id', async (c) => {
  const s = await getSettings(c.env.DB)
  const d = await load(c, s)
  if (!d) return c.text('Driver not found', 404)
  const payments = (await c.env.DB.prepare('SELECT * FROM payments WHERE driver_id = ? ORDER BY id DESC').bind(d.id).all<Payment>()).results
  const history = (await c.env.DB.prepare('SELECT * FROM admin_log WHERE driver_id = ? ORDER BY id DESC LIMIT 50').bind(d.id).all<Log>()).results
  const taps = await callTaps(c, Date.now(), d.id)
  const latest = payments.find((p) => !p.cancelled_at)
  const act = `/admin/drivers/${d.id}`
  return c.html(
    <Shell c={c} tab="drivers">
      <div class="card">
        <Summary d={d} />
        <dl class="facts"><dt>NIC</dt><dd>{d.nic}</dd><dt>Model</dt><dd>{d.model}</dd><dt>Colour</dt><dd><Colour name={d.colour} /></dd><dt>Call taps today</dt><dd>{taps.today}</dd><dt>Call taps this month</dt><dd>{taps.month}</dd></dl>
        <CallButton phone={d.phone} label="Call" kind="outline" />
        <p><a href={`/admin/activity?driver=${d.id}&from=${addDays(today(), -7)}T00:00`}>On and off log</a></p>
      </div>
      {d.blocked_reason !== null && <p class="notice bad">Blocked: {d.blocked_reason}</p>}
      {d.status === 'pending' ? (
        <>
          <form class="card" method="post" action={`${act}/approve`}>
            <label>Registration fee received (Rs.)<input name="amount" type="number" min="0" max="100000" required value={s.registrationFee} /></label>
            <label>Months included<input name="months" type="number" min="1" max="24" required value={s.includedMonths} /></label>
            <BankReference />
            <button>Approve</button>
          </form>
          <form method="post" action={`${act}/reject`} onsubmit="return confirm('Reject and delete this registration?')"><button class="stop">Reject</button></form>
        </>
      ) : (
        <>
          <form method="post" action={`${act}/login-link`}><button class={d.phone_verified_at === null ? 'go' : 'outline'}>Send login on WhatsApp</button></form>
          <form class="card" method="post" action={`${act}/pay`}>
            {/* Sent back so a double tap cannot record two payments. */}
            <input type="hidden" name="before" value={d.paid_until ?? ''} />
            <label>Amount received (Rs.)<input id="amount" name="amount" type="number" min="0" max="100000" required value={s.monthlyFee} /></label>
            <label>Paid for
              <select id="months" name="months">{[...Array(24).keys()].map((n) => <option value={n + 1}>{months(n + 1)}, until {day(addMonths(payFrom(d.paid_until, s), n + 1))}</option>)}</select>
            </label>
            <p id="price" class="soft" role="status"></p>
            <BankReference />
            <button>Save payment</button>
            {/* The amount suggests the months. Once you choose the months yourself, your choice stays. */}
            <script>{raw(`{const fee=${s.monthlyFee},amount=document.getElementById('amount'),months=document.getElementById('months');let chosen=false;
const show=()=>{const n=+months.value,normal=fee*n,off=normal-amount.value,rs=v=>'Rs. '+v.toLocaleString('en-US');
document.getElementById('price').textContent='Normal price: '+rs(normal)+(off>0?'. Discount: '+rs(off):off<0?'. Extra: '+rs(-off):'')};
amount.addEventListener('input',()=>{if(!chosen&&fee)months.value=Math.min(24,Math.max(1,Math.floor(amount.value/fee)));show()});
months.addEventListener('change',()=>{chosen=true;show()});addEventListener('pageshow',show)}`)}</script>
          </form>
          {d.blocked_reason === null ? (
            <details class="card"><summary>Block this driver</summary>
              <form method="post" action={`${act}/block`}><label>Reason (the driver sees this)<input name="reason" maxlength={200} required /></label><button class="stop">Block</button></form>
            </details>
          ) : <form method="post" action={`${act}/unblock`}><button class="outline">Unblock</button></form>}
        </>
      )}
      <details class="card"><summary>Edit details</summary>
        <form method="post" action={`${act}/edit`}>
          <label>Name<input name="name" maxlength={60} required value={d.name} /></label>
          <label>NIC<input name="nic" maxlength={14} required value={d.nic} /></label>
          <label>Phone (changing it logs the driver out; send a new link)<input name="phone" type="tel" required value={d.phone} /></label>
          <VehicleFields lang="en" form={{ vehicle_type: d.vehicle_type, vehicle_number: d.vehicle_number, model: d.model, colour: d.colour }} models={await getModels(c.env.DB)} />
          <button>Save</button>
        </form>
      </details>
      {d.status === 'approved' && (
        <>
          <details class="card" open><summary>Payments ({payments.length})</summary>
            {payments.length === 0 && <p class="soft">None yet.</p>}
            <Some first={5} items={payments.map((p) => (
              <PaymentLine p={p}>
                {p === latest && (
                  <details><summary>Cancel this payment</summary>
                    <form method="post" action={`${act}/payments/${p.id}/cancel`}><label>Why?<input name="note" maxlength={200} required /></label><button class="stop">Cancel payment</button></form>
                  </details>
                )}
              </PaymentLine>
            ))} />
          </details>
          <details class="card"><summary>History ({history.length})</summary>
            <Some first={5} items={history.map((h) => <div class="entry"><p>{h.action}{h.reason && `: ${h.reason}`}</p><p class="soft">{when(h.at)}</p></div>)} />
          </details>
          <details class="card"><summary>Driver has left</summary>
            <p>Deletes the name, NIC, phone and vehicle number for good. Payment amounts stay in your totals.</p>
            <form method="post" action={`${act}/remove`} onsubmit="return confirm('Delete this driver’s personal details? This cannot be undone.')"><button class="stop">Delete details</button></form>
          </details>
        </>
      )}
    </Shell>,
  )
})

const back = (c: Ctx, m: string) => c.redirect(`/admin/drivers/${c.req.param('id')}?m=${m}`, 303)

// The payment row is written only if the driver is still in the state the admin saw; the update then applies only if it was written.
async function recordPayment(c: Ctx, kind: 'registration' | 'monthly', amount: number, before: string | null, from: string, count: number, reference: string | null) {
  const id = c.req.param('id') ?? ''
  const status = kind === 'registration' ? 'pending' : 'approved'
  const now = Date.now()
  const match = `id = ? AND status = ? AND paid_until IS ? AND ${visible}`
  const result = await c.env.DB.batch([
    c.env.DB.prepare(`INSERT INTO payments (driver_id, kind, amount, months, paid_at, recorded_by, reference, paid_until_before) SELECT id, ?, ?, ?, ?, ?, ?, paid_until FROM drivers WHERE ${match}`)
      .bind(kind, amount, count, now, STAFF, reference, id, status, before),
    c.env.DB.prepare(
      `UPDATE drivers SET status = 'approved', paid_until = ?, approved_by = COALESCE(approved_by, ?), approved_at = COALESCE(approved_at, ?) WHERE ${match}`,
    ).bind(addMonths(from, count), STAFF, now, id, status, before),
  ]).catch((e: unknown) => {
    if (String(e).includes('payments.reference')) return 'used' as const
    throw e
  })
  if (result === 'used') return 'used'
  return result[0]?.meta.changes ? (kind === 'registration' ? 'approved' : 'paid') : 'stale'
}
// Same slip typed as "ab 123" or "AB-123" must match.
const bankReference = (v: string | undefined) => (v ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 40) || null
const BankReference = () => (
  <>
    <label>Bank reference number (empty for cash)<input name="reference" maxlength={60} autocomplete="off" /></label>
    <p class="soft">Bank transfer? First check that the money is in your account. A slip photo can be fake.</p>
  </>
)

admin.post('/drivers/:id/approve', async (c) => {
  const f = await formOf(c)
  const amount = whole(f.amount, 0, 100_000)
  const months = whole(f.months, 1, 24)
  if (amount === null || months === null) return back(c, 'bad')
  return back(c, await recordPayment(c, 'registration', amount, null, today(), months, bankReference(f.reference)))
})

// Shown once: only hashes are stored, so pressing the button again makes a new link and the old one stops working.
admin.post('/drivers/:id/login-link', async (c) => {
  const d = await load(c, await getSettings(c.env.DB))
  if (!d || d.status !== 'approved') return back(c, 'stale')
  const token = randomToken()
  const code = newCode()
  await c.env.DB.batch([
    c.env.DB.prepare('INSERT OR REPLACE INTO login_links (driver_id, token_hash, code_hash, expires_at) VALUES (?, ?, ?, ?)')
      .bind(d.id, await sha256(token), await hashCode(d.phone, code, c.env.CODE_SECRET), Date.now() + 1440 * MINUTE),
    log(c, d.id, 'Login link created'),
  ])
  const { origin } = new URL(c.req.url)
  const link = `${origin === ADMIN_SITE ? SITE : origin}/login/${token}` // drivers log in on the main address
  const m = texts[isLang(d.lang) ? d.lang : 'si']
  const message = `${m.waHello} ${d.name},\n\n${m.waLink}\n${link}\n\n${m.waCode} ${code}\n\n${m.waWarn}`
  return c.html(
    <Shell c={c} tab="drivers">
      <h1>Login for {d.name}</h1>
      <a class="btn go" target="_blank" rel="noopener" href={`https://wa.me/94${d.phone.slice(1)}?text=${encodeURIComponent(message)}`}>Open WhatsApp {spaced(d.phone)}</a>
      <button class="outline" id="copy">Copy message</button>
      <script>{raw(`document.getElementById('copy').onclick=async e=>{const b=e.target,m=document.getElementById('message');
try{await navigator.clipboard.writeText(m.textContent);b.textContent='✓ Copied'}catch{m.closest('details').open=true;getSelection().selectAllChildren(m);b.textContent='Selected below: copy it'}}`)}</script>
      <p class="soft">Then press send in WhatsApp. The link works once, for 24 hours. Any earlier link has stopped working.</p>
      <details class="card"><summary>No WhatsApp? Scan with the driver’s phone</summary>
        <div style="max-width:280px;margin:0 auto">{raw(renderSVG(link))}</div>
      </details>
      <details class="card"><summary>See the message</summary><p id="message" style="white-space:pre-wrap;overflow-wrap:anywhere">{message}</p></details>
      <p><a href={`/admin/drivers/${d.id}`}>Back to driver</a></p>
    </Shell>,
  )
})

// Grace days already used are part of the paid month, so paying late never earns free days.
const payFrom = (before: string | null, s: Settings) => {
  const earliest = oldestPaid(Date.now(), s)
  return before === null ? today() : before > earliest ? before : earliest
}
admin.post('/drivers/:id/pay', async (c) => {
  const f = await formOf(c)
  const amount = whole(f.amount, 0, 100_000)
  const count = whole(f.months, 1, 24)
  if (amount === null || count === null || !/^(\d{4}-\d\d-\d\d)?$/.test(f.before ?? '')) return back(c, 'bad')
  const before = f.before || null
  const from = payFrom(before, await getSettings(c.env.DB))
  return back(c, await recordPayment(c, 'monthly', amount, before, from, count, bankReference(f.reference)))
})

// Only the latest payment can be cancelled, so going back to the earlier date is always right.
admin.post('/drivers/:id/payments/:payment/cancel', async (c) => {
  const id = c.req.param('id')
  const payment = c.req.param('payment')
  const note = ((await formOf(c)).note ?? '').trim()
  if (!note) return back(c, 'bad')
  const latest = 'id = (SELECT MAX(id) FROM payments WHERE driver_id = ? AND cancelled_at IS NULL) AND id = ?'
  const [, done] = await c.env.DB.batch([
    c.env.DB.prepare(`UPDATE drivers SET paid_until = (SELECT paid_until_before FROM payments WHERE ${latest}) WHERE id = ? AND EXISTS (SELECT 1 FROM payments WHERE ${latest})`)
      .bind(id, payment, id, id, payment),
    c.env.DB.prepare(`UPDATE payments SET cancelled_at = ?, cancelled_by = ?, cancelled_note = ? WHERE ${latest}`).bind(Date.now(), STAFF, note.slice(0, 200), id, payment),
  ])
  return back(c, done?.meta.changes ? 'cancelled' : 'stale')
})

admin.post('/drivers/:id/block', async (c) => {
  const id = c.req.param('id')
  const reason = ((await formOf(c)).reason ?? '').trim().slice(0, 200)
  if (!reason) return back(c, 'bad')
  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE drivers SET blocked_reason = ?, waiting_since = NULL, last_confirmed_at = NULL WHERE id = ? AND status = 'approved'").bind(reason, id),
    log(c, id, 'Blocked', reason),
  ])
  return back(c, 'blocked')
})
admin.post('/drivers/:id/unblock', async (c) => {
  const id = c.req.param('id')
  await c.env.DB.batch([c.env.DB.prepare(`UPDATE drivers SET blocked_reason = NULL WHERE id = ? AND ${visible}`).bind(id), log(c, id, 'Unblocked')])
  return back(c, 'unblocked')
})

admin.post('/drivers/:id/edit', async (c) => {
  const id = c.req.param('id')
  const r = parseRegistration({ ...(await formOf(c)), consent: 'yes' })
  if (r.error) return back(c, 'bad')
  const v = r.value
  const old = await c.env.DB.prepare('SELECT phone FROM drivers WHERE id = ?').bind(id).first<string>('phone')
  const { meta } = await c.env.DB.prepare(
    `UPDATE OR IGNORE drivers SET name = ?, nic = ?, phone = ?, vehicle_type = ?, vehicle_number = ?, model = ?, colour = ? WHERE id = ? AND ${visible}`,
  ).bind(v.name, v.nic, v.phone, v.type, v.number, v.model, v.colour, id).run()
  if (!meta.changes) return back(c, 'taken')
  await c.env.DB.batch([
    log(c, id, 'Details edited'),
    // Whoever holds the old number must not stay logged in.
    ...(old !== v.phone ? ['sessions', 'login_links'].map((table) => c.env.DB.prepare(`DELETE FROM ${table} WHERE driver_id = ?`).bind(id)) : []),
  ])
  return back(c, 'saved')
})

// Deletes the NIC and lets the driver register again. Never touches approved drivers.
admin.post('/drivers/:id/reject', async (c) => {
  await c.env.DB.prepare("DELETE FROM drivers WHERE id = ? AND status = 'pending'").bind(c.req.param('id')).run()
  return c.redirect('/admin/new?m=rejected', 303)
})

admin.post('/drivers/:id/remove', async (c) => {
  const id = c.req.param('id')
  await c.env.DB.batch([
    c.env.DB.prepare(
      `UPDATE drivers SET name = 'Left', nic = '', phone = 'left-' || id, vehicle_number = 'left-' || id, model = '', blocked_reason = 'Left', waiting_since = NULL, last_confirmed_at = NULL
       WHERE id = ? AND status = 'approved'`,
    ).bind(id),
    c.env.DB.prepare('DELETE FROM sessions WHERE driver_id = ?').bind(id),
    c.env.DB.prepare('DELETE FROM login_links WHERE driver_id = ?').bind(id),
    c.env.DB.prepare('DELETE FROM push_subscriptions WHERE driver_id = ?').bind(id),
    c.env.DB.prepare('DELETE FROM call_taps WHERE driver_id = ?').bind(id),
    c.env.DB.prepare('DELETE FROM driver_events WHERE driver_id = ?').bind(id),
    log(c, id, 'Personal details deleted'),
  ])
  return c.redirect('/admin?m=removed', 303)
})

// null marks a wrong value; then nothing is saved.
async function saveSettings(c: Ctx, page: string, values: Record<string, string | number | null>) {
  if (Object.values(values).includes(null)) return c.redirect(`${page}?m=bad`, 303)
  const set = c.env.DB.prepare('INSERT INTO settings VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value')
  await c.env.DB.batch(Object.entries(values).map(([k, v]) => set.bind(k, String(v))))
  return c.redirect(`${page}?m=saved`, 303)
}

admin.get('/settings', async (c) => {
  const s = await getSettings(c.env.DB)
  return c.html(
    <Shell c={c} tab="settings">
      <h1>Settings</h1>
      <button id="install" hidden>Install admin on this phone</button>
      <script>{raw(`addEventListener('beforeinstallprompt',e=>{e.preventDefault();const b=document.getElementById('install');b.hidden=false;b.onclick=()=>{b.hidden=true;e.prompt()}})`)}</script>
      <a class="btn outline" href="/admin/settings/timers">Timers for each vehicle</a>
      <a class="btn outline" href="/admin/poster">QR poster</a>
      <a class="btn outline" href="/admin/demo">Practice driver page</a>
      <form class="card" method="post" action="/admin/settings">
        <label>Registration fee (Rs.)<input name="registration" type="number" min="0" max="100000" required value={s.registrationFee} /></label>
        <label>Months included with registration<input name="months" type="number" min="1" max="24" required value={s.includedMonths} /></label>
        <label>Monthly fee (Rs.)<input name="monthly" type="number" min="0" max="100000" required value={s.monthlyFee} /></label>
        <label>Grace days for late monthly payment (0-30)<input name="paygrace" type="number" min="0" max="30" required value={s.payGraceDays} /></label>
        <label>Office phone (shown to unpaid or blocked drivers)<input name="office" type="tel" maxlength={15} value={s.officePhone} /></label>
        <label>Customer phone (printed on the poster)<input name="poster" type="tel" maxlength={15} required value={spaced(s.posterPhone)} /></label>
        <button>Save</button>
      </form>
      <form method="post" action="/admin/logout"><button class="quiet">Log out of admin</button></form>
    </Shell>,
  )
})
admin.post('/settings', async (c) => {
  const f: Form = await formOf(c)
  const office = (f.office ?? '').replace(/[\s-]/g, '')
  const values = {
    registration_fee: whole(f.registration, 0, 100_000),
    included_months: whole(f.months, 1, 24), monthly_fee: whole(f.monthly, 0, 100_000), pay_grace_days: whole(f.paygrace, 0, 30), office_phone: /^(\+?\d{9,12})?$/.test(office) ? office : null,
    poster_phone: cleanPhone(f.poster ?? ''),
  }
  return saveSettings(c, '/admin/settings', values)
})

admin.get('/settings/timers', async (c) => {
  const { timers } = await getSettings(c.env.DB)
  return c.html(
    <Shell c={c} tab="settings">
      <h1>Timers for each vehicle</h1>
      <p>After the first time, the driver is asked “Still available?”. If they do not answer within the grace period, they leave the list.</p>
      <p class="notice warn">Changes apply immediately, also to drivers who are available now.</p>
      <form method="post" action="/admin/settings/timers">
        {vehicleTypes.map((v) => (
          <fieldset class="card timer">
            <legend><span><Vehicle type={v} /></span>{texts.en[v]}</legend>
            <label>Ask after (10-180 min)<input name={`ask_${v}`} type="number" min="10" max="180" required value={timers[v].ask} /></label>
            <label>Grace period (5-30 min)<input name={`grace_${v}`} type="number" min="5" max="30" required value={timers[v].grace} /></label>
          </fieldset>
        ))}
        <button>Save</button>
      </form>
      <a class="btn quiet" href="/admin/settings">Back to settings</a>
    </Shell>,
  )
})
admin.post('/settings/timers', async (c) => {
  const f: Form = await formOf(c)
  return saveSettings(c, '/admin/settings/timers', Object.fromEntries(vehicleTypes.flatMap((v) =>
    [[`ask_minutes_${v}`, whole(f[`ask_${v}`], 10, 180)], [`grace_minutes_${v}`, whole(f[`grace_${v}`], 5, 30)]])))
})

// For showing and teaching drivers. The same page they get, with a made-up driver; it never writes anything.
admin.get('/demo', async (c) => {
  const s = await getSettings(c.env.DB)
  const show = c.req.query('s')
  const state = show === 'on' || show === 'grace' ? show : 'off'
  const { ask, grace } = s.timers.three_wheeler
  const total = (state === 'grace' ? grace : ask) * MINUTE
  const paidUntil = addDays(today(), show === 'unpaid' ? -s.payGraceDays - 1 : 20)
  return c.html(<DriverHome demo lang={c.var.lang} plate="DEMO-1234" type="three_wheeler" state={state} left={total} total={total}
    waited={state === 'grace' || c.req.query('kept') ? ask * MINUTE : 0} paidUntil={paidUntil} payBy={paidUntil} fee={s.monthlyFee}
    payment={show === 'unpaid' ? 'unpaid' : 'ok'} office={s.officePhone} posterPhone={s.posterPhone} calls={12} script="" />)
})

// The QR always holds https://go.karots.lk/v, never the website's own address. See "One permanent QR code" in PLAN.md.
admin.get('/poster', async (c) =>
  c.html(
    <Shell c={c} tab="settings">
      <p class="notice warn">Before printing, scan this with your own phone. It must open the customer page.</p>
      <Poster lang="en" phone={(await getSettings(c.env.DB)).posterPhone} />
    </Shell>,
  ))
