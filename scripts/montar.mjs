// Gera o Worker a partir de src/. Fonte de verdade: src/ e drizzle/. Não edite worker/ nem dist/.
import { readFileSync, writeFileSync, mkdirSync, rmSync, copyFileSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
const raiz = fileURLToPath(new URL('../', import.meta.url))
const arq = (n) => join(raiz, n)
// Normaliza CRLF para que o resultado seja igual no Windows, no Mac e no Linux.
const ler = (n) => readFileSync(arq(n), 'utf8').replace(/\r\n/g, '\n')
// Junta módulos num só arquivo: retira os imports locais e a palavra export.
const juntar = (nomes) =>
  nomes.map((n) => '// ' + n + '\n' + ler(n).replace(/^import .* from '\.{1,2}\/.*'\n/gm, '').replace(/^export (?!default)/gm, '')).join('\n')

const css = ler('src/pagina/estilo.css')
const js = '\n' + juntar(['src/comum/calculo.js', 'src/comum/chaves.js', ...['nucleo', 'qrcode', 'municipios', 'pix', 'anexos', 'confirmarEnvio', 'participante', 'painel', 'conferencia', 'calculadora', 'fechamento', 'inicio'].map((n) => 'src/pagina/js/' + n + '.js')])
if (/<\/script/i.test(js)) throw Error('O script da página não pode conter o fechamento da tag script.')
if (/%(NOME|TITULO|DESCRICAO|ORIGEM)%/.test(js + css)) throw Error('Os marcadores de texto só podem ficar no HTML.')
// O mesmo desenho do trevo vira logo, ícone da aba e símbolo reutilizável.
const trevo = ler('src/pagina/trevo.svg').trim()
const pagina = ler('src/pagina/index.html')
  .replace('<!--TREVO-->', () => trevo.replace(/^<svg[^>]*>|<\/svg>$/g, ''))
  .replace('/*ICONE*/', () => 'data:image/svg+xml,' + encodeURIComponent(trevo))
  .replace('/*ESTILO*/', () => css)
  .replace('/*SCRIPT*/', () => js)
const hash = createHash('sha256').update(js).digest('base64')
const ascii = (s) => JSON.stringify(s).replace(/[^\x00-\x7f]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'))
const servidor = juntar(['src/comum/calculo.js', 'src/comum/chaves.js', ...['base', 'acesso', 'grupos', 'anexos', 'inscricoes', 'pagamentos', 'fechamento', 'relatorios', 'ajustes', 'rotas'].map((n) => 'src/servidor/' + n + '.js')])
const icone = readFileSync(arq('src/pagina/icone.png')).toString('base64')
const codigo = '// Arquivo gerado por scripts/montar.mjs. Edite src/.\nconst HASH_SCRIPT = ' + JSON.stringify(hash) + '\nconst ICONE = ' + JSON.stringify(icone) + '\nconst PAGINA = ' + ascii(pagina) + '\n' + servidor

rmSync(arq('dist'), { recursive: true, force: true })
for (const d of ['worker', 'dist/server', 'dist/.openai/drizzle']) mkdirSync(arq(d), { recursive: true })
for (const n of ['worker/index.js', 'dist/server/index.js']) writeFileSync(arq(n), codigo)
copyFileSync(arq('.openai/hosting.json'), arq('dist/.openai/hosting.json'))
for (const f of readdirSync(arq('drizzle')).filter((x) => x.endsWith('.sql'))) copyFileSync(arq('drizzle/' + f), arq('dist/.openai/drizzle/' + f))
console.log('Worker, página e migrações gerados. Nada foi enviado.')
