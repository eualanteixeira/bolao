// Cópia de segurança do banco com o sistema ligado. Inclui os anexos. Guarda as 7 mais recentes em copias/.
// Com --diaria, continua ligado e faz uma cópia por dia.
import { mkdirSync, existsSync, readdirSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'

process.umask(0o077)
const pasta = process.env.BOLAO_DADOS || fileURLToPath(new URL('../dados-locais', import.meta.url))
const arquivo = join(pasta, 'bolao.sqlite')
const destino = join(pasta, 'copias')
const copias = () => readdirSync(destino).filter((x) => /^copia-[\d-]+\.sqlite$/.test(x)).sort()

function copiar() {
  if (!existsSync(arquivo)) throw Error('Banco não encontrado em ' + arquivo)
  mkdirSync(destino, { recursive: true, mode: 0o700 })
  const nova = join(destino, 'copia-' + new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-') + '.sqlite')
  const banco = new DatabaseSync(arquivo)
  try {
    banco.exec('PRAGMA busy_timeout=10000')
    banco.prepare('VACUUM INTO ?').run(nova)
  } finally { banco.close() }
  for (const f of copias().slice(0, -7)) rmSync(join(destino, f))
  console.log('Cópia guardada em ' + nova)
}
// Reiniciar o contêiner várias vezes não pode empurrar para fora as cópias dos dias anteriores.
function seFaltar() {
  try {
    const ultima = existsSync(destino) && copias().at(-1)
    if (!ultima || Date.now() - statSync(join(destino, ultima)).mtimeMs > 23.5 * 3600000) copiar()
  } catch (e) { console.error('Cópia não feita: ' + e.message) }
}
if (process.argv.includes('--diaria')) {
  setTimeout(seFaltar, 30000)
  setInterval(seFaltar, 3600000)
  for (const s of ['SIGINT', 'SIGTERM']) process.once(s, () => process.exit(0))
} else copiar()
