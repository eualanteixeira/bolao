// Inicia a cópia local real em uma pasta temporária, reinicia e compara os dados.
import test from 'node:test'
import { strict as a } from 'node:assert'
import { spawn } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, rmSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { request } from 'node:http'
import { DatabaseSync } from 'node:sqlite'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { createServer } from 'node:net'
import { raiz, abrirBanco } from '../local/servidor-local.mjs'

test('dados sobrevivem ao reinício', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'bolao-'))
  const s = createServer().listen(0, '127.0.0.1'); await once(s, 'listening'); const porta = s.address().port; s.close(); await once(s, 'close')
  const O = 'http://127.0.0.1:' + porta
  let filho, cookie = ''
  const ligar = async () => { filho = spawn(process.execPath, ['local/iniciar.mjs'], { cwd: dir, env: { ...process.env, BOLAO_PORT: String(porta) } }); let t = ''; for await (const x of filho.stdout) { t += x; if (t.includes('Ctrl+C')) break } return t }
  const desligar = async () => { if (!filho || filho.exitCode !== null || filho.signalCode) return; const f = once(filho, 'exit'); filho.kill('SIGTERM'); await f }
  const post = async (r, b) => { const form = b instanceof FormData; const x = await fetch(O + r, { method: 'POST', headers: { origin: O, cookie, ...(form ? {} : { 'content-type': 'application/json' }) }, body: form ? b : JSON.stringify(b) }); a.ok(x.ok, r + ' ' + x.status); if (x.headers.has('set-cookie')) cookie = x.headers.get('set-cookie').split(';')[0]; return x.json() }
  const painel = async () => (await fetch(O + '/api/admin', { headers: { cookie } })).json()
  try {
    for (const p of ['worker', 'drizzle', 'local', 'package.json']) cpSync(join(raiz, p), join(dir, p), { recursive: true })
    // Começa com um banco da versão 12, para testar também a cópia de segurança.
    mkdirSync(join(dir, 'dados-locais'))
    abrirBanco(join(dir, 'dados-locais/bolao.sqlite'), { ate: '0005' }).sql.close()
    const token = (await ligar()).match(/código temporário:\n(\S+)/)[1]
    a.ok(readdirSync(join(dir, 'dados-locais')).some((f) => f.startsWith('antes-da-v14.3-')))
    const acesso = { email: 'q@example.invalid', password: 'senha-de-teste-1' }
    await post('/api/setup', { ...acesso, name: 'Teste', token })
    const g = (await painel()).groups[0]
    const f = new FormData(); for (const [k, v] of Object.entries({ group: g.invite, name: 'Teste A', pix: 'a@example.invalid', amount: '25.50', branch: 'Matriz', sector: 'TI', numbers: '[1,2,3,4,5,60]' })) f.set(k, v)
    f.set('receipt', new Blob(['%PDF-1.4 teste'], { type: 'application/pdf' }), 't.pdf')
    await post('/api/join', f)
    const p = (await painel()).participants[0]
    await post('/api/paid', { id: p.id, paid: true, received: 2550, checked: true, txid: 'E00000000202612221200ABCDEFGHIJK' })
    await post('/api/plans', { group: g.id, price: 600, budget: 2550, rows: [{ n: 6, qty: 4 }] })
    await desligar(); a.ok(!(await ligar()).includes('código temporário'))
    await post('/api/login', acesso)
    const d = await painel()
    a.equal(d.participants[0].paid, 1); a.equal(d.plans[0].quantity, 4)
    a.equal(await (await fetch(O + '/api/attachment/' + p.id, { headers: { cookie } })).text(), '%PDF-1.4 teste')
  } finally { await desligar(); rmSync(dir, { recursive: true, force: true }) }
})
test('modo VPS: endereço público, cookie seguro, pasta própria e cópia do banco', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'bolao-vps-'))
  const s = createServer().listen(0, '127.0.0.1'); await once(s, 'listening'); const porta = s.address().port; s.close(); await once(s, 'close')
  const env = { ...process.env, BOLAO_PORT: String(porta), BOLAO_URL: 'https://bolao.example', BOLAO_DADOS: dir }
  const pedir = (rota, { host = 'bolao.example', corpo, ...h } = {}) => new Promise((ok, nao) => {
    const r = request({ host: '127.0.0.1', port: porta, path: rota, method: corpo ? 'POST' : 'GET', headers: { host, ...(corpo ? { 'content-type': 'application/json' } : {}), ...h } }, async (x) => { let t = ''; for await (const p of x) t += p; ok({ s: x.statusCode, h: x.headers, t }) })
    r.on('error', nao); r.end(corpo && JSON.stringify(corpo))
  })
  const filho = spawn(process.execPath, [join(raiz, 'local/iniciar.mjs')], { env })
  try {
    let t = ''; for await (const x of filho.stdout) { t += x; if (t.includes('Pronto.')) break }
    const token = t.match(/código temporário:\n(\S+)/)[1]
    const inicio = await pedir('/')
    a.equal(inicio.s, 200); a.match(inicio.t, /https:\/\/bolao\.example\/icone\.png/)
    a.equal((await pedir('/', { host: '127.0.0.1:' + porta })).s, 403)
    const corpo = { token, name: 'Teste', email: 'v@example.invalid', password: 'senha-de-teste-1' }
    a.equal((await pedir('/api/setup', { corpo, origin: 'http://bolao.example' })).s, 403)
    const r = await pedir('/api/setup', { corpo, origin: 'https://bolao.example' })
    a.equal(r.s, 200); const [cookie] = r.h['set-cookie']
    a.match(cookie, /^__Host-bolao=.*; Secure; HttpOnly/)
    a.equal((await pedir('/api/admin', { cookie: cookie.split(';')[0] })).s, 200)
    // O limite de tentativas separa cada endereço informado pela Cloudflare.
    const errar = (ip) => pedir('/api/login', { corpo: { email: 'v@example.invalid', password: 'errada' }, origin: 'https://bolao.example', 'cf-connecting-ip': ip })
    for (let i = 0; i < 10; i++) a.equal((await errar('203.0.113.1')).s, 401)
    a.equal((await errar('203.0.113.1')).s, 429); a.equal((await errar('203.0.113.2')).s, 401)
    const saude = async (url) => (await once(spawn(process.execPath, [join(raiz, 'local/saude.mjs')], { env: { ...env, BOLAO_URL: url } }), 'exit'))[0]
    a.equal(await saude(env.BOLAO_URL), 0); a.equal(await saude('https://outro.example'), 1)
    // Cópia com o sistema ligado, guardando só as 7 mais recentes.
    const copias = join(dir, 'copias'); mkdirSync(copias)
    for (let i = 1; i <= 8; i++) writeFileSync(join(copias, 'copia-2020-01-0' + i + '-00-00-00.sqlite'), '')
    writeFileSync(join(copias, 'minha.sqlite'), '')
    const c = spawn(process.execPath, [join(raiz, 'local/copia.mjs')], { env }); a.equal((await once(c, 'exit'))[0], 0)
    const feitas = readdirSync(copias).filter((f) => f.startsWith('copia-')).sort()
    a.equal(feitas.length, 7); a.ok(readdirSync(copias).includes('minha.sqlite'))
    const b = new DatabaseSync(join(copias, feitas.at(-1))); a.equal(b.prepare('SELECT email FROM admins').get().email, 'v@example.invalid'); b.close()
  } finally { if (filho.exitCode === null) { const f = once(filho, 'exit'); filho.kill('SIGTERM'); await f } rmSync(dir, { recursive: true, force: true }) }
})
test('endereço público sem https é recusado', async () => {
  const f = spawn(process.execPath, [join(raiz, 'local/iniciar.mjs')], { env: { ...process.env, BOLAO_URL: 'http://bolao.example', BOLAO_DADOS: join(tmpdir(), 'nao-deve-existir') } })
  a.notEqual((await once(f, 'exit'))[0], 0)
  const g = spawn(process.execPath, [join(raiz, 'local/iniciar.mjs')], { env: { ...process.env, BOLAO_ESCUTA: '0.0.0.0', BOLAO_DADOS: join(tmpdir(), 'nao-deve-existir') } })
  a.notEqual((await once(g, 'exit'))[0], 0)
})
test('nenhum segredo ou dado de uso no pacote', () => {
  a.match(readFileSync(raiz + '.openai/hosting.json', 'utf8'), /SUBSTITUA/)
  a.match(readFileSync(raiz + '.gitignore', 'utf8'), /dados-locais/)
})

