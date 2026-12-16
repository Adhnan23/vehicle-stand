import { raw } from 'hono/html'
import type { Child } from 'hono/jsx'
import { Colour, css, themeScript, ThemeButton, Vehicle } from './style'
import { langNames, texts, type Lang } from './i18n'
import { colours, vehicleTypes, type Form, type Models, type VehicleType, LIST, SITE } from './lib'

const phoneIcon = raw('<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6.600 10.800a15 15 0 0 0 6.600 6.600l2.200-2.200a1 1 0 0 1 1-.25 11.400 11.400 0 0 0 3.600.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.500a1 1 0 0 1 1 1 11.400 11.400 0 0 0 .57 3.600 1 1 0 0 1-.25 1z"/></svg>')
// 077 123 4567 is easier to read and repeat than 0771234567
export const spaced = (phone: string) => phone.replace(/^(\d{3})(\d{3})(\d{4})$/, '$1 $2 $3')
export const CallButton = (p: { phone: string; label: string; id?: number; kind?: string }) => (
  <a class={`btn ${p.kind ?? 'go'}`} href={`tel:${p.phone}`} data-id={p.id}>{phoneIcon}<span>{p.label} <span class="number">{spaced(p.phone)}</span></span></a>
)

export const Page = (p: { lang: Lang; title: string; manifest?: string; icon?: string; children: Child }) => (
  <>
    {raw('<!doctype html>')}
    <html lang={p.lang}>
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{p.title}</title>
        <meta name="theme-color" content="#ffc81f" media="(prefers-color-scheme: light)" />
        <meta name="theme-color" content="#191d22" media="(prefers-color-scheme: dark)" />
        {/* The pages show drivers' phone numbers, so keep them out of search engines. */}
        <meta name="robots" content="noindex" />
        <meta property="og:title" content={p.title} />
        <meta property="og:description" content={texts[p.lang].share} />
        <meta property="og:image" content={`${SITE}/files/share-2.png`} />
        <link rel="icon" href="/icon-192.png" />
        {p.manifest && <><link rel="manifest" href={p.manifest} /><link rel="apple-touch-icon" href={p.icon ?? '/icon-192.png'} /></>}
        <script>{raw(themeScript)}</script>
        <style>{raw(css)}</style>
      </head>
      <body>{p.children}</body>
    </html>
  </>
)

// The admin's practice copy of the driver page
export const DEMO = '/admin/demo'

const Layout = (p: { lang: Lang; path: string; wide?: boolean; hero?: Child; children: Child }) => (
  <Page lang={p.lang} title={texts[p.lang].app} manifest={p.path === DEMO ? '/admin/manifest.webmanifest' : p.path === '/' ? '/customer.webmanifest' : '/manifest.webmanifest'}>
    <div class="top">
      <header>
        <a href={LIST}>{texts[p.lang].app}</a>
        <nav class="langs">
          {(Object.keys(langNames) as Lang[]).map((l) => (
            <a href={`/lang/${l}?to=${p.path === '/' ? LIST : p.path}`} lang={l} aria-current={l === p.lang ? 'true' : undefined} aria-label={langNames[l]}>{{ si: 'සිං', ta: 'தமி', en: 'EN' }[l]}</a>
          ))}
        </nav>
        <ThemeButton />
      </header>
    </div>
    {p.hero}
    <main class={p.wide ? 'wide' : undefined}>{p.children}</main>
  </Page>
)

export const LanguagePicker = ({ path }: { path: string }) => (
  <Page lang="si" title={texts.en.app} manifest={path === '/' ? '/customer.webmanifest' : '/manifest.webmanifest'}>
    <main>
      <div class="parade">{vehicleTypes.map((v) => <span><Vehicle type={v} /></span>)}</div>
      {(Object.keys(langNames) as Lang[]).map((l) => <a class="btn outline" href={`/lang/${l}?to=${path}`} lang={l}>{langNames[l]}</a>)}
    </main>
  </Page>
)

export type Listed = { id: number; name: string; phone: string; vehicle_type: VehicleType; vehicle_number: string; model: string; colour: string; waiting_since: number }

