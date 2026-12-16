export const vehicleTypes = ['three_wheeler', 'motorbike', 'car', 'van', 'lorry'] as const
export const colours = ['White', 'Black', 'Silver', 'Grey', 'Red', 'Blue', 'Green', 'Yellow'] // suggestions only; shown as typed
export type VehicleType = (typeof vehicleTypes)[number]
// The customer list, also for a logged-in driver. Plain / takes them to /driver.
export const LIST = '/?type=all'
export const SITE = 'https://drive.karots.lk' // also in package.json; see "Moving to your own domain" in DEPLOY.md
// Admin has its own address: on the main one, phones think it belongs to the driver app and refuse to install it.
export const ADMIN_SITE = 'https://callhire-admin.karots.lk'
export const MINUTE = 60_000

const has = <T extends string>(list: readonly T[], v: string): v is T => (list as readonly string[]).includes(v)

// Starter suggestions, until real drivers fill the list.
const commonModels: Record<VehicleType, string[]> = {
  three_wheeler: 'Bajaj RE 2-Stroke|Bajaj RE 4-Stroke|Bajaj RE 205|Bajaj Maxima|TVS King|Piaggio Ape|Mahindra Alfa'.split('|'),
  motorbike: 'Bajaj CT100|Bajaj Platina|Bajaj Discover 100|Bajaj Discover 125|Bajaj Discover 150|Bajaj Pulsar 135|Bajaj Pulsar 150|Bajaj Pulsar 180|Bajaj Pulsar NS200|Bajaj Avenger|Hero Splendor|Hero HF Deluxe|Hero Passion|Hero Glamour|Hero Hunk|Hero Pleasure|Hero Dash|Hero Maestro|Honda Dio|Honda Activa|Honda Shine|Honda Hornet|Honda CD 125|Honda CB 125|Honda Super Cub|TVS Apache|TVS Metro|TVS Star City|TVS XL 100|TVS Ntorq|TVS Wego|TVS Jupiter|TVS Scooty Pep|Yamaha FZ|Yamaha Fazer|Yamaha R15|Yamaha MT-15|Yamaha Ray ZR|Yamaha Fascino|Yamaha Saluto|Suzuki Gixxer|Suzuki Access|Suzuki GN 125|Demak|Ranomoto'.split('|'),
  car: 'Suzuki Alto|Suzuki WagonR|Suzuki Celerio|Suzuki Swift|Suzuki Spacia|Suzuki Hustler|Maruti 800|Suzuki Zen|Toyota Aqua|Toyota Prius|Toyota Vitz|Toyota Axio|Toyota Allion|Toyota Premio|Toyota Corolla|Toyota Passo|Toyota Yaris|Honda Fit|Honda Grace|Honda Vezel|Honda Civic|Honda Insight|Nissan Leaf|Nissan Sunny|Nissan March|Nissan Tiida|Nissan Dayz|Daihatsu Mira|Mitsubishi Lancer|Mazda Familia|Micro Panda|Perodua Axia|Perodua Viva|Perodua Bezza|Kia Picanto|Hyundai Eon|Hyundai Grand i10|Tata Nano|Tata Indica|Renault Kwid'.split('|'),
  van: 'Toyota HiAce|Toyota TownAce|Toyota LiteAce|Toyota Noah|Toyota KDH|Nissan Caravan|Nissan Vanette|Nissan NV200|Nissan Clipper|Suzuki Every|Suzuki Omni|Maruti Eeco|Daihatsu Hijet|Mitsubishi Delica|Mazda Bongo'.split('|'),
  lorry: 'Tata Ace (Dimo Batta)|Tata Super Ace|Tata LPT 709|Tata LPT 1615|Mahindra Bolero|Mahindra Maxximo|Ashok Leyland Dost|Isuzu Elf|Mitsubishi Canter|Toyota Dyna|Toyota ToyoAce|Nissan Atlas|Mazda Titan|Hino Dutro|JAC|Foton|Eicher'.split('|'),
}
export type Models = Record<VehicleType, string[]>
// Approved drivers only, so nobody can put words on the public form by registering.
export async function getModels(db: D1Database): Promise<Models> {
  const { results } = await db.prepare("SELECT DISTINCT vehicle_type, model FROM drivers WHERE status = 'approved' AND model != ''").all<{ vehicle_type: VehicleType; model: string }>()
  return Object.fromEntries(vehicleTypes.map((type) => {
    const all = [...commonModels[type], ...results.filter((r) => r.vehicle_type === type).map((r) => r.model)]
    return [type, [...new Map(all.reverse().map((m) => [m.toLowerCase(), m])).values()].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))]
  })) as Models
}

export const isVehicleType = (v: string): v is VehicleType => has(vehicleTypes, v)

export function cleanPhone(raw: string) {
  const phone = raw.replace(/\D/g, '').replace(/^(?:0094|94)(?=\d{9}$)/, '0')
  return /^07\d{8}$/.test(phone) ? phone : null
}

// "WP CAB-1234", "cab 1234" and "CAB1234" all become "CAB-1234", so one vehicle cannot register twice.
export function cleanVehicleNumber(raw: string) {
  const v = raw.toUpperCase().replace(/[\s-]/g, '').replace(/^(?:WP|CP|SP|NP|EP|NW|NC|UP|SG)(?=[A-Z]{2,3}\d{4}$)/, '')
  const m = /^([A-Z]{2,3}|\d{1,3})(\d{4})$/.exec(v)
  return m ? `${m[1]}-${m[2]}` : null
}

export type Form = Record<string, string>

