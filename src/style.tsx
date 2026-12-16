import type { VehicleType } from './lib'

// 3D vehicle pictures: Fluent Emoji by Microsoft, MIT licence (assets/vehicles/LICENSE-fluent-emoji).
export const Vehicle = (p: { type: VehicleType; label?: string }) => <img class="vehicle" src={`/img/${p.type}.webp`} alt={p.label ?? ''} />

const swatches: Record<string, string> = { white: '#fff', black: '#1b1b1d', silver: '#c5cacf', grey: '#888f95', gray: '#888f95', red: '#d8321f', blue: '#2464c4', green: '#1f8f4e', yellow: '#f7b500' }
// A dot of the real colour beside what the driver typed. No dot for colours we do not know.
export const Colour = ({ name }: { name: string }) => {
  const paint = swatches[name.toLowerCase().split(/[^a-z]+/).find((w) => w in swatches) ?? '']
  return <span class="colour">{paint && <i style={`background:${paint}`}></i>}{name}</span>
}

const dark = `color-scheme:dark;--bg:#0e1114;--card:#191d22;--tint:#252b32;--ink:#f2f4f6;--soft:#a6afba;--line:#2d343c;--head:#191d22;--go:#128647;--gotext:#58cf8c;--stop:#ff8a7f;--warn:#3b300d;--bad:#3f1915;--badtext:#ffb9b0;--shadow:none;--strong:#f2f4f6;--onstrong:#16191d`

// Runs before the page is painted, so a saved choice never flashes the other theme.
export const themeScript = `try{const t=localStorage.theme;if(t)document.documentElement.dataset.theme=t}catch{}
function toggleTheme(){const d=document.documentElement,now=d.dataset.theme||(matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light');
d.dataset.theme=now==='dark'?'light':'dark';try{localStorage.theme=d.dataset.theme}catch{}}`