export const Passenger = (p: { lang: Lang; drivers: Listed[]; type?: VehicleType; now: number }) => {
  const t = texts[p.lang]
  return (
    <Layout lang={p.lang} path="/" wide hero={<div class="hero"><div class="types card">
        <a href={LIST} aria-current={p.type ? undefined : 'true'}><span><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M5 3h4a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zm10 0h4a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM5 13h4a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2zm10 0h4a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2z" /></svg></span>{t.all}</a>
        {vehicleTypes.map((v) => <a href={`/?type=${v}`} aria-current={v === p.type ? 'true' : undefined}><span><Vehicle type={v} /></span>{t[v]}</a>)}
      </div></div>}>
      <div class="heading"><h1>{t.availableNow}</h1></div>
      <div id="list">
        {p.drivers.length === 0 && <p class="notice">{t.none}</p>}
        {p.drivers.map((d) => (
          <article class="card">
            <div class="ride">
              <div class="photo"><Vehicle type={d.vehicle_type} label={t[d.vehicle_type]} /></div>
              <div>
                <span class="plate">{d.vehicle_number}</span>
                <p>{d.model}</p>
                <p><Colour name={d.colour} /></p>
                <p class="soft">{d.name}</p>
                <p class="soft">{t.waiting} {Math.floor((p.now - d.waiting_since) / 60000)} {t.min}</p>
              </div>
            </div>
            <CallButton phone={d.phone} label={t.call} id={d.id} />
          </article>
        ))}
      </div>
      <p class="center soft">{t.fareNote}</p>
      <SendLink lang={p.lang} />
      <button id="install" class="outline" hidden>{t.install}</button>
      <p class="center"><a href="/driver">{t.areDriver}</a></p>
      <InstallPopup lang={p.lang} customer ios />
      <script>{raw(`
async function refresh(){if(document.hidden)return;try{const r=await fetch(location.href);if(!r.ok)return;
const n=new DOMParser().parseFromString(await r.text(),'text/html').getElementById('list');if(n)document.getElementById('list').replaceWith(n)}catch{}}
document.addEventListener('click',e=>{const a=e.target.closest('a[data-id]');if(a)navigator.sendBeacon('/called/'+a.dataset.id)});
setInterval(refresh,30000);document.addEventListener('visibilitychange',refresh)`)}</script>
    </Layout>
  )
}

const ErrorBox = ({ text }: { text?: string }) => (text ? <p class="notice bad" role="alert">{text}</p> : null)

// Asks customers and drivers to install the app. Browsers only send beforeinstallprompt when it is not installed yet.
// iPhones have no install button, so they get the steps. Drivers see them only before login: the installed app needs the code, which the link uses up.
const InstallPopup = (p: { lang: Lang; customer?: boolean; quiet?: boolean; ios?: boolean }) => {
  const t = texts[p.lang]
  return (
    <>
      <dialog id="install-popup" aria-labelledby="install-title">
        <img src="/icon-192.png" alt="" width="72" height="72" />
        <h2 id="install-title">{t.install}</h2>
        <p id="install-why">{p.customer ? t.installCustomer : t.installWhy}</p>
        <button id="install-yes" class="go">{t.install}</button>
        <form method="dialog"><button class="quiet">{t.later}</button></form>
      </dialog>
      <script>{raw(`(()=>{const get=id=>document.getElementById(id),popup=get('install-popup'),yes=get('install-yes');
// Closing it keeps it away for a day. Never over a field someone is typing in.
const show=()=>{try{if(${!p.quiet}&&!popup.open&&!(Date.now()<localStorage.installLater)&&!document.activeElement.matches('input'))popup.showModal()}catch{}};
popup.addEventListener('close',()=>{try{localStorage.installLater=Date.now()+864e5}catch{}});
addEventListener('beforeinstallprompt',e=>{e.preventDefault();const button=get('install');if(button)button.hidden=false;
const ask=()=>{if(button)button.hidden=true;if(popup.open)popup.close();e.prompt()};yes.onclick=ask;if(button)button.onclick=ask;show()});
if(${!!p.ios}&&/iPhone|iPad/.test(navigator.userAgent)&&!navigator.standalone){get('install-why').textContent=${JSON.stringify(p.customer ? t.iosSteps : t.iosHint)};yes.hidden=true;show()}})()`)}</script>
    </>
  )
}

