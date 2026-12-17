import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import express from 'express'
import { rateLimit } from 'express-rate-limit'
import { createOAuthMetadata, mcpAuthRouter, getOAuthProtectedResourceMetadataUrl } from '@modelcontextprotocol/sdk/server/auth/router.js'
import { metadataHandler } from '@modelcontextprotocol/sdk/server/auth/handlers/metadata.js'
import { requireBearerAuth } from '@modelcontextprotocol/sdk/server/auth/middleware/bearerAuth.js'
import {
  InvalidClientMetadataError, InvalidGrantError, InvalidRequestError, InvalidScopeError,
  InvalidTargetError, InvalidTokenError, UnsupportedGrantTypeError
} from '@modelcontextprotocol/sdk/server/auth/errors.js'

const year = 365 * 24 * 60 * 60
const scope = 'meme:generate'
const random = () => randomBytes(32).toString('base64url')
const digest = value => createHash('sha256').update(value).digest()
const now = () => Math.floor(Date.now() / 1000)
const issuer = new URL(process.env.ISSUER)
const resource = new URL('/mcp', issuer)
const passwordHash = Buffer.from(readFileSync(process.env.LOGIN_HASH, 'utf8').trim(), 'hex')
if (passwordHash.length !== 32) throw Error('Invalid login configuration')

const db = new DatabaseSync(process.env.AUTH_DB)
db.exec(`
  CREATE TABLE IF NOT EXISTS clients (id TEXT PRIMARY KEY, info TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS tokens (hash BLOB PRIMARY KEY, client TEXT, resource TEXT, expires INTEGER);
`)

// Pending requests and single-use codes are short-lived and never written to disk.
const requests = new Map()
const codes = new Map()
function remember(store, data, seconds) {
  const key = random()
  store.set(key, data)
  setTimeout(() => store.delete(key), seconds * 1000).unref()
  return key
}

function checkResource(target) {
  if (target && target.href !== resource.href) throw new InvalidTargetError('Invalid resource')
}

function grant(client, code) {
  const entry = codes.get(code)
  if (!entry || entry.clientId !== client.client_id) throw new InvalidGrantError('Invalid code')
  return entry
}

const provider = {
  clientsStore: {
    getClient(id) {
      const row = db.prepare('SELECT info FROM clients WHERE id = ?').get(id)
      return row && JSON.parse(row.info)
    },
    registerClient(client) {
      if (!client.redirect_uris.length || client.redirect_uris.length > 10)
        throw new InvalidClientMetadataError('Invalid redirect URIs')
      for (const value of client.redirect_uris) {
        const url = new URL(value)
        const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
        if (url.hash || url.username || url.password ||
            !(url.protocol === 'https:' || (local && url.protocol === 'http:')))
          throw new InvalidClientMetadataError('Use HTTPS or loopback HTTP')
      }
      client.grant_types = ['authorization_code']
      client.scope = scope
      db.prepare('INSERT INTO clients VALUES (?, ?)').run(client.client_id, JSON.stringify(client))
      return client
    }
  },

  authorize(client, params, res) {
    checkResource(params.resource)
    if (params.scopes?.some(s => s !== scope)) throw new InvalidScopeError('Unknown scope')
    if (!/^[\w-]{43}$/.test(params.codeChallenge)) throw new InvalidRequestError('Invalid challenge')
    const ticket = remember(requests, { ...params, clientId: client.client_id }, 300)
    const destination = new URL(params.redirectUri).origin
    res.send(loginPage(ticket, destination))
  },

  challengeForAuthorizationCode(client, code) {
    return grant(client, code).codeChallenge
  },

  exchangeAuthorizationCode(client, code, _verifier, redirect, target) {
    const entry = grant(client, code)
    checkResource(target)
    if (redirect !== entry.redirectUri) throw new InvalidGrantError('Redirect URI mismatch')
    codes.delete(code)
    const token = random()
    db.prepare('DELETE FROM tokens WHERE expires <= ?').run(now())
    db.prepare('INSERT INTO tokens VALUES (?, ?, ?, ?)').run(digest(token), client.client_id, resource.href, now() + year)
    return { access_token: token, token_type: 'Bearer', expires_in: year, scope }
  },

  exchangeRefreshToken() {
    throw new UnsupportedGrantTypeError('Sign in again')
  },

  verifyAccessToken(token) {
    const row = db.prepare('SELECT client, expires FROM tokens WHERE hash = ? AND resource = ? AND expires > ?')
      .get(digest(token), resource.href, now())
    if (!row) throw new InvalidTokenError('Invalid or expired token')
    return { token, clientId: row.client, scopes: [scope], expiresAt: row.expires, resource }
  },

  revokeToken(client, { token }) {
    db.prepare('DELETE FROM tokens WHERE hash = ? AND client = ?').run(digest(token), client.client_id)
  }
}