test('logs separados, acesso, filtros, privacidade e expiração',async()=>{
  const {abrirLogs}=await import('../local/logs.mjs')
  const {servir,criarAmbiente}=await import('../local/servidor-local.mjs')
  const pasta=mkdtempSync(join(tmpdir(),'teste-registros-'))
  const banco=abrirBanco(':memory:'), env=criarAmbiente(banco,'teste')
  env.logs=abrirLogs(pasta)
  const {servidor,origem}=await servir(env,0)
  try {
    const codigo='ABCD1234ABCD1234'
    const post=(url,b)=>fetch(origem+url,{method:'POST',headers:{origin:origem,'content-type':'application/json','x-tentativa':codigo,'user-agent':'Android Chrome sigiloso'},body:JSON.stringify(b)})
    const setup=await post('/api/setup',{token:'teste',name:'Teste',email:'teste@example.invalid',password:'1234567890abcdefgh'})
    const cookie=setup.headers.get('set-cookie').split(';')[0]
    a.equal((await fetch(origem+'/api/logs')).status,401)
    a.equal((await post('/api/evento',{etapa:'anexo_pronto',extra:'sigiloso'})).status,200)
    a.equal((await post('/api/evento',{etapa:'sigiloso'})).status,400)
    await post('/api/join?chave=sigiloso',{pix:'sigiloso'})
    const leitura=await fetch(origem+'/api/logs?codigo='+codigo,{headers:{cookie}})
    const dados=await leitura.json()
    a.ok(dados.itens.some(x=>x.etapa==='anexo_pronto'&&x.sistema==='Android'))
    a.ok(dados.itens.some(x=>x.etapa==='upload_recebido'))
    a.ok(dados.itens.some(x=>x.rota==='join'&&x.nivel==='WARN'))
    a.ok(!JSON.stringify(env.logs.listar(new URLSearchParams())).includes('sigiloso'))
    a.equal(banco.sql.prepare("SELECT count(*) n FROM sqlite_schema WHERE name='eventos'").get().n,0)
    const admin=async()=> (await fetch(origem+'/api/admin',{headers:{cookie}})).json()
    const consultar=async busca=>(await (await fetch(origem+'/api/logs',{method:'POST',headers:{origin:origem,cookie,'content-type':'application/json'},body:JSON.stringify({busca,somente:'1'})})).json()).itens
    const g=(await admin()).groups[0]
    const ctx={group:g.invite,name:'João Teste',empresa:'Equipe A',branch:'Matriz',sector:'TI',valor:2550,numbers:[1,2,3,4,5,60],finalPix:'xy',anexo:'ausente'}
    a.equal((await post('/api/evento',{etapa:'envio_falhou',tentativa:ctx})).status,200)
    a.equal((await consultar('joao'))[0].pessoa.anexo,'ausente')
    const f=new FormData()
    for(const [k,v] of Object.entries({...ctx,pix:'privado@example.invalid',amount:'25.50',numbers:JSON.stringify(ctx.numbers)}))f.set(k,v)
    f.set('receipt',new Blob(['%PDF-1.4 teste'],{type:'application/pdf'}),'privado.pdf')
    const envio=await fetch(origem+'/api/join',{method:'POST',headers:{origin:origem,'x-tentativa':codigo},body:f})
    a.equal(envio.status,201)
    const itens=await consultar('joao')
    a.equal(itens.length,1)
    a.equal(itens[0].resultado,'Inscrição salva')
    a.equal(itens[0].pessoa.pix,'••••id')
    a.equal(itens[0].pessoa.anexo,'validado')
    a.ok(!JSON.stringify(itens).includes('privado'))
    env.logs.removerGrupo(g.id)
    a.equal((await consultar('joao')).length,0)
    env.logs.fechar()
    const db=new DatabaseSync(join(pasta,'logs.sqlite'))
    db.exec('UPDATE eventos SET at=1')
    db.close()
    env.logs=abrirLogs(pasta)
    a.equal(env.logs.listar(new URLSearchParams()).length,0)
    env.logs.fechar()
    env.logs=undefined
    a.equal((await fetch(origem+'/api/admin',{headers:{cookie}})).status,200)
    a.equal((await fetch(origem+'/api/logs',{headers:{cookie}})).status,503)
  }finally{servidor.close();env.logs?.fechar();banco.sql.close();rmSync(pasta,{recursive:true,force:true})}
})