// Opens WhatsApp with the message ready; the person picks who gets it. Uses the permanent address, like the stickers.
const SendLink = ({ lang, id }: { lang: Lang; id?: string }) => (
  <a id={id} class="btn outline" href={`https://wa.me/?text=${encodeURIComponent(`${texts[lang].share}\nhttps://go.karots.lk/v`)}`} target="_blank" rel="noopener">{texts[lang].sendWhatsApp}</a>
)

export const Login = (p: { lang: Lang; office: string; error?: keyof typeof texts.en; phone?: string }) => {
  const t = texts[p.lang]
  return (
    <Layout lang={p.lang} path="/driver">
      <h1>{t.login}</h1>
      <ErrorBox text={p.error && t[p.error]} />
      <p class="notice warn">{t.openLink}</p>
      <form class="card" method="post" action="/login">
        <p>{t.haveCode}</p>
        <label>{t.phone}<input name="phone" type="tel" autocomplete="tel" required value={p.phone} /></label>
        <label>{t.code}<input name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength={6} required /></label>
        <button>{t.login}</button>
      </form>
      <p>{t.noLink}</p>
      {p.office && <CallButton phone={p.office} label={t.callOffice} kind="outline" />}
      <a class="btn outline" href="/register">{t.newDriver}</a>
      <InstallPopup lang={p.lang} ios />
    </Layout>
  )
}

// WhatsApp opens links by itself to make previews, so opening must not use the link up. Only this form does;
// it submits itself on a real phone, and the button is there if it does not.
export const OpenLink = ({ lang }: { lang: Lang }) => (
  <Layout lang={lang} path="/driver">
    <h1>{texts[lang].loginNow}</h1>
    <form id="go" method="post"><button class="go main-button">{texts[lang].login}</button></form>
    <script>{raw("document.getElementById('go').submit()")}</script>
  </Layout>
)

// Shared by the driver's registration form and the admin edit form.
export const VehicleFields = (p: { lang: Lang; form: Form; models: Models }) => {
  const t = texts[p.lang]
  const f = p.form
  return (
    <>
      <label>{t.vehicleType}
        <select id="type" name="vehicle_type" required><option value=""></option>
          {vehicleTypes.map((v) => <option value={v} selected={f.vehicle_type === v}>{t[v]}</option>)}</select></label>
      <label>{t.vehicleNumber}<input name="vehicle_number" placeholder="ABC-1234" maxlength={14} autocomplete="off" required value={f.vehicle_number} /></label>
      <label>{t.model}<input name="model" list="models" maxlength={40} autocomplete="off" required value={f.model} /></label>
      <datalist id="models"></datalist>
      <label>{t.colour}<input name="colour" list="colours" maxlength={30} autocomplete="off" required value={f.colour} /></label>
      <datalist id="colours">{colours.map((c) => <option value={c}></option>)}</datalist>
      <script>{raw(`(()=>{const models=${JSON.stringify(p.models).replace(/</g, '\\u003c')},type=document.getElementById('type'),list=document.getElementById('models');
const fill=()=>list.replaceChildren(...(models[type.value]||[]).map(m=>{const o=document.createElement('option');o.value=m;return o}));
// A model that belongs to another vehicle type must not stay behind when the type changes.
const model=document.querySelector('[name=model]'),has=(k)=>(models[k]||[]).some(m=>m.toLowerCase()===model.value.trim().toLowerCase());
type.addEventListener('change',()=>{fill();if(!has(type.value)&&Object.keys(models).some(has))model.value=''});
addEventListener('pageshow',fill);fill()})()`)}</script>
    </>
  )
}

export const Register = (p: { models: Models; lang: Lang; error?: keyof typeof texts.en; form?: Form }) => {
  const t = texts[p.lang]
  const f = p.form ?? {}
  return (
    <Layout lang={p.lang} path="/register">
      <h1>{t.register}</h1>
      <ErrorBox text={p.error && t[p.error]} />
      <form class="card" method="post" action="/register">
        <label>{t.name}<input name="name" autocomplete="name" maxlength={60} required value={f.name} /></label>
        <label>{t.nic}<input name="nic" maxlength={14} required value={f.nic} /></label>
        <label>{t.phone}<input name="phone" type="tel" autocomplete="tel" placeholder="0771234567" required value={f.phone} /></label>
        <VehicleFields lang={p.lang} form={f} models={p.models} />
        <label class="check"><input name="consent" type="checkbox" value="yes" required checked={f.consent === 'yes'} /><span>{t.consent}</span></label>
        <button>{t.register}</button>
      </form>
      <p><a href="/driver">{t.haveAccount}</a></p>
    </Layout>
  )
}

const Logout = ({ lang }: { lang: Lang }) => <form method="post" action="/logout" onsubmit="return confirm(this.dataset.ask)" data-ask={texts[lang].logoutAsk}><button class="quiet">{texts[lang].logout}</button></form>

export const Pending = ({ lang, phone }: { lang: Lang; phone: string }) => (
  <Layout lang={lang} path="/driver">
    <div class="card"><h1>{texts[lang].pendingTitle}</h1><p>{texts[lang].pendingText}</p><p><strong>{spaced(phone)}</strong></p></div>
    <InstallPopup lang={lang} />
  </Layout>
)

// Writes the number from Settings on the poster, then offers it as a picture and as a one-page A5 PDF holding that picture.
const posterScript = `(async()=>{
const img=document.getElementById('poster'),canvas=document.createElement('canvas'),g=canvas.getContext('2d');
await Promise.all([img.decode(),document.fonts.load('700 90px Stand','0')]);
canvas.width=img.naturalWidth;canvas.height=img.naturalHeight;g.drawImage(img,0,0);
g.font='700 89.8px Stand';g.fillStyle='#ffc81f';g.textAlign='center';g.fillText(img.dataset.phone,747,1825);
const blob=(type)=>new Promise(r=>canvas.toBlob(r,type,.95)),offer=(id,b)=>{const a=document.getElementById(id);a.href=URL.createObjectURL(b);a.hidden=false;return a.href};
const jpeg=await blob('image/jpeg'),draw='q 419.53 0 0 595.28 0 0 cm /I Do Q',parts=['%PDF-1.4\\n'],at=[];let size=parts[0].length;
const add=(...p)=>{for(const x of p){parts.push(x);size+=x.size??x.length}};
[['<</Type/Catalog/Pages 2 0 R>>'],['<</Type/Pages/Kids[3 0 R]/Count 1>>'],['<</Type/Page/Parent 2 0 R/MediaBox[0 0 419.53 595.28]/Resources<</XObject<</I 4 0 R>>>>/Contents 5 0 R>>'],
['<</Type/XObject/Subtype/Image/Width '+canvas.width+'/Height '+canvas.height+'/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length '+jpeg.size+'>>stream\\n',jpeg,'\\nendstream'],
['<</Length '+draw.length+'>>stream\\n'+draw+'\\nendstream']].forEach((o,i)=>{at.push(size);add(i+1+' 0 obj\\n',...o,'\\nendobj\\n')});
const xref=size;add('xref\\n0 6\\n0000000000 65535 f \\n'+at.map(n=>String(n).padStart(10,'0')+' 00000 n \\n').join('')+'trailer<</Size 6/Root 1 0 R>>\\nstartxref\\n'+xref+'\\n%%EOF');
offer('save-pdf',new Blob(parts,{type:'application/pdf'}));const png=await blob('image/png');img.src=offer('save-image',png);
// Sends the picture itself through the phone's share menu. Where files cannot be shared, the button stays a WhatsApp link.
const send=document.getElementById('send-poster'),share={files:[new File([png],'callhire-qr.png',{type:'image/png'})],text:new URL(send.href).searchParams.get('text')};
if(navigator.canShare&&navigator.canShare(share))send.onclick=e=>{e.preventDefault();navigator.share(share).catch(()=>{})}})()`

// The one customer QR, the same for every driver. Files are made by scripts/poster.mjs.
export const Poster = ({ lang, phone }: { lang: Lang; phone: string }) => (
  <>
    <img id="poster" src="/files/poster-6.png" data-phone={spaced(phone)} alt={`go.karots.lk, ${spaced(phone)}`} width="1398" height="1980" style="display:block;width:100%;height:auto;border-radius:20px" />
    <SendLink lang={lang} id="send-poster" />
    <a id="save-image" class="btn" download="callhire-qr.png" hidden>{texts[lang].saveImage}</a>
    <a id="save-pdf" class="btn outline" download="callhire-qr.pdf" hidden>{texts[lang].savePdf}</a>
    <script>{raw(posterScript)}</script>
  </>
)
export const QrPage = ({ lang, phone }: { lang: Lang; phone: string }) => (
  <Layout lang={lang} path="/driver/qr">
    <h1>{texts[lang].qrTitle}</h1>
    <p>{texts[lang].qrText}</p>
    <Poster lang={lang} phone={phone} />
    <a class="btn quiet" href="/driver">{texts[lang].back}</a>
  </Layout>
)

// Workers has no Sinhala dates and would print English.
const siMonths = ['ජනවාරි', 'පෙබරවාරි', 'මාර්තු', 'අප්‍රේල්', 'මැයි', 'ජූනි', 'ජූලි', 'අගෝස්තු', 'සැප්තැම්බර්', 'ඔක්තෝබර්', 'නොවැම්බර්', 'දෙසැම්බර්']
const day = (date: string, lang: Lang) => lang === 'si'
  ? `${date.slice(0, 4)} ${siMonths[Number(date.slice(5, 7)) - 1]} ${Number(date.slice(8))}`
  : new Date(date).toLocaleDateString(lang === 'ta' ? 'ta-LK' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

export const ErrorPage = ({ lang, status, admin }: { lang: Lang; status: 404 | 500; admin: boolean }) => {
  const t = texts[lang]
  const [title, text] = status === 404 ? [t.notFound, t.notFoundText] : [t.broken, t.brokenText]
  return (
    <Layout lang={lang} path="/">
      <div class="sign">
        <div class="photo"><Vehicle type="three_wheeler" /></div>
        <span class="plate">{status}</span>
        <h1>{title}</h1>
        <p>{text}</p>
      </div>
      {admin ? <a class="btn" href="/admin">Open admin</a> : <a class="btn" href={LIST}>{t.seeVehicles}</a>}
    </Layout>
  )
}

// Blocked by the office
export const Stopped = (p: { lang: Lang; reason: string; office: string }) => (
  <Layout lang={p.lang} path="/driver">
    <h1>{texts[p.lang].blockedTitle}</h1>
    <p class="notice bad">{p.reason}</p>
    {p.office && <CallButton phone={p.office} label={texts[p.lang].callOffice} />}
    <Logout lang={p.lang} />
  </Layout>
)

export type State = 'off' | 'on' | 'grace'
// left: milliseconds until the state next changes on its own
export const DriverHome = (p: { lang: Lang; state: State; left: number; total: number; type: VehicleType; waited: number; plate: string; paidUntil: string; fee: number; payment: 'ok' | 'soon' | 'late' | 'unpaid'; payBy: string; office: string; posterPhone: string; calls: number; script: string; demo?: boolean }) => {
  const t = texts[p.lang]
  // Practice buttons only reload the practice page, so they can never change a real driver.
  const On = ({ children }: { children: Child }) => p.demo
    ? <form method="get" action={DEMO}><input type="hidden" name="s" value="on" />{p.state !== 'off' && <input type="hidden" name="kept" value="1" />}{children}</form>
    : <form method="post" action="/driver/on">{children}</form>
  const qr = p.demo ? '/admin/poster' : `/driver/qr?l=${p.lang}&p=${p.posterPhone}`
  return (
    <Layout lang={p.lang} path={p.demo ? DEMO : '/driver'}>
      {/* Status on top, one main button below. The colour fills the screen so it can be read from the dashboard. */}
      <div class={`sign ${p.state}`} role="status">
        <div class="photo"><Vehicle type={p.type} /></div>
        <span class="plate">{p.plate}</span>
        <h1>{t[p.state]}</h1>
        {p.state !== 'off' && <><time id="left"></time><div class="bar"><i id="bar"></i></div></>}
        {p.payment !== 'unpaid' && <p>{{ off: t.offHint, on: t.onHint, grace: t.graceHint }[p.state]}</p>}
      </div>
      {(p.payment === 'soon' || p.payment === 'late') && <p class={p.payment === 'late' ? 'notice bad' : 'notice warn'} role="alert">{t[p.payment]} <strong>{day(p.payBy, p.lang)}. Rs. {p.fee}</strong></p>}
      {p.payment === 'unpaid' && <p class="notice bad" role="alert"><strong>{t.dueTitle}: Rs. {p.fee}</strong><br />{t.dueText}</p>}
      {p.state === 'off' && <On><button class="go main-button" disabled={p.payment === 'unpaid'}>{t.goOn}</button></On>}
      {p.payment === 'unpaid' && p.office && <CallButton phone={p.office} label={t.callOffice} kind="outline" />}
      {p.state === 'grace' && <On><button class="go main-button">{t.renew}</button></On>}
      {p.state !== 'off' && (
        <>
          <form method={p.demo ? 'get' : 'post'} action={p.demo ? DEMO : '/driver/off'}><button class={p.state === 'on' ? 'stop main-button' : 'stop'}>{t.turnOff}</button></form>
          {p.state === 'on' && <On><button class="quiet">{t.renew}</button></On>}
          <script>{raw(`
const end=Date.now()+${Math.max(0, Math.ceil(p.left))},el=document.getElementById('left');
function tick(){const s=Math.ceil((end-Date.now())/1000);if(s<0){clearInterval(timer);location.reload();return}
document.getElementById('bar').style.width=Math.min(100,s*1e5/${p.total})+'%';
el.textContent=Math.floor(s/60)+':'+String(s%60).padStart(2,'0')}
const timer=setInterval(tick,1000);tick()`)}</script>
        </>
      )}
      <a class="btn outline" href={qr}>{t.qrTitle}</a>
      <SendLink lang={p.lang} />
      {/* Loaded quietly, so the QR opens at once even on a slow connection. */}
      <link rel="prefetch" href={qr} />
      <link rel="prefetch" as="image" href="/files/poster-6.png" />
      <button id="install" hidden>{t.install}</button>
      <button id="bell" class="outline" hidden>{t.bell}</button>
      <p id="ios" class="notice" hidden>{t.iosHint}</p>
      <p id="denied" class="notice bad" hidden>{t.denied}</p>
      <dl class="facts card">
        {p.state !== 'off' && <><dt>{t.waiting}</dt><dd>{Math.floor(p.waited / 60000)} {t.min}</dd></>}
        <dt>{t.callsMonth}</dt><dd>{p.calls}</dd>
        <dt>{t.nextPayment}</dt><dd>{day(p.paidUntil, p.lang)}<br />Rs. {p.fee}</dd>
      </dl>
      {p.demo ? (
        <div class="card" style="margin-top:1rem">
          <p><strong>Practice page.</strong> Made-up driver. Nothing here is saved or shown to customers.</p>
          <a class="btn outline" href={DEMO}>{t.off}</a>
          <a class="btn outline" href={`${DEMO}?s=on`}>{t.on}</a>
          <a class="btn outline" href={`${DEMO}?s=grace`}>{t.grace}</a>
          <a class="btn outline" href={`${DEMO}?s=unpaid`}>{t.dueTitle}</a>
          <a class="btn quiet" href="/admin/settings">Back to admin</a>
        </div>
      ) : (
        <>
          <Logout lang={p.lang} />
          {/* No popup in the grace period: nothing may cover "Still available". */}
          <InstallPopup lang={p.lang} quiet={p.state === 'grace'} />
          <script>{raw(p.script)}</script>
        </>
      )}
      <script>{raw(`addEventListener('pageshow',e=>{if(e.persisted)location.reload()})`)}</script>
    </Layout>
  )
}
