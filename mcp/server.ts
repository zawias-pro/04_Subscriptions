import express from 'express'
import type { Request, Response } from 'express'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { authenticateApiToken, InvalidApiTokenError } from './auth.ts'
import { registerTools } from './tools.ts'

if (!process.env.POCKETBASE_URL) throw new Error('POCKETBASE_URL is required')
const port = Number(process.env.PORT ?? '3000')
if (!Number.isInteger(port) || port <= 0) throw new Error('PORT must be a positive integer')
const version = process.env.APP_VERSION
if (!version) throw new Error('APP_VERSION is required')

const app = express()
app.disable('x-powered-by')
app.use(express.json({ limit: '1mb' }))

const bearerToken = (header: string | undefined): string => {
  if (!header) throw new InvalidApiTokenError('Brak tokenu API.')
  const match = /^Bearer\s+(\S+)$/i.exec(header.trim())
  if (!match) throw new InvalidApiTokenError('Nieprawidłowy token API.')
  return match[1]
}

app.get('/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok' })
})

app.post('/mcp', async (req: Request, res: Response) => {
  try {
    const token = bearerToken(req.header('authorization'))
    const context = await authenticateApiToken(token)
    const server = new McpServer({ name: '04-subscriptions', version })
    registerTools(server, context)
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    })
    res.on('close', () => {
      void transport.close()
      void server.close()
    })
    await server.connect(transport)
    await transport.handleRequest(req, res, req.body)
  } catch (error) {
    if (error instanceof InvalidApiTokenError) {
      if (!res.headersSent) {
        res.status(401).json({ jsonrpc: '2.0', error: { code: -32001, message: error.message }, id: null })
      }
      return
    }
    console.error('MCP request failed:', error instanceof Error ? error.message : error)
    if (!res.headersSent) {
      res.status(500).json({ jsonrpc: '2.0', error: { code: -32603, message: 'Internal error' }, id: null })
    }
  }
})

const methodNotAllowed = (_req: Request, res: Response) => {
  res.status(405).json({ jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed.' }, id: null })
}
app.get('/mcp', methodNotAllowed)
app.delete('/mcp', methodNotAllowed)

const server = app.listen(port, '0.0.0.0', () => {
  console.log(`04-subscriptions MCP listening on port ${port}`)
})

const shutdown = () => {
  server.close(() => process.exit(0))
}
process.on('SIGTERM', shutdown)
process.on('SIGINT', shutdown)
