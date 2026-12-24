import test, { before } from 'node:test'
import { strict as a } from 'node:assert'
import worker from '../worker/index.js'
import { abrirBanco, criarAmbiente, raiz } from '../local/servidor-local.mjs'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

const O = 'https://bolao.example'
const PDF = (t) => new Blob(['%PDF-1.4\n' + t], { type: 'application/pdf' })
let banco, env, dono, empresa, rua, seq = 0
// IDs bem diferentes entre si: os quase iguais pedem uma segunda confirmação.
const txid = () => 'E00000000202612221200' + createHash('sha256').update('pix' + ++seq).digest('hex').slice(0, 11).toUpperCase()
async function ir(rota, corpo, { cookie = '', ip = '1.1.1.1', bruto = false, origem = O } = {}) {
  const form = corpo instanceof FormData
  const r = await worker.fetch(new Request(O + rota, { method: corpo ? 'POST' : 'GET', headers: { origin: origem, cookie, 'cf-connecting-ip': ip, ...(corpo && !form ? { 'content-type': 'application/json' } : {}) }, body: form ? corpo : corpo && JSON.stringify(corpo) }), env)
  const base = { s: r.status, h: r.headers, cookie: r.headers.get('set-cookie')?.split(';')[0] }
  return bruto ? { ...base, t: await r.text() } : { ...base, d: await r.json() }
}
function ficha(g, extra = {}) {
  const f = new FormData()
  const n = ++seq
  for (const [k, v] of Object.entries({ group: g.invite, name: 'Pessoa ' + n, pix: 'p' + n + '@example.invalid', amount: '30.00', branch: 'Matriz', sector: 'TI', numbers: '[60,5,4,3,2,1]', receipt: PDF('recibo ' + n), ...extra })) if (v !== null) v instanceof Blob ? f.set(k, v, 'c.pdf') : f.set(k, v)
  return f
}
const painel = async (c = dono) => (await ir('/api/admin', null, { cookie: c })).d
const confirmar = (id, extra = {}, cookie = dono) => ir('/api/paid', { id, paid: true, received: 3000, checked: true, txid: txid(), ...extra }, { cookie })
async function novoGrupo(nome, extra = {}) {
  const { d } = await ir('/api/groups', { name: nome, pix: 'x@example.invalid', pixHolder: 'Titular Teste', deadline: Date.now() + 1e8, ...extra }, { cookie: dono })
  return (await painel()).groups.find((g) => g.id === d.id)
}
const inscrever = async (g, extra, o) => { const r = await ir('/api/join', ficha(g, extra), o); a.equal(r.s, 201, JSON.stringify(r.d)); return (await painel()).participants.find((p) => p.id.toUpperCase().startsWith(r.d.protocol)) }

before(async () => {
  banco = abrirBanco(':memory:')
  env = criarAmbiente(banco, 'segredo')
  a.equal((await ir('/api/setup', { token: 'errado', name: 'Dona', email: 'd@example.invalid', password: 'x'.repeat(12) })).s, 403)
  const r = await ir('/api/setup', { token: 'segredo', name: 'Dona', email: 'd@example.invalid', password: 'senha-da-dona-1' })
  a.equal(r.s, 200); dono = r.cookie
  a.equal((await ir('/api/setup', { token: 'segredo', name: 'Outra', email: 'o@example.invalid', password: 'x'.repeat(12) })).s, 409)
  ;({ groups: [empresa, rua] } = await painel())
})

