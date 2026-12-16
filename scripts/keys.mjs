// Prints new secrets. Local: bun run keys >> .dev.vars   Production: see DEPLOY.md
// Changing VAPID_PRIVATE_JWK later disconnects every driver's notifications.
const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign'])
const { kty, crv, x, y, d } = await crypto.subtle.exportKey('jwk', pair.privateKey)
console.log(`VAPID_PRIVATE_JWK='${JSON.stringify({ kty, crv, x, y, d })}'`)
console.log(`CODE_SECRET=${Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('hex')}`)