export const css = `
@font-face{font-family:Stand;src:url(/fonts/latin-2.woff2) format("woff2");font-weight:100 900;font-display:swap;unicode-range:U+0000-00FF,U+2013-2014,U+2018-201D,U+2026}
@font-face{font-family:Stand;src:url(/fonts/sinhala-2.woff2) format("woff2");font-weight:100 900;font-display:swap;unicode-range:U+0964-0965,U+0D81-0DF4,U+200C-200D,U+25CC}
@font-face{font-family:Stand;src:url(/fonts/tamil-2.woff2) format("woff2");font-weight:100 900;font-display:swap;unicode-range:U+0B82-0BFA,U+200C-200D,U+20B9,U+25CC}
:root{color-scheme:light;--brand:#ffc81f;--onbrand:#16191d;--bg:#f1f3f6;--card:#fff;--tint:#f1f3f6;--ink:#16191d;--soft:#59626d;--line:#e2e6eb;--head:#ffc81f;--go:#0b7f41;--gotext:#0b7a3c;--stop:#bb281b;--warn:#fff0c2;--bad:#fde8e5;--badtext:#8a1d12;--shadow:0 1px 2px rgb(22 25 29/.06),0 6px 18px rgb(22 25 29/.06);--strong:#16191d;--onstrong:#fff}
@media(prefers-color-scheme:dark){:root:not([data-theme=light]){${dark}}}
:root[data-theme=dark]{${dark}}
@media(prefers-reduced-motion:no-preference){@view-transition{navigation:auto}::view-transition-group(root){animation-duration:.15s}}
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent;touch-action:manipulation}[hidden]{display:none!important}
body{margin:0;background:var(--bg);color:var(--ink);font:500 1.15rem/1.5 Stand,system-ui,sans-serif}
main{max-width:34rem;margin:0 auto;padding:1rem 1rem 3rem}main.wide{max-width:64rem}
h1{font-size:1.6rem;line-height:1.3;font-weight:700;margin:1rem 0}h2{font-size:1.25rem;line-height:1.3;font-weight:700;margin:2rem 0 .75rem}
p{margin:.75rem 0}a{color:inherit;text-underline-offset:.2em}.soft{color:var(--soft)}.center{text-align:center}.number{white-space:nowrap}
img.vehicle{display:block;width:100%;height:100%;object-fit:contain}
:focus-visible{outline:3px solid #3b82f6;outline-offset:2px}

.top{background:var(--head);color:var(--ink);padding-bottom:.25rem}:root:not([data-theme=dark]) .top{color:inherit}
header{display:flex;align-items:center;gap:.5rem;max-width:64rem;margin:0 auto;padding:.6rem 1rem;min-height:4rem}
header>a{flex:1;font-weight:700;font-size:1.3rem;line-height:1.1;text-decoration:none}
.langs{display:flex;background:rgb(255 255 255/.45);border-radius:999px;padding:.2rem}:root[data-theme=dark] .langs{background:var(--tint)}
.langs a{display:grid;place-items:center;min-width:2.6rem;min-height:2.6rem;border-radius:999px;font-size:1rem;text-decoration:none}.langs a:not([aria-current]){font-family:system-ui,sans-serif;font-size:.9rem}
.langs a[aria-current]{background:var(--card);font-weight:700}
.theme{width:2.9rem;min-height:2.9rem;margin:0;padding:0;border-radius:999px;background:none;color:inherit;flex:none}.theme svg{width:1.5rem;height:1.5rem}

.card{background:var(--card);border-radius:20px;box-shadow:var(--shadow);padding:1rem;margin:0 0 1rem}.card>:first-child{margin-top:0}.card>:last-child{margin-bottom:0}
.hero{background:var(--head);border-radius:0 0 28px 28px;padding:0 1rem;margin-bottom:4.5rem}.hero .types{position:relative;bottom:-3.5rem;max-width:34rem;margin:-2.5rem auto 0}
.types{display:grid;grid-template-columns:repeat(3,1fr);gap:.25rem;padding:.5rem}
.types a{display:flex;flex-direction:column;align-items:center;justify-content:flex-start;gap:.3rem;padding:.6rem .1rem;border-radius:14px;font-size:min(1rem,4.2vw);white-space:nowrap;line-height:1.2;text-align:center;text-decoration:none}
.types span{width:3.5rem;height:2.75rem}.types svg{display:block;height:100%;margin:auto}@media(min-width:34rem){.types{grid-template-columns:repeat(6,1fr)}}.types a[aria-current]{background:var(--brand);color:var(--onbrand);font-weight:700}
.heading{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:.25rem 1rem;margin:0 0 .75rem}.heading h1{margin:0}
.pill{display:inline-flex;align-items:center;min-height:2.75rem;padding:.3rem 1rem;border-radius:999px;background:var(--card);box-shadow:var(--shadow);font-weight:700;text-decoration:none}
#list{display:grid;gap:1rem;grid-template-columns:repeat(auto-fill,minmax(min(100%,19rem),1fr))}#list .card{margin:0;display:flex;flex-direction:column}
.ride{display:flex;gap:1rem;align-items:flex-start;flex:1}.ride .photo{flex:none;width:6rem;height:6rem;padding:.6rem;border-radius:16px;background:var(--tint)}/* One line each, so every card has the same shape. */
.ride p{margin:.15rem 0;font-size:1.05rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.ride .plate{margin-bottom:.15rem}.ride .btn{margin-bottom:0}.ride>div{min-width:0}
.plate{display:inline-block;background:var(--brand);color:var(--onbrand);border:2px solid var(--onbrand);border-radius:7px;padding:.05em .45em;font-weight:700;font-size:1.5rem;line-height:1.25;letter-spacing:.03em;white-space:nowrap}
.plate.small{font-size:1.05rem;border-width:1.5px;border-radius:5px}
.colour{display:inline-flex;align-items:center;gap:.35rem}.colour i{width:.95rem;height:.95rem;border-radius:50%;border:1px solid var(--soft)}

.btn,button{display:flex;align-items:center;justify-content:center;gap:.6rem;width:100%;min-height:3.6rem;padding:.6rem 1rem;border:2px solid transparent;border-radius:16px;background:var(--strong);color:var(--onstrong);font:700 1.3rem/1.2 Stand,system-ui,sans-serif;text-align:center;text-decoration:none;cursor:pointer;margin:1rem 0}
.btn:active,button:active{transform:scale(.985)}.go{background:var(--go);color:#fff}button:disabled{background:var(--line);color:var(--soft);cursor:not-allowed;transform:none}.outline{background:var(--card);color:var(--ink);border-color:var(--line)}.stop{background:var(--card);color:var(--stop);border-color:currentColor}
.quiet{background:none;color:var(--soft);font-weight:500;font-size:1.1rem;text-decoration:underline;min-height:2.75rem}.btn svg{width:1.5rem;height:1.5rem;flex:none}

label{display:block;font-weight:700;margin:1.1rem 0}
input,select{display:block;width:100%;min-height:3.4rem;margin-top:.35rem;padding:.5rem .9rem;font:500 1.2rem/1.3 Stand,system-ui,sans-serif;color:var(--ink);background:var(--card);border:1.5px solid #828b96;border-radius:12px}
input::placeholder{color:var(--soft)}.check{display:flex;gap:.8rem;font-weight:500;line-height:1.35}.check input{width:1.75rem;min-height:1.75rem;margin:0;flex:none;accent-color:var(--go)}
.notice{background:var(--card);border-radius:16px;padding:1rem;margin:0 0 1rem}.notice.warn{background:var(--warn)}.notice.bad{background:var(--bad);color:var(--badtext)}

dialog{width:min(26rem,calc(100% - 2rem));padding:1.5rem;border:0;border-radius:24px;background:var(--card);color:var(--ink);text-align:center}dialog::backdrop{background:rgb(0 0 0/.55)}dialog img{border-radius:16px}dialog h2{margin:.75rem 0}dialog button{margin:.75rem 0 0}

.sign{display:flex;flex-direction:column;align-items:center;border-radius:28px;padding:1.5rem 1.25rem;margin-bottom:1rem;text-align:center;background:var(--card);box-shadow:var(--shadow)}
.sign .photo{width:7.5rem;height:6rem;margin-bottom:.75rem}.sign h1{font-size:2.3rem;line-height:1.1;margin:1rem 0 .25rem}.sign p{margin:.4rem 0 0}.sign time{font-size:3.5rem;line-height:1.05;font-weight:700;font-variant-numeric:tabular-nums}
.bar{width:100%;height:.6rem;margin-top:1rem;border-radius:9px;background:rgb(0 0 0/.2);overflow:hidden}.bar i{display:block;height:100%;border-radius:9px;background:currentColor}
.sign.on{background:var(--go);color:#fff}.sign.grace{background:var(--brand);color:var(--onbrand)}.sign.grace .plate{background:#fff}
.main-button{min-height:6rem;border-radius:24px;font-size:1.8rem}
.facts{display:grid;grid-template-columns:1fr auto;gap:.6rem 1rem;margin:0}.facts dt{color:var(--soft)}.facts dd{margin:0;font-weight:700;text-align:right}
.parade{display:flex;align-items:center;justify-content:center;gap:.6rem;margin:2.5rem 0 2rem}.parade span{flex:1;max-width:5rem;height:3.5rem}`

const theme = <button type="button" class="theme" onclick="toggleTheme()" aria-label="Dark or light"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2" /><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor" /></svg></button>
export const ThemeButton = () => theme
