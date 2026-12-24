// Verificação usada pelo Docker: a página responde pelo endereço público configurado e o banco também.
import { request } from 'node:http'
const r = request({ host: '127.0.0.1', port: process.env.BOLAO_PORT || 8787, path: '/api/overview', headers: { host: new URL(process.env.BOLAO_URL).host }, timeout: 4000 }, (x) => process.exit(x.statusCode === 200 ? 0 : 1))
r.on('timeout', () => r.destroy(Error('sem resposta')))
r.on('error', () => process.exit(1))
r.end()
