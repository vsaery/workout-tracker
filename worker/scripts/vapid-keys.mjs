// Prints a new VAPID key pair for Web Push (run once at setup).
// The public key goes in wrangler.jsonc and src/config.ts; the private key only into
// `wrangler secret put VAPID_PRIVATE_KEY` (never commit it).
const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const raw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
const b64url = (b) => Buffer.from(b).toString('base64url');
console.log(JSON.stringify({ publicKey: b64url(raw), privateKey: jwk.d }, null, 2));
