import { SITE } from './lib'
// Web push without a message body: the push only wakes the phone, and the service worker asks /driver/notice what to show.
// That avoids message encryption completely and keeps the text in the driver's language.
const b64url = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const unb64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
const text = (v: unknown) => b64url(new TextEncoder().encode(JSON.stringify(v)))

export function publicKey(env: Env) {
  const { x, y } = JSON.parse(env.VAPID_PRIVATE_JWK) as { x: string; y: string }
  return b64url(new Uint8Array([4, ...unb64url(x), ...unb64url(y)]))
}

// The endpoint comes from the driver's browser, so only accept the real push services.
export function isPushService(endpoint: unknown): endpoint is string {
  if (typeof endpoint !== 'string' || endpoint.length > 1000 || !URL.canParse(endpoint)) return false
  const u = new URL(endpoint)
  return u.protocol === 'https:' && !u.port &&
    (u.hostname === 'fcm.googleapis.com' || u.hostname === 'jmt17.google.com' /* Google's, used by Chromium test builds */ || /\.(push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)$/.test(u.hostname))
}

async function wake(env: Env, endpoint: string, ttl: number) {
  const key = await crypto.subtle.importKey('jwk', JSON.parse(env.VAPID_PRIVATE_JWK), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'])
  const unsigned = `${text({ typ: 'JWT', alg: 'ES256' })}.${text({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 3600, sub: SITE })}`
  const signature = b64url(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(unsigned)))
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { TTL: String(ttl), Urgency: 'high', Authorization: `vapid t=${unsigned}.${signature}, k=${publicKey(env)}` },
    signal: AbortSignal.timeout(10_000),
  })
  await res.body?.cancel()
  return res.status
}

export async function notify(env: Env, driverIds: number[], ttl: number) {
  if (!driverIds.length) return
  const { results } = await env.DB.prepare('SELECT endpoint FROM push_subscriptions WHERE driver_id IN (SELECT value FROM json_each(?))')
    .bind(JSON.stringify(driverIds)).all<{ endpoint: string }>()
  await Promise.all(results.map(async ({ endpoint }) => {
    try {
      const status = await wake(env, endpoint, ttl)
      if (status === 404 || status === 410) await env.DB.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').bind(endpoint).run()
      else if (status >= 300) console.error(JSON.stringify({ event: 'push_failed', status }))
    } catch (e) {
      console.error(JSON.stringify({ event: 'push_failed', error: String(e) }))
    }
  }))
}

export const serviceWorker = `
addEventListener('fetch',e=>{if(e.request.mode==='navigate')e.respondWith(fetch(e.request).catch(()=>new Response(offline,{headers:{'Content-Type':'text/html; charset=utf-8'}})))});
const offline='<!doctype html><meta name="viewport" content="width=device-width"><title>CallHire</title><body style="margin:0;min-height:100vh;display:grid;place-content:center;text-align:center;background:#ffc81f;color:#16191d;font:700 1.4rem/1.5 system-ui;padding:1rem"><p>අන්තර්ජාලය නැත<br>இணைய இணைப்பு இல்லை<br>No internet</p><button onclick="location.reload()" style="font:inherit;padding:1rem 2rem;border:0;border-radius:16px;background:#16191d;color:#fff">↻</button>';
addEventListener('install',()=>skipWaiting());addEventListener('activate',e=>e.waitUntil(clients.claim()));
addEventListener('push',e=>e.waitUntil((async()=>{
  let n={title:'CallHire',body:'තවමත් සූදානම්ද? / இன்னும் தயாரா? / Still available?'};
  try{const r=await fetch('/driver/notice');if(r.ok)n=await r.json()}catch{}
  await registration.showNotification(n.title,{body:n.body,icon:'/icon-192.png',tag:'stand',renotify:true,requireInteraction:true,vibrate:[300,150,300],actions:n.action?[{action:'renew',title:n.action}]:[]})})()));
addEventListener('notificationclick',e=>{e.notification.close();e.waitUntil((async()=>{
  if(e.action==='renew'){try{const r=await fetch('/driver/renew',{method:'POST'});if(r.status===204)return}catch{}}
  const open=(await clients.matchAll({type:'window'})).find(c=>new URL(c.url).pathname==='/driver');
  if(open){await open.focus();return open.navigate('/driver')}
  return clients.openWindow('/driver')})())})`

// Runs on the driver page: installs the worker, keeps the subscription fresh, shows the two setup buttons when useful.
export const driverPageScript = (key: string) => `
(async()=>{
  const bell=document.getElementById('bell'),install=document.getElementById('install'),ios=document.getElementById('ios');
  addEventListener('beforeinstallprompt',e=>{e.preventDefault();install.hidden=false;install.onclick=async()=>{install.hidden=true;await e.prompt()}});
  if(!('serviceWorker' in navigator))return;
  const reg=await navigator.serviceWorker.register('/sw.js');
  if(!('PushManager' in window)||!('Notification' in window)){if(/iPhone|iPad/.test(navigator.userAgent))ios.hidden=false;return}
  const key=Uint8Array.from(atob('${key}'.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
  async function subscribe(){
    await navigator.serviceWorker.ready;
    const s=await reg.pushManager.getSubscription()||await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});
    const r=await fetch('/driver/push',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({endpoint:s.endpoint})});
    if(!r.ok)throw new Error('not saved');bell.hidden=true}
  if(Notification.permission==='granted')subscribe().catch(()=>{bell.hidden=false});else bell.hidden=false;
  bell.onclick=async()=>{if(await Notification.requestPermission()==='granted')await subscribe().catch(()=>{});else document.getElementById('denied').hidden=false}
})()`