test('página, política de conteúdo e rotas inexistentes', async () => {
  const p = await ir('/', null, { bruto: true })
  a.equal(p.s, 200); a.match(p.h.get('content-security-policy'), /script-src 'sha256-/)
  a.equal((await ir('/api/nada', null, { cookie: dono })).s, 404)
  a.equal((await ir('/api/logout', {}, { origem: 'https://outro.example' })).s, 403)
})
test('convite: isolamento, renovação e link antigo', async () => {
  a.deepEqual((await ir('/api/overview')).d.groups, [])
  a.deepEqual((await ir('/api/overview?bolao=empresa')).d.groups, []) // instalação nova não aceita ID previsível
  const g = await novoGrupo('Convite')
  a.equal((await ir('/api/overview?bolao=' + g.invite)).d.groups[0].id, g.invite)
  a.ok(!JSON.stringify((await ir('/api/overview?bolao=' + g.invite)).d).includes(g.id))
  banco.sql.prepare('UPDATE boloes SET legacy_link=1 WHERE id=?').run(g.id)
  a.equal((await ir('/api/follow?id=' + g.id)).s, 200)
  const novo = (await ir('/api/invite', { id: g.id }, { cookie: dono })).d.invite
  for (const velho of [g.id, g.invite]) a.equal((await ir('/api/follow?id=' + velho)).s, 404)
  a.equal((await ir('/api/follow?id=' + novo)).s, 200)
})
test('inscrição rejeita entrada inválida', async () => {
  const ruins = [
    { receipt: null }, { receipt: new Blob([], { type: 'application/pdf' }) }, { receipt: new Blob(['texto'], { type: 'application/pdf' }) },
    { receipt: new Blob(['%PDF-1.4'], { type: 'image/png' }) }, { receipt: new Blob(['%PDF-1.4' + 'x'.repeat(5 * 1024 * 1024)], { type: 'application/pdf' }) },
    { numbers: '[1,2,3,4,5]' }, { numbers: '[1,2,3,4,5,6,7]' }, { numbers: '[1,1,2,3,4,5]' }, { numbers: '[0,2,3,4,5,6]' }, { numbers: '[1,2,3,4,5,61]' }, { numbers: 'x' },
    { amount: '0' }, { amount: '-5' }, { amount: 'abc' }, { name: 'A' }, { pix: '' }, { branch: '' }, { sector: '  ' },
  ]
  for (const x of ruins) { const r = await ir('/api/join', ficha(empresa, x)); a.equal(r.s, 400, JSON.stringify(x)); a.ok(r.d.error) }
  a.equal((await ir('/api/join', ficha(empresa, { receipt: new Blob(['%PDF-' + 'x'.repeat(7 * 1024 * 1024)], { type: 'application/pdf' }) }))).s, 413)
  a.equal((await painel()).participants.length, 0)
  a.equal(banco.sql.prepare('SELECT COUNT(*) n FROM local_receipts').get().n, 0)
  const fim = await novoGrupo('Encerrado', { deadline: Date.now() - 1 })
  a.equal((await ir('/api/join', ficha(fim))).s, 409)
})
test('reenvio e envio simultâneo criam uma única inscrição', async () => {
  const g = await novoGrupo('Reenvio')
  const x = { submission: crypto.randomUUID(), name: 'Repetida', pix: 'r@example.invalid', receipt: PDF('um') }
  const rs = await Promise.all(Array.from({ length: 8 }, () => ir('/api/join', ficha(g, x))))
  a.equal(rs.filter((r) => r.s === 201).length, 1)
  a.equal(rs.filter((r) => r.d.repeated).length, 7)
  a.equal(new Set(rs.map((r) => r.d.protocol)).size, 1)
  a.equal((await ir('/api/join', ficha(g, { ...x, amount: '50' }))).s, 409)
  a.equal(banco.sql.prepare("SELECT COUNT(*) n FROM local_receipts WHERE key LIKE ?").get('%' + g.id + '%').n, 1)
})
test('o mesmo Pix não conta duas vezes, nem entre bolões, nem ao mesmo tempo', async () => {
  const g1 = await novoGrupo('Pix 1'), g2 = await novoGrupo('Pix 2')
  const recibo = PDF('igual')
  const p1 = await inscrever(g1, { name: 'Maria', receipt: recibo }), p2 = await inscrever(g2, { name: 'Maria', receipt: recibo })
  a.equal((await painel()).participants.find((p) => p.id === p1.id).duplicates, 1)
  const t = txid()
  const rs = await Promise.all([confirmar(p1.id, { txid: t }), confirmar(p2.id, { txid: t.toLowerCase() })])
  a.deepEqual(rs.map((r) => r.s).sort(), [200, 409])
  a.match(rs.find((r) => r.s === 409).d.error, /já foi usado/)
  const outro = rs[0].s === 409 ? p1 : p2
  const duvida = await confirmar(outro.id) // mesmo arquivo de alguém já confirmado: pede uma segunda confirmação
  a.deepEqual([duvida.s, duvida.d.distinct], [409, true]); a.match(duvida.d.error, /mesmo de Maria/)
  a.equal((await confirmar(outro.id, { distinct: true })).s, 200) // dois pagamentos legítimos da mesma pessoa
  for (const x of [{ txid: 'ABC' }, { checked: false }, { received: 0 }]) a.equal((await confirmar(p1.id, x)).s, 400)
  for (const txid of ['', undefined]) {
    const novo = await inscrever(g1, { amount: '42' })
    a.equal((await confirmar(novo.id, { txid, received: undefined })).s, 200)
    const linha = (await painel()).participants.find(x => x.id === novo.id)
    a.deepEqual([linha.counted, linha.pix_txid], [4200, null])
  }
  // duas pessoas confirmando a mesma inscrição
  const p3 = await inscrever(g1)
  a.deepEqual((await Promise.all([confirmar(p3.id), confirmar(p3.id)])).map((r) => r.s).sort(), [200, 409])
  a.equal((await painel()).audit.filter((x) => x.action === 'Pagamento confirmado' && x.detail.includes(p3.name)).length, 1)
})
test('uma ou duas letras trocadas no ID não passam sem aviso', async () => {
  const g = await novoGrupo('ID parecido'), p1 = await inscrever(g, { name: 'Fábio' }), p2 = await inscrever(g), t = txid()
  a.equal((await confirmar(p1.id, { txid: t })).s, 200)
  const trocado = t.slice(0, -1) + (t.at(-1) === 'X' ? 'Y' : 'X')
  const r = await confirmar(p2.id, { txid: trocado }); a.deepEqual([r.s, r.d.distinct], [409, true]); a.match(r.d.error, /quase igual.*Fábio/)
  a.match((await confirmar(p2.id, { txid: t, distinct: true })).d.error, /já foi usado/) // o ID idêntico nunca passa
  a.equal((await confirmar(p2.id, { txid: trocado, distinct: true })).s, 200)
})
test('com prêmio registrado ninguém entra, nem com o bolão reaberto', async () => {
  const g = await novoGrupo('Premiado'), p = await inscrever(g), c = { cookie: dono }; await confirmar(p.id)
  const f = new FormData(); for (const [k, v] of Object.entries({ group: g.id, amount: '600', games: '1 2 3 4 5 6' })) f.set(k, v)
  a.equal((await ir('/api/purchases', f, c)).s, 201); a.equal((await ir('/api/close', { group: g.id }, c)).s, 201)
  a.equal((await ir('/api/prize', { group: g.id, won: 100000 }, c)).s, 200); a.equal((await ir('/api/reopen', { group: g.id, reason: 'Corrigir setor' }, c)).s, 200)
  const r = await ir('/api/join', ficha(g)); a.equal(r.s, 409); a.match(r.d.error, /resultado/)
  a.equal((await ir('/api/split?id=' + g.invite)).d.confirmed, 1)
  await ir('/api/prize', { group: g.id, won: null }, c); a.equal((await ir('/api/join', ficha(g))).s, 201) // prêmio lançado por engano e apagado
})
test('edição com dados antigos é recusada em vez de devolver a chave Pix anterior', async () => {
  const g = await novoGrupo('Duas janelas'), c = { cookie: dono }
  const seen = Object.fromEntries(['name', 'branch', 'sector', 'pix_key', 'pix_holder', 'deadline', 'prize_estimate', 'company'].map((k) => [k, g[k]]))
  const base = { id: g.id, name: g.name, pix: g.pix_key, pixHolder: g.pix_holder, deadline: g.deadline, prizeEstimate: null, company: false }
  a.equal((await ir('/api/groups', { ...base, pix: 'nova@example.invalid', seen }, c)).s, 200)
  const r = await ir('/api/groups', { ...base, branch: 'Filial', seen }, c); a.equal(r.s, 409); a.match(r.d.error, /alterado enquanto/)
  a.equal((await ir('/api/overview?bolao=' + g.invite)).d.groups[0].pix_key, 'nova@example.invalid')
})
test('reversão exige motivo, libera o ID e fica no histórico', async () => {
  const g = await novoGrupo('Reversão'), p = await inscrever(g), t = txid()
  a.equal((await confirmar(p.id, { txid: t, received: 2500 })).s, 200)
  a.equal((await ir('/api/follow?id=' + g.invite)).d.collected, 2500)
  a.equal((await ir('/api/paid', { id: p.id, paid: false }, { cookie: dono })).s, 400)
  a.equal((await ir('/api/paid', { id: p.id, paid: false, reason: 'Crédito não localizado' }, { cookie: dono })).s, 200)
  a.equal((await ir('/api/follow?id=' + g.invite)).d.collected, 0)
  a.equal((await confirmar(p.id, { txid: t })).s, 200)
  a.ok((await painel()).audit.some((x) => x.action === 'Confirmação revertida' && x.detail.includes('Crédito não localizado')))
})
test('colaborador só alcança o próprio bolão', async () => {
  const g1 = await novoGrupo('Dele'), g2 = await novoGrupo('Alheio')
  const p1 = await inscrever(g1), p2 = await inscrever(g2)
  a.equal((await ir('/api/admins', { name: 'Colaborador', email: 'c@example.invalid', password: 'senha-colab-12', role: 'collaborator', groups: [] }, { cookie: dono })).s, 400)
  const c = await ir('/api/admins', { name: 'Colaborador', email: 'c@example.invalid', password: 'senha-colab-12', role: 'collaborator', groups: [g1.id] }, { cookie: dono })
  a.equal(c.s, 201)
  const cookie = (await ir('/api/login', { email: 'C@example.invalid', password: 'senha-colab-12' })).cookie
  a.equal((await ir('/api/delete-group', { ...g1, confirm: 'EXCLUIR' }, { cookie })).s, 403)
  const d = await painel(cookie)
  a.equal((await ir('/api/logs',null,{cookie})).s,403)
  a.deepEqual(d.groups.map((g) => g.id), [g1.id]); a.ok(d.participants.every((p) => p.bolao_id === g1.id)); a.deepEqual(d.admins, []); a.deepEqual(d.audit, [])
  a.equal((await ir('/api/attachment/' + p1.id, null, { cookie, bruto: true })).s, 200)
  a.equal((await ir('/api/attachment/' + p2.id, null, { cookie })).s, 404)
  a.equal((await ir('/api/attachment/' + p1.id)).s, 401)
  a.equal((await ir('/api/reveal-pix/' + p2.id, {}, { cookie })).s, 404)
  a.equal((await confirmar(p2.id, {}, cookie)).s, 404)
  a.equal((await ir('/api/participant-place', { id: p2.id, branch: 'A', sector: 'B' }, { cookie })).s, 404)
  a.equal((await ir('/api/reject', { id: p2.id, rejected: true, reason: 'Pix não entrou' }, { cookie })).s, 404)
  a.equal((await confirmar(p1.id, {}, cookie)).s, 200)
  a.equal((await ir('/api/plans', { group: g2.id, price: 600, budget: 0, rows: [] }, { cookie })).s, 404)
  a.equal((await ir('/api/export?group=' + g2.id, null, { cookie })).s, 404)
  a.ok(!(await ir('/api/export', null, { cookie, bruto: true })).t.includes(p2.name))
  for (const [r, b] of [['groups', { name: 'x' }], ['invite', { id: g1.id }], ['prize', { group: g1.id }], ['settings', { name: 'Outro nome' }], ['admins', {}], ['close', { group: g1.id }], ['reopen', { group: g1.id }], ['purge-receipts', { group: g1.id }]]) a.equal((await ir('/api/' + r, b, { cookie })).s, 403, r)
  a.equal((await ir('/api/admins', { id: c.d.id, name: 'Colaborador', role: 'collaborator', groups: [g1.id], active: false }, { cookie: dono })).s, 200)
  a.equal((await ir('/api/admin', null, { cookie })).s, 401) // revogação imediata
  a.equal((await ir('/api/login', { email: 'c@example.invalid', password: 'senha-colab-12' })).s, 401)
  const eu = (await painel()).me.id
  a.equal((await ir('/api/admins', { id: eu, name: 'Dona', role: 'owner', active: false }, { cookie: dono })).s, 409)
  // a própria senha só muda por onde a atual é exigida
  a.equal((await ir('/api/admins', { id: eu, name: 'Dona', role: 'owner', active: true, password: 'tomada-da-conta' }, { cookie: dono })).s, 409)
  a.equal((await ir('/api/login', { email: 'd@example.invalid', password: 'tomada-da-conta' })).s, 401)
})
test('60 pessoas na mesma rede; busca e filtro no grupo inteiro com 103', async () => {
  const g = await novoGrupo('Grande')
  for (let i = 1; i <= 103; i++) a.equal((await ir('/api/join', ficha(g, { name: i === 102 ? 'Zélia Única' : 'Colega ' + i }), { ip: '9.9.9.9' })).s, 201, 'inscrição ' + i)
  banco.sql.prepare("UPDATE participants SET paid=1,paid_at=1 WHERE bolao_id=? AND name<>'Zélia Única'").run(g.id)
  const u = '/api/follow?id=' + g.invite
  a.ok(!(await ir(u)).d.people.some((p) => p.name === 'Zélia Única'))
  for (const f of ['&status=pending', '&q=zelia', '&q=UNICA&status=pending']) { const { d } = await ir(u + f); a.equal(d.matched, 1); a.equal(d.people[0].name, 'Zélia Única'); a.equal(d.total, 103) }
  const s = (await ir('/api/split?id=' + g.invite)).d
  a.equal(s.people.length, 102); a.equal(s.collected, 102 * 3000); a.equal(s.people.reduce((x, p) => x + p.amount, 0), s.collected)
  const linhas = async (q) => (await ir('/api/export?group=' + g.id + q, null, { cookie: dono, bruto: true })).t.split('\r\n').length - 1
  a.equal(await linhas(''), 103); a.equal(await linhas('&status=pending'), 1); a.equal(await linhas('&status=paid&q=colega'), 102)
  a.equal((await ir('/api/export')).s, 401)
})
test('todos os nomes aparecem e nada pessoal sai pelo link nem no CSV', async () => {
  const g = await novoGrupo('Privado')
  const p = await inscrever(g, { name: '=SOMA(1)', pix: 'segredo@example.invalid', showName: '0' })
  a.equal((await ir('/api/follow?id=' + g.invite)).d.people[0].name, '=SOMA(1)') // pendente já aparece, mesmo com o campo antigo showName=0
  await confirmar(p.id)
  for (const r of ['overview?bolao=', 'follow?id=', 'split?id=', 'closing?id=', 'bets?id=']) { const { d } = await ir('/api/' + r + g.invite); const t = JSON.stringify(d); a.ok(!/segredo|c\.pdf|E0000/.test(t), r) }
  a.equal((await ir('/api/split?id=' + g.invite)).d.people[0].name, '=SOMA(1)')
  const csv = (await ir('/api/export?group=' + g.id, null, { cookie: dono, bruto: true })).t
  a.ok(!csv.includes('segredo') && !csv.includes('c.pdf') && csv.includes('"\'=SOMA(1)"'))
  a.ok(!JSON.stringify((await painel()).participants).includes('segredo'))
  a.equal((await ir('/api/reveal-pix/' + p.id, {}, { cookie: dono })).d.pix, 'segredo@example.invalid')
})
test('recusar tira a inscrição do grupo e das contas, com motivo e volta', async () => {
  const g = await novoGrupo('Recusa'), c = { cookie: dono }, recibo = PDF('mesmo arquivo')
  const p1 = await inscrever(g, { name: 'Certa', receipt: recibo }), p2 = await inscrever(g, { name: 'Nome Falso', receipt: recibo })
  const recusar = (id, extra = {}, o = c) => ir('/api/reject', { id, rejected: true, reason: 'Pix não entrou', ...extra }, o)
  a.equal((await recusar(p2.id, {}, {})).s, 401); a.equal((await recusar('x')).s, 404)
  for (const x of [{ reason: '' }, { reason: 'não' }, { rejected: 'sim' }]) a.equal((await recusar(p2.id, x)).s, 400)
  a.deepEqual((await Promise.all([recusar(p2.id), recusar(p2.id)])).map((r) => r.s).sort(), [200, 409])
  // some para o grupo: lista, busca, filtro e totais
  const u = '/api/follow?id=' + g.invite
  for (const x of ['', '&q=falso', '&status=pending', '&limit=1&offset=1']) a.ok(!JSON.stringify((await ir(u + x)).d).includes('Nome Falso'), x)
  const v = (await ir(u)).d; a.deepEqual([v.total, v.matched, v.confirmed], [1, 1, 0]); a.equal((await ir(u + '&status=pending')).d.matched, 1)
  // o organizador continua vendo, com motivo; a outra deixa de ser marcada como repetida
  let ps = (await painel()).participants; const r2 = ps.find((p) => p.id === p2.id)
  a.deepEqual([r2.rejected_reason, r2.rejected_by, r2.rejected_at > 0], ['Pix não entrou', 'Dona', true]); a.equal(ps.find((p) => p.id === p1.id).duplicates, 0)
  a.match((await confirmar(p2.id, { distinct: true })).d.error, /recusada/)
  const csv = async (s) => (await ir('/api/export?group=' + g.id + s, null, { ...c, bruto: true })).t
  a.ok((await csv('')).includes('"Recusado"') && (await csv('')).includes('Pix não entrou')); a.ok(!(await csv('&status=pending')).includes('Nome Falso')); a.ok(!(await csv('&status=rejected')).includes('Certa'))
  // paga não pode ser recusada; fechamento não conta a recusada como pendente
  a.equal((await confirmar(p1.id)).s, 200); a.match((await recusar(p1.id)).d.error, /confirmado/)
  const f = new FormData(); for (const [k, x] of Object.entries({ group: g.id, amount: '600', games: '1 2 3 4 5 6' })) f.set(k, x)
  await ir('/api/purchases', f, c); a.equal((await ir('/api/close', { group: g.id }, c)).s, 201)
  a.equal((await painel()).closings.find((x) => x.bolao_id === g.id).pending, 0)
  a.equal((await recusar(p2.id, { rejected: false })).s, 409) // fechado trava
  await ir('/api/reopen', { group: g.id, reason: 'Pix localizado' }, c)
  a.equal((await recusar(p2.id, { rejected: false })).s, 200); a.equal((await recusar(p2.id, { rejected: false })).s, 409)
  a.equal((await ir(u)).d.total, 2); a.equal((await confirmar(p2.id, { distinct: true })).s, 200)
  const h = (await painel()).audit; a.equal(h.filter((x) => x.action === 'Inscrição recusada' && x.detail.includes('Nome Falso') && x.detail.includes('Pix não entrou')).length, 1); a.ok(h.some((x) => x.action === 'Recusa desfeita'))
})
test('filial de inscrição recusada não vira sugestão', async () => {
  const g = await novoGrupo('Sugestões', { company: true }), p = await inscrever(g, { branch: 'Filial Inventada' })
  await ir('/api/reject', { id: p.id, rejected: true, reason: 'Nome falso' }, { cookie: dono })
  a.deepEqual((await ir('/api/overview?bolao=' + g.invite)).d.groups[0].branches, [])
})
test('valor da cota: opcional, validado e mantido na edição', async () => {
  const c = { cookie: dono }, g = await novoGrupo('Cota', { quota: 3000, pixCity: 'São Paulo/SP' })
  a.equal(g.pix_city,'São Paulo/SP')
  a.equal((await ir('/api/overview?bolao=' + g.invite)).d.groups[0].pix_city,'São Paulo/SP')
  a.equal((await ir('/api/join', ficha(g,{amount:'29.99'}))).s,400)
  a.equal((await ir('/api/join', ficha(g,{amount:'30'}))).s,201)
  const ver = async () => (await ir('/api/overview?bolao=' + g.invite)).d.groups[0].quota
  a.equal(await ver(), 3000); a.equal(g.quota, 3000)
  const base = { id: g.id, name: g.name, pix: g.pix_key, pixHolder: g.pix_holder, deadline: g.deadline }
  for (const quota of [0, -1, 1.5, '30', 100000001]) a.equal((await ir('/api/groups', { ...base, quota }, c)).s, 400, String(quota))
  await ir('/api/groups', base, c); a.equal(await ver(), 3000)
  await ir('/api/groups', { ...base, quota: 2000, seen: { quota: 3000 } }, c)
  a.equal((await ir('/api/groups', { ...base, quota: 3000, seen: { quota: 3000 } }, c)).s, 409) // outra pessoa mudou nesse meio-tempo
  a.equal(await ver(), 2000); a.ok((await painel()).audit.some((x) => x.detail.includes('cota: R$ 30,00 → R$ 20,00')))
  await ir('/api/groups', { ...base, quota: null }, c); a.equal(await ver(), null)
  a.equal((await ir('/api/join', ficha(g, { amount: '45' }))).s, 201) // a cota orienta, não impede outro valor
})
test('quem se inscreveu consulta só a própria situação', async () => {
  const g = await novoGrupo('Minha'), outro = await novoGrupo('Outro'), meu = crypto.randomUUID(), alheio = crypto.randomUUID()
  const p = await inscrever(g, { name: 'Eu', submission: meu, pix: 'segredo@example.invalid' }); await inscrever(g, { name: 'Colega', submission: alheio })
  const minhas = (submissions, group = g.invite) => ir('/api/mine', { group, submissions })
  const r = await minhas([meu, crypto.randomUUID()]); a.equal(r.d.mine.length, 1)
  a.deepEqual(r.d.mine[0], { feedbackPending: true, submission: meu, protocol: p.id.slice(0, 8).toUpperCase(), name: 'Eu', amount: 3000, numbers: [1, 2, 3, 4, 5, 60], status: 'pending', reason: null, created: p.created })
  a.ok(!JSON.stringify(r.d).includes('segredo')); a.deepEqual((await minhas([meu], outro.invite)).d.mine, []); a.deepEqual((await minhas([])).d.mine, [])
  await ir('/api/reject', { id: p.id, rejected: true, reason: 'Pix não entrou' }, { cookie: dono }); const x = (await minhas([meu])).d.mine[0]; a.deepEqual([x.status, x.reason], ['rejected', 'Pix não entrou'])
  await ir('/api/reject', { id: p.id, rejected: false }, { cookie: dono }); await confirmar(p.id, { received: 2500 }); const y = (await minhas([meu])).d.mine[0]; a.deepEqual([y.status, y.amount, y.reason], ['paid', 2500, null])
  const novo = (await ir('/api/invite', { id: g.id }, { cookie: dono })).d.invite; a.equal((await minhas([meu])).s, 404); a.equal((await minhas([meu], novo)).d.mine.length, 1) // continua valendo depois de trocar o link
  for (const ruim of ['x', [1], ['curto'], ['%'.repeat(20)], Array(51).fill(meu)]) a.equal((await minhas(ruim, novo)).s, 400)
  a.ok(!JSON.stringify(await painel()).includes(meu))
})
test('cenário de R$ 150,00', async () => {
  const g = await novoGrupo('Cenário')
  for (const [i, v] of [30, 20, 40, 20, 30, 10, 40, 20].entries()) { const p = await inscrever(g, { amount: String(v) }); if (i < 6) await confirmar(p.id, { received: v * 100 }) }
  const d = (await ir('/api/follow?id=' + g.invite)).d
  a.deepEqual([d.total, d.confirmed, d.collected], [8, 6, 15000])
})
test('plano: acima da verba só como rascunho', async () => {
  const b = { group: empresa.id, price: 600, budget: 4500, rows: [{ n: 7, qty: 2 }] }
  a.equal((await ir('/api/plans', b, { cookie: dono })).s, 409)
  a.equal((await ir('/api/plans', { ...b, draft: true }, { cookie: dono })).d.draft, true)
  a.equal((await ir('/api/plans', { ...b, rows: [{ n: 7, qty: 1 }] }, { cookie: dono })).d.draft, false)
  for (const rows of [[{ n: 5, qty: 1 }], [{ n: 21, qty: 1 }], [{ n: 6, qty: 10001 }], [{ n: 6, qty: 1 }, { n: 6, qty: 1 }]]) a.equal((await ir('/api/plans', { ...b, rows }, { cookie: dono })).s, 400)
})
test('fechamento congela, versiona e publica só o permitido', async () => {
  const g = await novoGrupo('Contas'), p = await inscrever(g), extra = await inscrever(g)
  const c = { cookie: dono }
  const fechar = (b = {}) => ir('/api/close', { group: g.id, ...b }, c)
  const comprar = (x) => { const f = new FormData(); for (const [k, v] of Object.entries({ group: g.id, amount: '2400', games: '1 2 3 4 5 6\n7 8 9 10 11 12', ...x })) v instanceof Blob ? f.set(k, v, 'r.pdf') : f.set(k, v); return ir('/api/purchases', f, c) }
  a.equal((await fechar()).s, 409); await confirmar(p.id); a.equal((await fechar()).s, 409)
  const publica = (await comprar({ receipt: PDF('jogo'), shared: '1' })).d.id
  const cara = (await comprar({ amount: '9999' })).d.id
  a.match((await fechar({ acceptPending: true })).d.error, /passam/)
  a.equal((await comprar({ games: '' })).s, 400) // sem jogos, descrição ou comprovante
  a.equal((await ir('/api/purchases/remove', { id: cara, reason: 'Valor errado' }, c)).s, 200)
  a.equal((await comprar({ amount: '300', games: '', description: 'Taxa' })).s, 201)
  a.match((await fechar()).d.error, /pendente/)
  const recibo = (id) => ir('/api/game-receipt/' + id + '?bolao=' + g.invite, null, { bruto: true })
  const apostas = async () => (await ir('/api/bets?id=' + g.invite)).d.bets
  const arquivo = (await apostas())[0].files[0].id
  a.equal((await recibo(arquivo)).s, 200) // o grupo vê antes de fechar
  a.deepEqual((await apostas()).map((x) => [x.amount, x.games.length, x.files.length]), [[2400, 2, 1], [300, 0, 0]])
  a.deepEqual((await Promise.all([fechar({ acceptPending: true }), fechar({ acceptPending: true })])).map((r) => r.s).sort(), [201, 409])
  const f = (await ir('/api/closing?id=' + g.invite)).d.closing
  a.deepEqual([f.version, f.collected, f.spent, f.leftover, f.revising], [1, 3000, 2700, 300, false]); a.equal(f.people, undefined)
  for (const outro of ['', '?bolao=' + rua.invite]) a.equal((await ir('/api/game-receipt/' + arquivo + outro)).s, 404)
  a.equal((await confirmar(extra.id)).s, 409); a.equal((await comprar()).s, 409); a.equal((await ir('/api/join', ficha(g))).s, 409)
  a.equal((await ir('/api/groups', { id: g.id, name: 'x', deadline: 1 }, c)).s, 409)
  a.equal((await ir('/api/reopen', { group: g.id }, c)).s, 400)
  a.equal((await ir('/api/purge-receipts', { group: g.id, confirm: 'sim' }, c)).s, 400)
  a.equal((await ir('/api/reopen', { group: g.id, reason: 'Pagamento atrasado' }, c)).s, 200)
  a.equal((await ir('/api/closing?id=' + g.invite)).d.closing.revising, true)
  a.equal((await ir('/api/purge-receipts', { group: g.id, confirm: 'APAGAR' }, c)).s, 409)
  await confirmar(extra.id); a.equal((await fechar()).s, 201)
  a.equal((await ir('/api/closing?id=' + g.invite)).d.closing.version, 2)
  a.equal((await ir('/api/purge-receipts', { group: g.id, confirm: 'APAGAR' }, c)).d.removed, 2)
  a.equal((await ir('/api/attachment/' + p.id, null, c)).s, 404)
  a.equal((await ir('/api/follow?id=' + g.invite)).d.collected, 6000)
})
test('login: limite por conta, expiração, senha e saída', async () => {
  const tentar = (email, password, ip) => ir('/api/login', { email, password }, { ip })
  let r; for (let i = 0; i < 11; i++) r = await tentar('d@example.invalid', 'errada', '7.7.7.7')
  a.equal(r.s, 429); a.ok(Number(r.h.get('retry-after')) > 0); a.match(r.d.error, /minuto/)
  a.equal((await tentar('outra@example.invalid', 'errada', '7.7.7.7')).s, 401) // colega da mesma rede não é bloqueado
  const s = (await tentar('d@example.invalid', 'senha-da-dona-1', '8.8.8.8')).cookie
  a.equal((await ir('/api/password', { current: 'errada', password: 'senha-nova-123' }, { cookie: s })).s, 403)
  const n = await ir('/api/password', { current: 'senha-da-dona-1', password: 'senha-nova-123' }, { cookie: s })
  a.equal((await ir('/api/admin', null, { cookie: s })).s, 401); a.equal((await ir('/api/admin', null, { cookie: n.cookie })).s, 200)
  dono = n.cookie
  const t = (await tentar('d@example.invalid', 'senha-nova-123', '8.8.8.9')).cookie
  await ir('/api/logout', {}, { cookie: t }); a.equal((await ir('/api/admin', null, { cookie: t })).s, 401)
  const e = (await tentar('d@example.invalid', 'senha-nova-123', '8.8.8.9')).cookie
  banco.sql.exec('UPDATE sessions SET expires=1'); a.equal((await ir('/api/admin', null, { cookie: e })).s, 401)
  dono = (await tentar('d@example.invalid', 'senha-nova-123', '8.8.8.10')).cookie
})
test('comprovante da aposta entra e sai com o bolão fechado e só no próprio grupo', async () => {
  const g = await novoGrupo('Comprovantes'), p = await inscrever(g); await confirmar(p.id)
  const mandar = (rota, campos, cookie = dono) => { const f = new FormData(); for (const [k, v] of Object.entries(campos)) v instanceof Blob ? f.set(k, v, 'bilhete.pdf') : f.set(k, v); return ir(rota, f, { cookie }) }
  const compra = (await mandar('/api/purchases', { group: g.id, amount: '600', receipt: PDF('só a foto') })).d.id // sem digitar jogos
  a.equal((await ir('/api/close', { group: g.id }, { cookie: dono })).s, 201)
  a.equal((await mandar('/api/purchases/file', { purchase: compra, receipt: PDF('dois') })).s, 201)
  a.equal((await mandar('/api/purchases/file', { purchase: compra })).s, 400); a.equal((await mandar('/api/purchases/file', { purchase: 'x', receipt: PDF('x') })).s, 404)
  a.equal((await mandar('/api/purchases/file', { purchase: compra, receipt: PDF('x') }, '')).s, 401)
  const ver = async () => (await ir('/api/bets?id=' + g.invite)).d.bets[0].files
  const [um, dois] = await ver(); a.equal((await ver()).length, 2)
  a.equal((await ir('/api/purchases/file/remove', { id: um.id }, { cookie: dono })).s, 200)
  a.deepEqual((await ver()).map((x) => x.id), [dois.id]); a.equal((await ir('/api/game-receipt/' + um.id + '?bolao=' + g.invite)).s, 404)
  a.equal((await ir('/api/closing?id=' + g.invite)).d.closing.version, 1)
  for (let i = 0; i < 19; i++) a.equal((await mandar('/api/purchases/file', { purchase: compra, receipt: PDF('n' + i) })).s, 201)
  a.equal((await mandar('/api/purchases/file', { purchase: compra, receipt: PDF('demais') })).s, 409)
  a.ok((await painel()).audit.some((x) => x.action === 'Comprovante da aposta removido'))
})
test('bolão de empresa pede filial e setor; os outros ignoram', async () => {
  const c = { cookie: dono }
  a.deepEqual((await painel()).groups.filter((g) => ['empresa', 'rua'].includes(g.id)).map((g) => [g.id, g.company]), [['empresa', 1], ['rua', 0]])
  const comum = await novoGrupo('Vizinhança'), p0 = await inscrever(comum); a.deepEqual([p0.branch, p0.sector], ['', ''])
  a.equal((await ir('/api/overview?bolao=' + comum.invite)).d.groups[0].company, false); a.ok(!('branch' in (await ir('/api/follow?id=' + comum.invite)).d.people[0]))
  const g = await novoGrupo('Transportadora', { company: true, branch: 'Matriz' })
  for (const x of [{ branch: null }, { sector: null }]) { const r = await ir('/api/join', ficha(g, x)); a.equal(r.s, 400); a.match(r.d.error, /filial|setor/) }
  const p = await inscrever(g, { name: 'Ana', branch: '  Filial   Norte ', sector: 'Operação' }); a.deepEqual([p.branch, p.sector], ['Filial Norte', 'Operação'])
  await inscrever(g, { name: 'Beto', branch: 'Matriz', sector: 'Financeiro' })
  const v = (await ir('/api/overview?bolao=' + g.invite)).d.groups[0]; a.deepEqual([v.company, v.branches, v.sectors], [true, ['Filial Norte', 'Matriz'], ['Financeiro', 'Operação']])
  const busca = async (q) => (await ir('/api/follow?id=' + g.invite + '&q=' + encodeURIComponent(q))).d.people.map((x) => x.name)
  a.deepEqual(await busca('operacao'), ['Ana']); a.deepEqual(await busca('norte'), ['Ana']); a.deepEqual(await busca('financeiro'), ['Beto'])
  const csv = (await ir('/api/export?group=' + g.id + '&q=norte', null, { ...c, bruto: true })).t.split('\r\n'); a.equal(csv.length, 2); a.ok(csv[0].includes('"Filial";"Setor"') && csv[1].includes('"Ana";"Filial Norte";"Operação"'))
  // correção pelo organizador, com histórico, só em bolão permitido
  a.equal((await ir('/api/participant-place', { id: p.id, branch: 'Filial Sul', sector: '' }, c)).s, 400); a.equal((await ir('/api/participant-place', { id: 'x', branch: 'A', sector: 'B' }, c)).s, 404); a.equal((await ir('/api/participant-place', { id: p.id, branch: 'A', sector: 'B' })).s, 401)
  a.equal((await ir('/api/participant-place', { id: p.id, branch: 'Filial Sul', sector: 'Frota' }, c)).s, 200); a.deepEqual((await ir('/api/follow?id=' + g.invite)).d.people.map((x) => x.branch), ['Filial Sul', 'Matriz'])
  a.ok((await painel()).audit.some((x) => x.action === 'Filial e setor alterados' && x.detail.includes('Filial Norte, Operação → Filial Sul, Frota')))
  // editar sem o campo mantém a opção; desligar deixa de pedir e de mostrar
  const base = { id: g.id, name: g.name, pix: 'x@example.invalid', pixHolder: 'Titular Teste', deadline: Date.now() + 1e8 }
  await ir('/api/groups', base, c); a.equal((await ir('/api/overview?bolao=' + g.invite)).d.groups[0].company, true)
  await ir('/api/groups', { ...base, company: false }, c); a.equal((await ir('/api/join', ficha(g, { branch: null, sector: null }))).s, 201); a.ok(!JSON.stringify((await ir('/api/follow?id=' + g.invite)).d).includes('Frota'))
})
test('prêmio anunciado e ganho chegam ao grupo', async () => {
  const g = await novoGrupo('Prêmio', { prizeEstimate: 100000000 }), c = { cookie: dono }
  const ver = async () => (await ir('/api/overview?bolao=' + g.invite)).d.groups[0]
  a.equal((await ver()).prize_estimate, 100000000); a.equal((await ver()).prize_won, null)
  const base = { id: g.id, name: 'Prêmio', pix: 'x@example.invalid', pixHolder: 'Titular Teste', deadline: Date.now() + 1e8 }
  await ir('/api/groups', base, c); a.equal((await ver()).prize_estimate, 100000000) // edição sem o campo não apaga
  await ir('/api/groups', { ...base, prizeEstimate: null }, c); a.equal((await ver()).prize_estimate, null)
  for (const x of [{ won: -1 }, { won: 1.5 }, { won: '10' }, { estimate: 0 }, { estimate: 1e14 }]) a.equal((await ir('/api/prize', { group: g.id, ...x }, c)).s, 400, JSON.stringify(x))
  a.equal((await ir('/api/prize', { group: 'x', won: 1 }, c)).s, 404)
  a.equal((await ir('/api/prize', { group: g.id, estimate: 5000, won: 100001 }, c)).s, 200)
  const v = await ver(); a.deepEqual([v.prize_estimate, v.prize_won], [5000, 100001]); a.ok(v.prize_won_at > 0)
  await ir('/api/prize', { group: g.id, estimate: 5000, won: 0 }, c); a.equal((await ver()).prize_won, 0)
  await ir('/api/prize', { group: g.id }, c); a.deepEqual([(await ver()).prize_estimate, (await ver()).prize_won, (await ver()).prize_won_at], [null, null, null])
})
test('nome do sistema aparece na página, na aba e na prévia do link', async () => {
  const c = { cookie: dono }, g = await novoGrupo('Bolão <b>"X"</b>')
  const ler = async (u) => (await ir(u, null, { bruto: true })).t
  a.match(await ler('/'), /<title>Bolão Fácil<\/title>/)
  for (const name of ['', 'A', 'x'.repeat(41)]) a.equal((await ir('/api/settings', { name }, c)).s, 400)
  a.equal((await ir('/api/settings', { name: ' Sorte  & Cia <i> ' }, c)).d.name, 'Sorte & Cia <i>')
  a.equal((await ir('/api/overview')).d.brand, 'Sorte & Cia <i>'); a.equal((await painel()).brand, 'Sorte & Cia <i>')
  const p = await ler('/?bolao=' + g.invite)
  a.ok(p.includes('<title>Bolão &#60;b&#62;&#34;X&#34;&#60;/b&#62; | Sorte &#38; Cia &#60;i&#62;</title>')); a.ok(!p.includes('%NOME%') && !p.includes('Cia <i>'))
  a.ok(p.includes(O + '/icone.png')); const i = await ir('/icone.png', null, { bruto: true }); a.equal(i.h.get('content-type'), 'image/png')
  const r = await ir('/?bolao=' + g.invite, null, { bruto: true }) // o script continua igual ao autorizado
  a.ok(r.h.get('content-security-policy').includes(createHash('sha256').update(r.t.match(/<script type="module">([\s\S]*)<\/script>/)[1]).digest('base64')))
  await ir('/api/settings', { name: 'Bolão Fácil' }, c)
})
test('falha interna vira 500 sem detalhes', async () => {
  const log = console.error; console.error = () => {}
  const r = await worker.fetch(new Request(O + '/api/follow?id=x'), { DB: { prepare() { throw Error('segredo interno') } } })
  console.error = log
  a.equal(r.status, 500); a.ok(!(await r.text()).includes('segredo'))
})
test('banco anterior à public_details migra sem expor dados antigos', async () => {
  const { DatabaseSync } = await import('node:sqlite')
  const { mkdtempSync, rmSync } = await import('node:fs'); const { tmpdir } = await import('node:os'); const { join } = await import('node:path')
  const dir = mkdtempSync(join(tmpdir(), 'bolao-')), arq = join(dir, 'b.sqlite')
  const v = abrirBanco(arq, { ate: '0004' })
  v.sql.exec("INSERT INTO admins VALUES('a','v@example.invalid','Antigo','s','h');INSERT INTO boloes(id,name,deadline) VALUES('empresa','Antigo',1)")
  for (const [i, pago] of [[1, 1], [2, 0]]) v.sql.exec(`INSERT INTO participants(id,bolao_id,name,pix,amount,numbers,paid,created) VALUES('p${i}','empresa','Nome Secreto','pix',${i}000,'[1,2,3,4,5,6]',${pago},${i})`)
  v.sql.close()
  const n = abrirBanco(arq); const antes = env; env = criarAmbiente(n, 'x')
  a.deepEqual(n.aplicadas, ['0005_public_details.sql', '0006_convites_e_papeis.sql', '0007_conferencia.sql', '0008_historico.sql', '0009_fechamento.sql', '0010_nome_premio_comprovantes.sql', '0011_empresa.sql', '0012_cota_e_recusa.sql', '0013_pix.sql', '0014_banco.sql','0015_avaliacoes.sql'])
  const f = (await ir('/api/follow?id=empresa')).d, s = (await ir('/api/split?id=empresa')).d
  env = antes
  a.deepEqual([f.total, f.confirmed, f.collected], [2, 1, 1000]); a.deepEqual(f.people[0], { name: null, amount: null, numbers: null, paid: 1 })
  a.deepEqual([s.people.length, s.privateCount, s.privateCollected], [0, 1, 1000])
  a.equal(n.sql.prepare('SELECT role FROM admins').get().role, 'owner'); a.equal(n.sql.prepare('SELECT length(invite) n FROM boloes').get().n, 32)
  n.sql.close(); rmSync(dir, { recursive: true })
})
test('as migrações chegam ao pacote de publicação', () => {
  for (const f of banco.aplicadas) a.equal(readFileSync(raiz + 'dist/.openai/drizzle/' + f, 'utf8'), readFileSync(raiz + 'drizzle/' + f, 'utf8'))
  a.equal(banco.aplicadas.length, 16)
})

test('exclusão completa e isolada de bolão', async () => {
  const g = await novoGrupo('Excluir teste'), outro = await novoGrupo('Preservar teste')
  const p = await inscrever(g), salvo = await inscrever(outro)
  const atual = (await painel()).groups.find(x => x.id === g.id)
  const apagar = extra => ir('/api/delete-group', { id:g.id, name:g.name, revision:atual.revision, confirm:'EXCLUIR', ...extra }, {cookie:dono})
  const ler = id => banco.sql.prepare('SELECT attachment_key FROM participants WHERE id=?').get(id)?.attachment_key
  const chave = ler(p.id)
  a.ok(await env.BUCKET.get(chave))
  a.equal((await apagar({confirm:''})).s,400)
  a.equal((await apagar({revision:-1})).s,409)
  a.ok(ler(p.id))
  a.equal((await apagar()).s,200)
  a.equal(await env.BUCKET.get(chave),null)
  a.ok(await env.BUCKET.get(ler(salvo.id)))
  a.ok(!(await painel()).groups.some(x=>x.id===g.id))
  for (const t of ['participants','audit_log','admin_groups','game_plans','plan_settings','purchases','closings'])
    a.equal(banco.sql.prepare('SELECT count(*) n FROM '+t+' WHERE bolao_id=?').get(g.id).n,0)
})

test('chaves Pix com DDI, CPF e código sem valor', async () => {
  const {runInNewContext} = await import('node:vm')
  const ctx = {}
  runInNewContext(readFileSync(raiz+'src/comum/chaves.js','utf8'),ctx)
  runInNewContext(readFileSync(raiz+'src/pagina/js/pix.js','utf8'),ctx)
  for (const tel of ['11912345678','(11) 91234-5678','5511912345678','+5511912345678'])
    a.equal(ctx.telefonePix(tel,'BR'),'+5511912345678')
  a.equal(ctx.telefonePix('912345678','PT'),'+351912345678')
  a.equal(ctx.telefonePix('+351912345678','BR'),'')
  const g={pix_key:'11912345678',pix_holder:'Teste',pix_city:'São Paulo/SP',quota:1000}
  a.equal(ctx.gerarPix(g,1000),'')
  g.pix_key='52998224725'
  a.ok(ctx.gerarPix(g,null).includes('011152998224725'))
  g.pix_key='+5511912345678'
  a.ok(ctx.gerarPix(g,1000).includes('5303986540510.005802BR'))
  a.ok(ctx.gerarPix(g,null).includes('53039865802BR'))
})

test('tipos de chave do bolão e rejeição de formatos incompatíveis',async()=>{
  for(const [pixType,pix,esperado] of [
    ['cnpj','04.252.011/0001-10','04252011000110'],
    ['cnpj','12.ABC.345/01DE-35','12ABC34501DE35'],
    ['cpf','529.982.247-25','52998224725'],
    ['email','Teste@EXAMPLE.invalid','teste@example.invalid'],
    ['tel','+5511912345678','+5511912345678'],
    ['evp','123E4567-E89B-12D3-A456-426655440000','123e4567-e89b-12d3-a456-426655440000']
  ]) {
    const g=await novoGrupo('Teste '+pixType,{pix,pixType})
    a.equal(g.pix_key,esperado)
    const b={id:g.id,name:g.name,deadline:g.deadline,pixHolder:g.pix_holder,pixType,pix:pixType==='email'?'sem-arroba':'teste@example.invalid'}
    a.equal((await ir('/api/groups',b,{cookie:dono})).s,400)
  }
})

test('banco recebedor por bolão no cadastro e no convite', async () => {
  const g = await novoGrupo('Banco teste',{pixBank:' Banco A '})
  const ver = async () => (await ir('/api/overview?bolao='+g.invite)).d.groups[0].pix_bank
  a.equal(g.pix_bank,'Banco A')
  a.equal(await ver(),'Banco A')
  const editar = dados => ir('/api/groups',{id:g.id,name:g.name,deadline:g.deadline,pix:g.pix_key,pixHolder:g.pix_holder,...dados},{cookie:dono})
  a.equal((await editar({pixBank:'Banco B'})).s,200)
  a.equal((await editar({seen:{pix_bank:'Banco A'}})).s,409)
  a.equal((await editar({})).s,200)
  a.equal(await ver(),'Banco B')
  a.equal((await editar({pixBank:''})).s,200)
  a.equal(await ver(),'')
})

test('avaliação pendente, única, sem identificação e isolada por bolão',async()=>{
  const g=await novoGrupo('Pesquisa'), h=await novoGrupo('Outro grupo'), submission=crypto.randomUUID()
  await inscrever(g,{submission})
  const avaliar=extra=>ir('/api/feedback',{group:g.invite,submission,score:5,suggestion:'Mais opções',...extra})
  const pendente=async()=> (await ir('/api/mine',{group:g.invite,submissions:[submission]})).d.mine[0].feedbackPending
  a.equal(await pendente(),true)
  for(const score of [0,6,2.5,null,'4']) a.equal((await avaliar({score})).s,400)
  a.equal((await avaliar({suggestion:'a'.repeat(501)})).s,400)
  a.equal((await avaliar({group:h.invite})).s,404)
  const r=await Promise.all([avaliar(),avaliar()])
  a.equal(r.filter(x=>x.d.already).length,1)
  a.equal(await pendente(),false)
  a.deepEqual((await painel()).feedback.filter(x=>x.bolao_id===g.id),[{bolao_id:g.id,score:5,suggestion:'Mais opções'}])
  const atual=(await painel()).groups.find(x=>x.id===g.id)
  a.equal((await ir('/api/delete-group',{id:g.id,name:g.name,revision:atual.revision,confirm:'EXCLUIR'},{cookie:dono})).s,200)
  a.ok(!(await painel()).feedback.some(x=>x.bolao_id===g.id))
})

test('resposta perdida consulta protocolo sem repetir inscrição',async()=>{
  const {runInNewContext}=await import('node:vm')
  const ctx={AbortController,setTimeout,clearTimeout}
  runInNewContext(readFileSync(raiz+'src/pagina/js/confirmarEnvio.js','utf8'),ctx)
  const g=await novoGrupo('Resposta perdida'), submission=crypto.randomUUID(), d=ficha(g,{submission})
  let posts=0
  const chamar=async(path,opts)=>{
    if(path==='/api/join'){
      posts++
      a.equal((await ir(path,opts.body)).s,201)
      throw {rede:true}
    }
    return (await ir(path,JSON.parse(opts.body))).d
  }
  const r=await ctx.confirmarEnvio(d,()=>{},chamar)
  a.ok(r.protocol && r.recuperado && r.feedbackPending)
  a.equal(posts,1)
  a.equal((await painel()).participants.filter(p=>p.bolao_id===g.id).length,1)
  await a.rejects(ctx.confirmarEnvio(d,()=>{},async()=>{throw {rede:true}}),/Não foi possível confirmar/)
  await a.rejects(ctx.confirmarEnvio(d,()=>{},async path=>path==='/api/join'?{}:{mine:[]}),/Ainda não encontramos/)
  await a.rejects(ctx.confirmarEnvio(d,()=>{},async()=>{throw Object.assign(new Error('Validação'),{status:400})}),/Validação/)
})
