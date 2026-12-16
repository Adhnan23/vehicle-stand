// Makes assets/poster-3.png and assets/poster-3.pdf (A5). Run again only if the design changes, and raise the number:
// phones keep the old file for a year. Needs Chromium. Never change the QR address; see PLAN.md.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
const data = (path, type) => `data:${type};base64,${readFileSync(path).toString('base64')}`
const font = (file, range) => `@font-face{font-family:Stand;src:url(${data(`assets/fonts/${file}`, 'font/woff2')});font-weight:100 900;unicode-range:${range}}`
const html = `<!doctype html><meta charset="utf-8"><style>
${font('latin.woff2', 'U+0000-00FF')}${font('sinhala.woff2', 'U+0D81-0DF4,U+200C-200D')}${font('tamil.woff2', 'U+0B82-0BFA')}
@page{size:148mm 210mm;margin:0}*{box-sizing:border-box;margin:0}
body{width:148mm;height:209.5mm;background:#ffc81f;color:#16191d;font:700 8.2mm/1.3 Stand;text-align:center;padding:6mm;print-color-adjust:exact;-webkit-print-color-adjust:exact}
main{height:100%;border:1.6mm solid #16191d;border-radius:8mm;padding:7mm 5mm;display:flex;flex-direction:column;align-items:center;justify-content:space-between}
.qr{width:80mm;background:#fff;border-radius:5mm;overflow:hidden;font-size:0}.qr svg{width:100%;height:auto}.scan{font-size:4.7mm;font-weight:600;line-height:1.35}.name{font-size:11mm;line-height:1.1}
.row{display:flex;gap:4mm;align-items:end;justify-content:center}.row img{height:11mm}</style>
<main><div>වාහනයක් අවශ්‍යද?<br>வாகனம் வேண்டுமா?<br>Need a vehicle?</div>
<div class="qr">${readFileSync('assets/sticker-qr.svg', 'utf8')}</div>
<div class="scan">ස්කෑන් කර රියදුරෙකු අමතන්න<br>ஸ்கேன் செய்து ஓட்டுநரை அழைக்கவும்<br>Scan and call a driver</div>
<div><div class="name">CallHire</div><div class="scan">go.karots.lk/v</div></div>
<div class="row">${['three_wheeler', 'motorbike', 'car', 'van', 'lorry'].map((v) => `<img src="${data(`assets/vehicles/${v}.webp`, 'image/webp')}">`).join('')}</div></main>`
const dir = mkdtempSync(join(tmpdir(), 'poster-'))
writeFileSync(join(dir, 'p.html'), html)
const run = (...a) => execFileSync('chromium', ['--headless', '--disable-gpu', '--hide-scrollbars', '--virtual-time-budget=3000', ...a, `file://${dir}/p.html`], { stdio: 'ignore' })
run('--no-pdf-header-footer', `--print-to-pdf=${resolve('assets/poster-3.pdf')}`)
run('--window-size=559,792', '--force-device-scale-factor=2.5', `--screenshot=${resolve('assets/poster-3.png')}`)

// The picture shown when the link is shared, and the app icons
const icon = readFileSync('assets/icon.svg', 'utf8')
writeFileSync(join(dir, 'p.html'), `<!doctype html><meta charset="utf-8"><style>${font('latin.woff2', 'U+0000-00FF')}
*{margin:0}body{width:1200px;height:630px;background:#ffc81f;color:#16191d;display:flex;align-items:center;font:700 135px/1 Stand}svg{width:470px;margin:0 0 0 30px}small{display:block;font-size:50px;line-height:1.2;margin-top:24px}</style>
${icon}<div>CallHire<small>Need a vehicle?<br>Call a driver directly.</small></div>`)
run('--window-size=1200,630', `--screenshot=${resolve('assets/share-2.png')}`)
const png = (svg, size, file) => { writeFileSync(join(dir, 'i.svg'), svg); execFileSync('rsvg-convert', ['-w', size, join(dir, 'i.svg'), '-o', `assets/${file}`]) }
png(icon, 192, 'icon-192.png')
png(icon, 512, 'icon-512.png')
png(icon.replace(/#ffc81f|#16191d/g, (c) => (c === '#ffc81f' ? '#16191d' : '#ffc81f')).replace(/#fff"/g, '#16191d"'), 512, 'icon-admin.png')
