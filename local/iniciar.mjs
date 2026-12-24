// Sistema com dados permanentes. Sem ajustes, só abre neste computador e guarda em dados-locais/.
// Na VPS (veja docs/INSTALAR-NA-VPS.md): BOLAO_URL é o endereço público, BOLAO_DADOS é a pasta dos dados
// e BOLAO_ESCUTA é o endereço de rede dentro do contêiner.
import { mkdirSync, existsSync, copyFileSync } from 'node:fs'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { raiz, abrirBanco, criarAmbiente, servir } from './servidor-local.mjs'

const porta = Number(process.env.BOLAO_PORT || 8787)
if (!Number.isInteger(porta) || porta < 1024 || porta > 65535) throw Error('Porta inválida')
const publico = process.env.BOLAO_URL ? new URL(process.env.BOLAO_URL) : null
if (publico && (publico.protocol !== 'https:' || publico.pathname !== '/' || publico.search || publico.hash || publico.username)) throw Error('BOLAO_URL deve ter só o endereço, como https://bolao.exemplo.com.br')
const escuta = process.env.BOLAO_ESCUTA || '127.0.0.1'
if (!publico && escuta !== '127.0.0.1') throw Error('BOLAO_ESCUTA só pode ser usada com BOLAO_URL.')
process.umask(0o077)
const pasta = process.env.BOLAO_DADOS || join(raiz, 'dados-locais')
mkdirSync(pasta, { recursive: true, mode: 0o700 })
const arquivo = join(pasta, 'bolao.sqlite')
// Banco de uma versão anterior: guarda uma cópia antes de migrar.
if (existsSync(arquivo)) {
  const antigo = new DatabaseSync(arquivo)
  const migrado = antigo.prepare("SELECT 1 FROM local_migrations WHERE filename LIKE '0015%'").get()
  if (!migrado) antigo.exec('PRAGMA wal_checkpoint(TRUNCATE)')
  antigo.close()
  if (!migrado) {
    const copia = join(pasta, 'antes-da-v14.3-' + Date.now() + '.sqlite')
    copyFileSync(arquivo, copia)
    console.log('Cópia do banco anterior guardada em ' + copia)
  }
}
import { abrirLogs } from './logs.mjs'
let logs
try { logs = abrirLogs(pasta) } catch { console.warn('Logs técnicos indisponíveis') }
const banco = abrirBanco(arquivo)
const token = randomBytes(24).toString('base64url')
try {
  const { servidor, origem } = await servir({ ...criarAmbiente(banco, token), logs }, porta, publico?.origin, escuta)
  console.log('\nBolão Fácil 14.3 | ' + (publico ? 'publicado, porta ' + porta : 'cópia local') + '\nAbra ' + origem + '/' + (publico ? '' : ' no navegador deste computador.'))
  if (!banco.sql.prepare('SELECT 1 FROM admins LIMIT 1').get()) console.log('Clique em Configurar primeiro acesso e use este código temporário:\n' + token)
  console.log(publico ? 'Pronto.\n' : 'Mantenha esta janela aberta. Encerre com Ctrl+C.\n')
  for (const s of ['SIGINT', 'SIGTERM']) process.once(s, () => { servidor.close(() => { banco.sql.close(); process.exit(0) }); servidor.closeAllConnections() })
} catch (e) {
  console.error(e.code === 'EADDRINUSE' ? 'Porta em uso. Feche a outra janela ou defina BOLAO_PORT.' : e.message)
  banco.sql.close()
  process.exitCode = 1
}
