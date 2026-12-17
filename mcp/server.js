import { readFileSync } from 'node:fs'
import { createServer } from 'node:https'
import express from 'express'
import { z } from 'zod'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { installAuth } from './auth.js'
import { generate } from './image.js'

const app = express()
const issuer = new URL(process.env.ISSUER)
app.disable('x-powered-by')
if (!process.env.TLS_CERT) app.set('trust proxy', 1)
app.use((req, res, next) => {
  if (req.get('host') !== issuer.host) return res.sendStatus(403)
  next()
})
const authorize = installAuth(app)
const line = z.string().max(100).regex(/^[^\r\n]*$/).optional()
app.all('/mcp', authorize, express.json({ limit: '32kb' }), async (req, res) => {
  if (req.method !== 'POST') return res.set('Allow', 'POST').sendStatus(405)
  if (req.get('origin') && req.get('origin') !== issuer.origin) return res.sendStatus(403)
  const server = new McpServer({ name: 'oath-studio', version: '1.0.0' })
  server.registerTool('generate_meme', {
    title: '生成誓死效忠表情包',
    description: '用指定文字生成并返回 1236 × 1272 PNG 图片。省略参数保留模板文字，传空字符串隐藏对应行。每行最多 100 个字符。',
    inputSchema: {
      crossed: line.describe('划线文字，默认 AdsPower'),
      first: line.describe('下方第一行，默认人力资源'),
      second: line.describe('下方第二行，默认共享服务中心')
    },
    annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false }
  }, args => ({
    content: [{ type: 'image', mimeType: 'image/png', data: generate(args).toString('base64') }]
  }))
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })
  res.on('close', () => server.close())
  await server.connect(transport)
  await transport.handleRequest(req, res, req.body)
})
app.use((err, req, res, next) => {
  if (!res.headersSent) res.sendStatus(err.status || 500)
})
const listener = process.env.TLS_CERT ? createServer({
  cert: readFileSync(process.env.TLS_CERT),
  key: readFileSync(process.env.TLS_KEY)
}, app) : app
listener.listen(8767, process.env.BIND || '127.0.0.1')