export function parseRegistration(f: Form) {
  const name = (f.name ?? '').trim()
  const nic = (f.nic ?? '').replace(/\s/g, '').toUpperCase()
  const phone = cleanPhone(f.phone ?? '')
  const type = f.vehicle_type ?? ''
  const number = cleanVehicleNumber(f.vehicle_number ?? '')
  const model = (f.model ?? '').trim().replace(/\s+/g, ' ')
  const colour = (f.colour ?? '').trim().replace(/\s+/g, ' ')
  if (!name || name.length > 60) return { error: 'bad_name' } as const
  if (!/^(\d{9}[VX]|\d{12})$/.test(nic)) return { error: 'bad_nic' } as const
  if (!phone) return { error: 'bad_phone' } as const
  if (!isVehicleType(type)) return { error: 'bad_vehicle_type' } as const
  if (!number) return { error: 'bad_vehicle_number' } as const
  if (!model || model.length > 40) return { error: 'bad_model' } as const
  if (!colour || colour.length > 30) return { error: 'bad_colour' } as const
  if (f.consent !== 'yes') return { error: 'bad_consent' } as const
  return { value: { name, nic, phone, type, number, model, colour } } as const
}

const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('')
const unhex = (s: string) => Uint8Array.from(s.match(/../g) ?? [], (x) => parseInt(x, 16))
export const randomToken = () => hex(crypto.getRandomValues(new Uint8Array(32)))
export const sha256 = async (s: string) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))

// Six digits are guessable under any hash, so the protection is a secret key kept outside the database.
const codeKey = (secret: string) =>
  crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify'])
export const newCode = () => String(crypto.getRandomValues(new Uint32Array(1))[0]! % 1_000_000).padStart(6, '0')
export const hashCode = async (phone: string, code: string, secret: string) =>
  hex(await crypto.subtle.sign('HMAC', await codeKey(secret), new TextEncoder().encode(`${phone}:${code}`)))
export const checkCode = async (phone: string, code: string, mac: string, secret: string) =>
  crypto.subtle.verify('HMAC', await codeKey(secret), unhex(mac), new TextEncoder().encode(`${phone}:${code}`))

const defaults = { ask_minutes: '30', grace_minutes: '10', registration_fee: '2500', monthly_fee: '500', included_months: '2', pay_grace_days: '3', office_phone: '', poster_phone: '0769626396' }
export type Timer = { ask: number; grace: number }
export type Settings = { timers: Record<VehicleType, Timer>; registrationFee: number; monthlyFee: number; includedMonths: number; payGraceDays: number; officePhone: string; posterPhone: string }
export async function getSettings(db: D1Database): Promise<Settings> {
  const { results } = await db.prepare('SELECT key, value FROM settings').all<{ key: string; value: string }>()
  const saved: Record<string, string> = Object.fromEntries(results.map((r) => [r.key, r.value]))
  const s: typeof defaults = { ...defaults, ...saved }
  // Each vehicle type has its own timers, such as ask_minutes_van. Until one is saved, it uses the shared ask_minutes.
  const timers = Object.fromEntries(vehicleTypes.map((v) =>
    [v, { ask: Number(saved[`ask_minutes_${v}`] ?? s.ask_minutes), grace: Number(saved[`grace_minutes_${v}`] ?? s.grace_minutes) }])) as Settings['timers']
  return {
    timers, registrationFee: Number(s.registration_fee),
    monthlyFee: Number(s.monthly_fee), includedMonths: Number(s.included_months), payGraceDays: Number(s.pay_grace_days), officePhone: s.office_phone, posterPhone: s.poster_phone,
  }
}

// One moment for each vehicle type, as JSON. Bind it to the "?" in MOMENT, which picks the one for the driver's vehicle.
const moments = (now: number, s: Settings, minutes: (t: Timer) => number) =>
  JSON.stringify(Object.fromEntries(vehicleTypes.map((v) => [v, now - minutes(s.timers[v]) * MINUTE])))
export const MOMENT = "json_extract(?, '$.' || vehicle_type)"
// Drivers confirmed after cutoff are still listed; those confirmed before askCutoff are asked "Still available?".
export const cutoff = (now: number, s: Settings) => moments(now, s, (t) => t.ask + t.grace)
export const askCutoff = (now: number, s: Settings) => moments(now, s, (t) => t.ask)

// Sri Lanka is UTC+5:30 all year.
const COLOMBO = 330 * MINUTE
export const today = (now = Date.now()) => new Date(now + COLOMBO).toISOString().slice(0, 10)
export const colomboHour = (now: number) => new Date(now + COLOMBO).getUTCHours()
export const monthStart = (now: number) => Date.parse(`${today(now).slice(0, 7)}-01T00:00:00+05:30`)
export const addDays = (date: string, days: number) => new Date(Date.parse(date) + days * 1440 * MINUTE).toISOString().slice(0, 10)
// 31 January + 1 month = 28 February, never 3 March.
export function addMonths(date: string, months: number) {
  const [y = 0, m = 0, d = 0] = date.split('-').map(Number)
  const lastDay = new Date(Date.UTC(y, m + months, 0)).getUTCDate()
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, lastDay))).toISOString().slice(0, 10)
}

// A driver paid up to this day or later is still allowed: late payers get a few grace days.
export const oldestPaid = (now: number, s: { payGraceDays: number }) => addDays(today(now), -s.payGraceDays)

// Use with oldestPaid() bound to the one "?". Every place that lists or switches on a driver must use this.
export const ALLOWED = "status = 'approved' AND blocked_reason IS NULL AND paid_until >= ?"
