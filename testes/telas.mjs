// Verificação visual. Requer Playwright instalado à parte: npm i --no-save playwright
// Uso: node testes/telas.mjs [pasta para as capturas]
// Para rodar em partes ao mesmo tempo: TELAS=jornada, ou TELAS=1/3, 2/3 e 3/3 para os tamanhos, cada uma com sua BOLAO_PORT.
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { raiz } from '../local/servidor-local.mjs'
const { chromium } = await import('playwright')
const so = process.env.TELAS || '', porta = process.env.BOLAO_PORT || '8799'
const saida = process.argv[2] || 'capturas'
mkdirSync(saida, { recursive: true })
const demo = spawn(process.execPath, [join(raiz, 'local/demo.mjs')], { env: { ...process.env, BOLAO_PORT: porta } })
process.on('exit', () => demo.kill())
let t = ''
for await (const x of demo.stdout) { t += x; if (t.includes('Ctrl+C')) break }
const convite = t.match(/Convite: (\S+)/)[1]
const base = 'http://127.0.0.1:' + porta + '/'
const nav = await chromium.launch({ executablePath: process.env.CHROME || undefined })
let falhas = 0, feitos = 0
const ver = (ok, nome) => { feitos++; if (!ok) { falhas++; console.log('FALHOU', nome) } }
const pagina = async (w, h = 860) => { const c = await nav.newContext({ viewport: { width: w, height: h }, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', hasTouch: w < 800, permissions: ['clipboard-read', 'clipboard-write'] }); const p = await c.newPage(); p.on('pageerror', (e) => ver(false, w + ' erro: ' + e.message)); p.on('console', (m) => m.type() === 'error' && !/40[0-9]|ERR_/.test(m.text()) && ver(false, w + ' console: ' + m.text())); return p }
const semRolagem = async (p, nome) => ver(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), nome + ' rola na horizontal')
const alvos = async (p, nome) => { const r = await p.evaluate(() => [...document.querySelectorAll('button,a.botao,input:not([type=checkbox]):not([type=file]),select')].filter((e) => e.offsetParent).filter((e) => { const b = e.getBoundingClientRect(); return b.width < 39.5 || b.height < 39.5 || b.right > innerWidth + 1 || b.left < -1 || (e.tagName === 'BUTTON' && e.scrollWidth > e.clientWidth + 1) }).map((e) => (e.id || e.textContent).slice(0, 30) + ' ' + Math.round(e.getBoundingClientRect().width) + 'x' + Math.round(e.getBoundingClientRect().height))); ver(!r.length, nome + ' alvos: ' + r.slice(0, 4).join(' | ')) }
// Detecta texto espremido (colunas de poucas letras), palavras do menu partidas e números soltos.
const leitura = async (p, nome) => { const r = await p.evaluate(() => {
  const ruins = [...document.querySelectorAll('.linhas > li > div, .pessoa > span:last-child')].filter((e) => e.offsetParent && e.textContent.trim().length > 6 && e.clientWidth < 70).map((e) => 'estreito: ' + e.textContent.trim().slice(0, 20))
  const partidas = [...document.querySelectorAll('.menu button')].filter((b) => !b.textContent.trim().includes(' ') && (() => { const g = document.createRange(); g.selectNodeContents(b); return g.getClientRects().length > 1 })()).map((b) => 'partida: ' + b.textContent)
  const cortados = [...document.querySelectorAll('.num,dd,strong,.total span')].filter((e) => e.offsetParent).flatMap((e) => [...e.childNodes].filter((n) => n.nodeType === 3 && /^(R\$\s?[\d.,]+|[\d,]+%)$/.test(n.data.trim())).filter((n) => { const g = document.createRange(); g.selectNodeContents(n); return new Set([...g.getClientRects()].map((x) => Math.round(x.top))).size > 1 }).map((n) => 'valor partido: ' + n.data))
  const soltos = [...document.querySelectorAll('.linhas *')].flatMap((e) => [...e.childNodes]).filter((n) => n.nodeType === 3 && /^(0|false|null|undefined|NaN)$/.test(n.data.trim())).map((n) => 'solto: ' + n.data)
  return [...ruins, ...partidas, ...cortados, ...soltos] }); ver(!r.length, nome + ' ' + r.slice(0, 3).join(' | ')) }
const preencherLogin = async (p, email = 'demo@example.invalid') => { await p.fill('#c-email', email); await p.fill('#c-password', 'demonstracao-local'); await p.locator('dialog [type=submit]').click(); await p.waitForSelector('.menu.seis') }
const entrar = async (p) => { await p.goto(base); await p.locator('#topoAcoes button').click(); await preencherLogin(p) }

// Celular dobrável, celulares, tablet, computador e monitor grande; por fim, celular deitado e teclado aberto.
const TAMANHOS = [[280, 653], [320], [360], [390], [430], [600], [768], [820], [1024], [1280, 720], [1440], [1920, 1080], [2560, 1440], [740, 360], [844, 390], [390, 420]]
const [fatia, fatias] = so.split('/').map(Number)
for (const [w0, h] of so === 'jornada' ? [] : TAMANHOS.filter((_, i) => !so || i % fatias === fatia - 1)) {
  const p = await pagina(w0, h), w = h ? w0 + 'x' + h : w0
  await p.goto(convite)
  await p.waitForSelector('#v-overview .linhas')
  for (const aba of ['overview', 'join', 'people', 'split']) {
    await p.click(`.menu [data-id=${aba}]`)
    await p.waitForTimeout(200)
    if (aba === 'split') { await p.fill('#c-premio', '1.000.000,00'); ver((await p.textContent('#rateio')).includes('200.000,00'), w + ' rateio') }
    await semRolagem(p, w + ' ' + aba); await alvos(p, w + ' ' + aba); await leitura(p, w + ' ' + aba)
    await p.screenshot({ path: join(saida, w + '-' + aba + '.png'), fullPage: true })
  }
  await p.click('.menu [data-id=join]')
  await p.click('.bola[data-id="60"]')
  ver((await p.textContent('#contagem')).startsWith('1 de 6'), w + ' dezena 60')
  await entrar(p)
  for (const tela of ['dashboard', 'groups', 'participants', 'calculator', 'closing', 'team']) {
    await p.click(`.menu [data-id=${tela}]`); await p.waitForTimeout(200)
    await semRolagem(p, w + ' painel ' + tela); await alvos(p, w + ' painel ' + tela); await leitura(p, w + ' painel ' + tela)
    await p.screenshot({ path: join(saida, w + '-painel-' + tela + '.png'), fullPage: true })
  }
  await p.context().close()
}

const terminar = async () => { await nav.close(); demo.kill(); console.log(feitos - falhas + ' de ' + feitos + ' verificações passaram.'); process.exit(falhas ? 1 : 0) }
if (so && so !== 'jornada') await terminar()

// Jornada completa no celular
const pdf = { name: 'c.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 jornada') }
const p = await pagina(390), adm = await pagina(1280)
await entrar(adm)
await p.goto(convite); await p.click('.menu [data-id=join]')
await p.click('#enviarParticipar'); ver((await p.textContent('#erroParticipar')).includes('nome'), 'erro de nome')
await p.fill('#c-name', 'Participante de Nome Muito Comprido da Silva e Souza Albuquerque'); await p.fill('#c-amount', '30,00'); await p.fill('#c-pix', 'chave-muito-longa-'.repeat(6) + '@example.invalid')
// Bolão de empresa: filial e setor obrigatórios, com sugestões, e opção trocada com o formulário aberto
await p.click('#enviarParticipar'); ver((await p.textContent('#erroParticipar')) === 'Informe sua filial.', 'filial obrigatória'); await p.fill('#c-branch', 'Filial Sul'); await p.click('#enviarParticipar'); ver((await p.textContent('#erroParticipar')) === 'Informe seu setor.', 'setor obrigatório'); await p.fill('#c-sector', 'Frota')
ver((await p.locator('#filiais option').evaluateAll((l) => l.map((o) => o.value))).join() === 'Filial Norte,Matriz', 'sugestões de filial')
const empresa = async (ligar) => { await adm.click('.menu [data-id=groups]'); await adm.click('[data-acao=editarGrupo] >> nth=0'); await adm.setChecked('[name=company]', ligar); await adm.click('dialog [type=submit]'); await adm.waitForSelector('dialog', { state: 'hidden' }); await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await p.waitForSelector('#lugar', { state: ligar ? 'visible' : 'hidden' }) }
await empresa(false); ver(!(await p.textContent('#avisoDados')).includes('filial'), 'aviso acompanha a opção'); await empresa(true); ver((await p.inputValue('#c-branch')) === 'Filial Sul', 'campos preservados ao trocar a opção')
// Anexo: imagem inválida, foto grande demais, PDF e imagem com prévia
const imagem = join(raiz, 'src/pagina/icone.png')
const mostra = (l) => l.evaluate(async (i) => { for (let k = 0; k < 60 && !(i.complete && i.naturalWidth); k++) await new Promise((r) => setTimeout(r, 50)); return i.naturalWidth > 0 })
await p.setInputFiles('#c-receipt', { name: 'x.png', mimeType: 'image/png', buffer: Buffer.from('não é imagem') }); await p.waitForSelector('.anexado .erro'); ver((await p.textContent('.anexado')).includes('não abriu') && (await p.isVisible('.anexar')), 'imagem inválida recusada')
await p.evaluate(async () => {
  const c = Object.assign(document.createElement('canvas'), { width: 2600, height: 1950 }), x = c.getContext('2d'), d = x.createImageData(2600, 1950)
  for (let i = 0; i < d.data.length; i += 65536) crypto.getRandomValues(new Uint8Array(d.data.buffer, i, Math.min(65536, d.data.length - i)))
  for (let i = 3; i < d.data.length; i += 4) d.data[i] = 255
  x.putImageData(d, 0, 0)
  const b = await new Promise((r) => c.toBlob(r, 'image/png')), t = new DataTransfer(), e = document.querySelector('#c-receipt')
  window.original = b.size; t.items.add(new File([b], 'foto.png', { type: 'image/png' })); e.files = t.files; e.dispatchEvent(new Event('change', { bubbles: true }))
})
await p.waitForSelector('.anexado .certo'); ver((await p.evaluate(() => window.original)) > 5242880 && (await p.textContent('.anexado')).includes('foto.jpg'), 'foto acima de 5 MB é reduzida')
await p.setInputFiles('#c-receipt', pdf); await p.waitForSelector('.anexado .folha-pdf')
await p.setInputFiles('#c-receipt', imagem); ver(await mostra(p.locator('.anexado .ver img')), 'prévia da imagem'); await p.locator('.anexado').scrollIntoViewIfNeeded(); await p.screenshot({ path: join(saida, 'anexo.png') })
await p.click('.anexado .ver'); ver(await p.evaluate(() => document.querySelector('#visor').open), 'ampliar'); await p.keyboard.press('Escape')
await p.click('[data-acao=tirarAnexo]'); ver(await p.isVisible('.anexar'), 'remover anexo'); await p.setInputFiles('#c-receipt', imagem); await p.waitForSelector('.anexado .certo')
ver((await p.locator('[name=showName]').count()) === 0, 'sem opção de ocultar o nome')
for (const n of [1, 60, 7, 8, 9]) await p.click(`.bola[data-id="${n}"]`)
await p.click('#enviarParticipar'); ver((await p.textContent('#erroParticipar')).includes('Falta 1'), 'cinco dezenas')
// O erro aparece onde a tela parou e some ao corrigir
ver(await p.evaluate(() => { const b = document.querySelector('#erroParticipar').getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight && document.querySelector('#contagem').nextElementSibling.id === 'erroParticipar' }), 'erro à vista, junto das dezenas'); await p.screenshot({ path: join(saida, 'erro-dezenas.png') })
await p.click('.bola[data-id="10"]'); ver((await p.textContent('#erroParticipar')) === '', 'erro some ao corrigir'); await p.click('.bola[data-id="11"]'); ver((await p.textContent('#contagem')).startsWith('6'), 'sétima bloqueada')
// Recarregar não apaga o que foi digitado; só o arquivo precisa ser anexado de novo
p.once('dialog', (d) => d.accept()); await p.reload(); await p.waitForSelector('text=Recuperamos o que você já tinha preenchido')
ver((await p.inputValue('#c-name')).startsWith('Participante') && (await p.inputValue('#c-amount')) === '30,00' && (await p.inputValue('#c-branch')) === 'Filial Sul' && (await p.textContent('#contagem')).startsWith('6'), 'rascunho recuperado')
await p.setInputFiles('#c-receipt', imagem); await p.waitForSelector('.anexado .certo')
// O organizador troca a chave com o convite aberto
await adm.click('.menu [data-id=groups]'); await adm.click('[data-acao=editarGrupo] >> nth=0'); await adm.fill('#c-pix', 'nova-chave@example.invalid'); await adm.click('dialog [type=submit]'); await adm.waitForSelector('dialog', { state: 'hidden' })
await p.click('[data-acao=copiarPix]'); await p.waitForSelector('#destino .ruim')
ver((await p.textContent('#destino')).includes('nova-chave@'), 'nova chave visível')
ver((await p.inputValue('#c-name')).startsWith('Participante') && (await p.evaluate(() => document.querySelector('#c-receipt').files.length)) === 1, 'formulário preservado')
await p.click('[data-acao=copiarPix]'); await p.waitForTimeout(300)
ver((await p.evaluate(() => navigator.clipboard.readText())) === 'nova-chave@example.invalid', 'segunda cópia')
// Queda de conexão e recuperação
await p.context().setOffline(true); await p.click('#enviarParticipar'); await p.waitForTimeout(400)
ver((await p.textContent('#erroParticipar')).includes('não será duplicada'), 'aviso de conexão')
await p.click('.menu [data-id=overview]'); await p.waitForSelector('#falha:not([hidden])')
await p.context().setOffline(false); await p.click('[data-acao=tentar]'); await p.waitForSelector('#falha', { state: 'hidden' })
await p.click('.menu [data-id=join]'); await p.dblclick('#enviarParticipar'); await p.waitForSelector('text=Participação enviada'); await p.waitForTimeout(150); ver((await p.evaluate(() => document.activeElement.tagName)) === 'H1', 'foco na confirmação'); ver(await mostra(p.locator('.ver.pequena img')), 'comprovante na confirmação'); await semRolagem(p, 'enviada')
await p.click('.menu [data-id=people]'); await p.fill('#buscaPessoas', 'frota'); await p.waitForTimeout(700)
ver((await p.locator('#listaPessoas li').count()) === 1 && (await p.textContent('#listaPessoas li')).includes('Filial Sul, Frota'), 'busca por setor'); await semRolagem(p, 'nome longo'); await p.screenshot({ path: join(saida, 'nome-longo.png'), fullPage: true })
// Bolão que não é de empresa não pede filial nem setor; organizador corrige a filial de quem já se inscreveu
const rua = await pagina(390); await adm.click('.menu [data-id=groups]'); await rua.goto(await adm.inputValue('input.link >> nth=1')); await rua.click('.menu [data-id=join]'); await rua.waitForSelector('#destino .pix'); ver(await rua.isHidden('#lugar'), 'rua sem filial e setor'); await rua.context().close()
await adm.click('.menu [data-id=participants]'); await adm.fill('#buscaConf', 'frota'); await adm.click('[data-acao=lugar]'); await adm.fill('#c-sector', 'Oficina'); await adm.click('dialog [type=submit]'); await adm.waitForSelector('text=Filial e setor salvos'); await adm.fill('#buscaConf', 'oficina'); ver((await adm.locator('#listaConf li').count()) === 1, 'setor corrigido')
// Quem volta ao link vê a própria participação, sem procurar o nome
await p.reload(); await p.click('.menu [data-id=overview]'); await p.waitForSelector('#minhas'); ver((await p.textContent('#minhas')).includes('Comprido') && (await p.textContent('#minhas .selo')) === 'Pendente', 'reconhece quem já se inscreveu'); await semRolagem(p, 'minha participação'); await leitura(p, 'minha participação'); await alvos(p, 'minha participação'); await p.screenshot({ path: join(saida, 'minha-participacao.png'), fullPage: true })
// Recusa: some para o grupo, a pessoa vê o motivo, e o organizador desfaz
const inscritos = async () => (await p.locator('#v-overview .numeros').first().locator('dd').nth(1).textContent()) + '/' + (await p.evaluate(async () => (await (await fetch('/api/follow?q=comprido&id=' + new URLSearchParams(location.search).get('bolao'))).json()).matched))
ver((await inscritos()) === '9/1', 'inscrita aparece para o grupo')
const atualizar = () => p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
await adm.fill('#buscaConf', 'comprido'); await adm.click('[data-acao=recusar]'); await adm.click('dialog [type=submit]'); ver((await adm.textContent('dialog .erro')).includes('Motivo'), 'recusa exige motivo'); await adm.fill('#c-reason', 'Pix não localizado no extrato'); await adm.screenshot({ path: join(saida, 'recusar.png') }); await adm.click('dialog [type=submit]'); await adm.waitForSelector('#listaConf >> text=Recusada por'); await alvos(adm, 'recusada'); await adm.screenshot({ path: join(saida, 'recusada-painel.png') })
await atualizar(); await p.waitForSelector('#minhas >> text=Pix não localizado no extrato'); ver((await inscritos()) === '8/0', 'recusada some da lista do grupo'); ver((await p.locator('.bilhete >> text=Participar do bolão').count()) === 1, 'recusada pode participar de novo'); await semRolagem(p, 'recusada'); await p.screenshot({ path: join(saida, 'recusada.png'), fullPage: true })
await adm.selectOption('#filtroConf', 'pending'); ver((await adm.locator('#listaConf li').count()) === 0, 'recusada fora dos pendentes'); await adm.selectOption('#filtroConf', 'rejected'); ver((await adm.locator('#listaConf li').count()) === 1, 'filtro de recusadas')
await adm.click('[data-acao=desfazerRecusa]'); await adm.click('dialog [type=submit]'); await adm.waitForSelector('text=Recusa desfeita'); await adm.selectOption('#filtroConf', 'all'); await atualizar(); await p.waitForSelector('#minhas >> text=Pendente'); ver((await inscritos()) === '9/1', 'desfazer devolve à lista'); ver((await p.locator('.bilhete >> text=Fazer outra participação').count()) === 1, 'botão muda para quem já participa')
await p.click('.menu [data-id=join]'); ver(await p.isVisible('#jaParticipa >> text=Você já está participando'), 'aviso na inscrição'); await semRolagem(p, 'aviso na inscrição')
// Valor da cota: aparece com a chave, preenche o campo e acompanha a mudança sem apagar o que foi digitado
await adm.click('.menu [data-id=groups]'); const linkRua = await adm.inputValue('input.link >> nth=1')
const cota = async (v) => { await adm.click('.menu [data-id=groups]'); await adm.click('[data-acao=editarGrupo] >> nth=1'); await adm.fill('#c-quota', v); await adm.click('dialog [type=submit]'); await adm.waitForSelector('dialog', { state: 'hidden' }) }
const q = await pagina(320); await q.goto(linkRua); await q.waitForSelector('.bilhete >> text=Valor da cota'); await q.click('.menu [data-id=join]'); ver((await q.inputValue('#c-amount')) === '20,00' && (await q.textContent('#destino')).includes('20,00'), 'cota preenchida'); ver((await q.locator('#minhas').count()) === 0, 'outro aparelho não vê participação'); await semRolagem(q, 'cota'); await leitura(q, 'cota'); await q.screenshot({ path: join(saida, 'cota-320.png'), fullPage: true })
await cota('25,00'); await q.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await q.waitForSelector('#ajudaCota >> text=25,00'); ver((await q.inputValue('#c-amount')) === '25,00', 'cota nova no campo intocado')
await q.fill('#c-amount', '50,00'); await cota('30,00'); await q.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await q.waitForSelector('#ajudaCota >> text=30,00'); ver((await q.inputValue('#c-amount')) === '50,00', 'valor digitado preservado')
ver(decodeURIComponent(await adm.getAttribute('a[href^="https://wa.me/"] >> nth=1', 'href')).includes('Cota: R$'), 'cota no WhatsApp'); await q.context().close()
// Conferência, compra e fechamento
await adm.click('.menu [data-id=participants]'); await adm.waitForSelector('text=Comprido'); await adm.fill('#buscaConf', 'comprido')
await adm.click('[data-acao=confirmar]'); ver(await mostra(adm.locator('dialog .ver img')), 'comprovante na conferência'); ver((await adm.inputValue('#c-received')) === '' && (await adm.textContent('dialog')).includes('A pessoa informou'), 'valor do extrato começa vazio'); await adm.fill('#c-received', '30,00'); await adm.fill('#c-txid', 'E00000000202612011200DEMO0000000'); await adm.click('dialog [type=submit]'); ver((await adm.textContent('dialog .erro')).includes('Marque'), 'exige conferência')
await adm.check('[name=checked]'); await adm.click('dialog [type=submit]'); await adm.waitForFunction(() => document.querySelector('dialog .erro')?.textContent.includes('já foi usado'))
await adm.screenshot({ path: join(saida, 'pix-repetido.png') })
// ID com uma letra trocada: só passa com a segunda confirmação
await adm.fill('#c-txid', 'E00000000202612011200DEMO000000X'); await adm.click('dialog [type=submit]'); await adm.waitForSelector('#outroCredito:not([hidden])'); ver((await adm.textContent('dialog .erro')).includes('quase igual'), 'ID quase igual pede segunda confirmação'); await adm.screenshot({ path: join(saida, 'id-parecido.png') })
await adm.fill('#c-txid', 'E00000000202612221200JORNADA0001'); await adm.click('dialog [type=submit]'); await adm.waitForSelector('#listaConf >> text=Confirmado por')
await adm.click('.menu [data-id=calculator]'); await adm.fill('#c-verba', '45,00'); await adm.selectOption('#calcN', '7'); await adm.click('[data-acao=calcAdd]')
ver(/Saldo para eventual devolução\s*R\$\s3,00/.test(await adm.textContent('#calcResumo')), 'saldo de 3 reais'); await adm.click('[data-acao=calcAdd]'); ver((await adm.textContent('#calcResumo')).includes('39,00'), 'excesso de 39'); await adm.screenshot({ path: join(saida, 'calculadora-excesso.png'), fullPage: true })
await adm.click('.menu [data-id=closing]'); await adm.waitForSelector('text=Descartar a simulação?'); await adm.click('dialog [type=submit]'); await adm.waitForSelector('[data-acao=compra]')
await adm.click('[data-acao=compra]'); await adm.fill('#c-games', '3 12 24 35 42 58 60\n1 2 3 4 5 6'); await adm.fill('#c-amount', '48,00'); await adm.setInputFiles('#c-receipt', imagem); await adm.waitForSelector('dialog .certo'); await adm.screenshot({ path: join(saida, 'compra.png') }); await adm.click('dialog [type=submit]'); await adm.waitForSelector('text=Compra registrada')
// O grupo vê o comprovante da aposta antes do fechamento, e o logo volta ao início
await p.click('.marca'); ver(await p.isVisible('#v-overview'), 'logo leva à visão geral do bolão'); ver(await mostra(p.locator('.galeria img').first()), 'grupo vê o comprovante da aposta'); await semRolagem(p, 'apostas'); await p.screenshot({ path: join(saida, 'apostas.png'), fullPage: true })
await adm.click('[data-acao=anexarRecibo]'); await adm.setInputFiles('#c-receipt', pdf); await adm.click('dialog [type=submit]'); await adm.waitForSelector('text=Comprovante anexado'); ver((await adm.locator('.galeria li').count()) === 2, 'segundo comprovante')
// Prêmio, link e nome do sistema
await adm.click('.menu [data-id=groups]'); await adm.waitForSelector('input.link'); ver((await adm.inputValue('input.link >> nth=0')).startsWith(base + '?bolao='), 'link visível'); await adm.click('[data-acao=copiarConvite] >> nth=0'); await adm.waitForTimeout(200); ver((await adm.evaluate(() => navigator.clipboard.readText())) === (await adm.inputValue('input.link >> nth=0')), 'copiar link'); ver(decodeURIComponent(await adm.getAttribute('a[href^="https://wa.me/"] >> nth=0', 'href')).includes(base + '?bolao='), 'link do WhatsApp')
await adm.click('[data-acao=premio] >> nth=0'); await adm.fill('#c-estimate', 'muito'); await adm.click('dialog [type=submit]'); await adm.waitForFunction(() => document.querySelector('dialog .erro')?.textContent.includes('Prêmio anunciado')); await adm.click('dialog .fechar')
await adm.click('[data-acao=premio] >> nth=0'); await adm.fill('#c-estimate', '2.500.000,00'); await adm.click('dialog [type=submit]'); await adm.waitForSelector('text=2.500.000,00 (anunciado)')
await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await p.waitForSelector('.premio >> text=2.500.000,00')
await adm.click('.menu [data-id=team]'); await adm.click('[data-acao=trocarNome]'); await adm.fill('#c-name', 'Bolão dos Amigos da Logística 2026'); await adm.click('dialog [type=submit]'); await adm.waitForSelector('.marca >> text=Bolão dos Amigos'); await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await p.waitForSelector('.marca >> text=Bolão dos Amigos'); ver((await p.title()).endsWith('| Bolão dos Amigos da Logística 2026'), 'nome na aba'); await semRolagem(p, 'nome longo no topo'); await p.screenshot({ path: join(saida, 'nome-sistema.png') })
await p.setViewportSize({ width: 320, height: 700 }); await semRolagem(p, '320 nome longo no topo'); await p.screenshot({ path: join(saida, 'nome-sistema-320.png') }); await p.setViewportSize({ width: 390, height: 860 })
await adm.click('.menu [data-id=closing]'); await adm.waitForSelector('[data-acao=fecharBolao]:not([disabled])')
await p.click('.menu [data-id=overview]')
await adm.click('[data-acao=fecharBolao]:not([disabled])'); await adm.check('[name=acceptPending]'); await adm.click('dialog [type=submit]'); await adm.waitForSelector('text=Bolão fechado e contas'); await adm.click('[data-acao=premio]'); await adm.fill('#c-won', '1.000,00'); await adm.click('dialog [type=submit]'); await adm.waitForSelector('text=Total a pagar'); ver((await adm.textContent('.total')).includes('1.000,00'), 'divisão do prêmio para o organizador'); await adm.screenshot({ path: join(saida, 'fechado.png'), fullPage: true })
// Voltar ao navegador (por exemplo, do app do banco) atualiza a tela sem nenhum toque
await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await p.waitForSelector('text=Prestação de contas'); await p.waitForSelector('text=O bolão ganhou'); await semRolagem(p, 'contas'); await p.screenshot({ path: join(saida, 'contas.png'), fullPage: true })
// O filtro "todos" continua escolhido depois das telas que usam um bolão só
await adm.click('.menu [data-id=dashboard]'); await adm.selectOption('#grupoPainel', 'all')
for (const tela of ['calculator', 'closing']) { await adm.click(`.menu [data-id=${tela}]`); await adm.waitForTimeout(200); ver((await adm.inputValue('#grupoPainel')) === 'empresa', tela + ' abre o primeiro bolão') }
await adm.click('.menu [data-id=closing]'); await adm.focus('#grupoPainel'); await adm.keyboard.press('ArrowDown'); await adm.waitForTimeout(300); ver((await adm.inputValue('#grupoPainel')) === 'rua', 'seletor muda pelo teclado'); ver((await adm.evaluate(() => document.activeElement.id)) === 'grupoPainel', 'seletor mantém o foco')
await adm.click('.menu [data-id=dashboard]'); ver((await adm.inputValue('#grupoPainel')) === 'all', 'filtro preservado')
// Colaborador e proprietário na mesma aba, sem recarregar
await adm.click('.menu [data-id=team]'); await adm.click('[data-acao=novoAdmin]'); await adm.fill('#c-name', 'Colaboradora Teste'); await adm.fill('#c-email', 'colab@example.invalid'); await adm.check('[name=groups][value=rua]'); await adm.fill('#c-password', 'demonstracao-local'); await adm.click('dialog [type=submit]'); await adm.waitForSelector('text=Acesso salvo')
await adm.click('[data-acao=sair]'); await adm.waitForSelector('text=Recebeu um link?'); await adm.click('.marca'); await adm.waitForTimeout(300); ver(await adm.isVisible('text=Recebeu um link?') && adm.url() === base, 'sair e logo levam à tela inicial')
// Quem abriu um link logado e sai dali também cai na tela inicial, com atalho para voltar ao bolão
await adm.click('#topoAcoes [data-acao=entrar]'); await preencherLogin(adm); await adm.goto(convite); await adm.waitForSelector('#v-overview .linhas'); await adm.click('[data-acao=sair]'); await adm.waitForSelector('text=Recebeu um link?'); await adm.click('.marca'); await adm.waitForTimeout(300); ver(adm.url() === base, 'logo não volta ao bolão depois de sair'); await adm.click('[data-acao=voltarAoBolao]'); await adm.waitForSelector('#v-overview .linhas'); ver(adm.url().startsWith(convite), 'atalho reabre o bolão'); await adm.goto(base)
// Participar pela tela inicial: recusa o que não é link, avisa de link inválido e aceita a mensagem inteira
await adm.click('[data-acao=participarPorLink]'); await adm.fill('#c-link', 'não tenho o link'); await adm.click('dialog [type=submit]'); await adm.waitForSelector('#erroDialogo:has-text("não parece ser um link")'); ver(adm.url() === base, 'texto sem link não sai da tela')
await adm.fill('#c-link', base + '?bolao=naoexiste'); await adm.click('dialog [type=submit]'); await adm.waitForSelector('#erroDialogo:has-text("Bolão não encontrado")'); ver(await adm.locator('#dialogo').evaluate((d) => d.open), 'link inválido mantém o diálogo aberto')
await adm.fill('#c-link', 'Bolão: participe e acompanhe pelo link ' + convite + ' Inscrições até 28/12.'); await adm.click('dialog [type=submit]'); await adm.waitForSelector('#v-join:not([hidden])'); ver(adm.url() === convite + '#join', 'participar abre o formulário do bolão'); await adm.goto(base)
for (const w of [280, 390, 1280]) { const c = await pagina(w); await c.goto(base); await c.waitForSelector('[data-acao=participarPorLink]'); await semRolagem(c, 'tela inicial ' + w); await alvos(c, 'tela inicial ' + w); await c.screenshot({ path: join(saida, 'inicial-' + w + '.png') }); await c.context().close() }
await adm.click('#topoAcoes [data-acao=entrar]'); await preencherLogin(adm, 'colab@example.invalid')
await adm.click('.menu [data-id=groups]'); await adm.waitForTimeout(200); ver((await adm.locator('.grade > section').count()) === 1 && (await adm.locator('[data-acao=editarGrupo]').count()) === 0, 'colaborador vê só o próprio bolão')
await adm.click('.menu [data-id=team]'); ver((await adm.textContent('h1')) === 'Minha conta', 'colaborador não vê a equipe')
await adm.click('[data-acao=sair]'); await adm.click('#topoAcoes [data-acao=entrar]'); await preencherLogin(adm)
await adm.click('.menu [data-id=team]'); ver((await adm.textContent('#tela')).includes('Quem tem acesso'), 'proprietário volta a ver a equipe')
// Sessão que termina com um diálogo aberto: o login precisa aparecer inteiro
await adm.click('.menu [data-id=groups]'); await adm.click('[data-acao=novoGrupo]'); await adm.fill('#c-name', 'Sem sessão'); await adm.context().clearCookies(); await adm.click('dialog [type=submit]')
await adm.waitForSelector('dialog >> text=Sua sessão terminou'); ver(await adm.isVisible('#c-email'), 'login após diálogo'); await preencherLogin(adm)
// Sessão expirada e erro de login dentro do diálogo
await adm.context().clearCookies(); await adm.click('.menu [data-id=dashboard]'); await adm.waitForSelector('text=Sua sessão terminou')
ver(!(await adm.textContent('#app')).includes('R$'), 'dados restritos somem')
await adm.fill('#c-email', 'demo@example.invalid'); await adm.fill('#c-password', 'senha-incorreta'); await adm.click('dialog [type=submit]'); await adm.waitForFunction(() => document.querySelector('dialog .erro')?.textContent.includes('inválidos'))
// Esquecer neste aparelho não mexe na inscrição
await p.click('.menu [data-id=overview]'); await p.click('[data-acao=esquecer]'); await p.click('dialog [type=submit]'); await p.waitForSelector('#minhas', { state: 'detached' }); await p.reload(); await p.waitForSelector('#v-overview .l-pessoas'); ver((await p.locator('#minhas').count()) === 0 && (await inscritos()) === '9/1', 'esquecer neste aparelho')
await terminar()