function loginPage(ticket, destination, failed = false) {
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>表情包生成器 · MCP 授权</title>
<style>
body{background:#f5f6f9;color:#192336;font:16px/1.6 system-ui;margin:0}
main{margin:12vh auto;padding:30px;background:white;width:min(390px,76vw);border:1px solid #dce1eb;border-radius:18px}
h1{font-size:22px;margin:0}p{font-size:14px;color:#566278;overflow-wrap:anywhere}
input,button{box-sizing:border-box;border:1px solid #d4dae4;border-radius:9px;width:100%;padding:11px;font:inherit;margin-top:8px}
button{background:#355fee;color:white;cursor:pointer;border:0;margin-top:20px}button+button{margin-top:6px;background:white;color:#566278}
</style><main><h1>授权生成表情包</h1>
<p>授权后，<b>${destination}</b> 可向服务器提交文字并获取 PNG 图片。授权有效期为 365 天，到期后需重新登录。</p>
<form action="/consent" method="post">
<input type="hidden" name="ticket" value="${ticket}">
<label>登录口令<input name="password" type="password" autocomplete="current-password" required autofocus></label>
${failed ? '<p role="alert">口令错误，请重新输入。</p>' : ''}
<button name="decision" value="allow">登录并授权</button>
<button name="decision" value="deny" formnovalidate>取消</button>
</form></main></html>`
}

export function installAuth(app) {
  app.use((req, res, next) => {
    res.set({
      'Cache-Control': 'no-store',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
      'Referrer-Policy': 'same-origin',
      'X-Content-Type-Options': 'nosniff'
    })
    next()
  })
  app.post('/consent', rateLimit({ windowMs: 60000, limit: 10 }), express.urlencoded({ extended: false, limit: '2kb' }), (req, res) => {
    if (req.get('origin') !== issuer.origin) return res.sendStatus(403)
    const { ticket, password, decision } = req.body ?? {}
    const entry = requests.get(ticket)
    if (!entry) return res.status(400).send('授权请求已失效，请在客户端重新登录。')
    const callback = new URL(entry.redirectUri)
    if (decision === 'allow') {
      if (typeof password !== 'string' || !timingSafeEqual(digest(password), passwordHash))
        return res.status(401).send(loginPage(ticket, callback.origin, true))
      callback.searchParams.set('code', remember(codes, entry, 60))
    } else {
      callback.searchParams.set('error', 'access_denied')
    }
    requests.delete(ticket)
    if (entry.state) callback.searchParams.set('state', entry.state)
    callback.searchParams.set('iss', issuer.href)
    res.redirect(303, callback.href)
  })

  const options = {
    provider, issuerUrl: issuer, resourceServerUrl: resource, scopesSupported: [scope],
    clientRegistrationOptions: { clientSecretExpirySeconds: 0 }
  }
  // The SDK advertises refresh_token by default. Only publish the enabled grant.
  app.use('/.well-known/oauth-authorization-server', metadataHandler({
    ...createOAuthMetadata(options), grant_types_supported: ['authorization_code']
  }))
  app.use(mcpAuthRouter(options))
  return requireBearerAuth({
    verifier: provider, requiredScopes: [scope], expectedResource: resource,
    resourceMetadataUrl: getOAuthProtectedResourceMetadataUrl(resource)
  })
}
