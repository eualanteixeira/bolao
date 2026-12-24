// Demonstração com pessoas fictícias. Tudo em memória: some ao encerrar.
import { abrirBanco, criarAmbiente, servir } from './servidor-local.mjs'
const banco = abrirBanco(':memory:')
const { origem } = await servir(criarAmbiente(banco, 'demo'), Number(process.env.BOLAO_PORT || 8788))
let cookie = ''
export const post = async (rota, corpo) => {
  const form = corpo instanceof FormData
  const r = await fetch(origem + rota, { method: 'POST', headers: { origin: origem, cookie, ...(form ? {} : { 'content-type': 'application/json' }) }, body: form ? corpo : JSON.stringify(corpo) })
  const d = await r.json()
  if (!r.ok) throw Error(rota + ': ' + d.error)
  if (r.headers.has('set-cookie')) cookie = r.headers.get('set-cookie').split(';')[0]
  return d
}
const painel = async () => (await fetch(origem + '/api/admin', { headers: { cookie } })).json()
const acesso = { email: 'demo@example.invalid', password: 'demonstracao-local' }
await post('/api/setup', { ...acesso, name: 'Organizador Demo', token: 'demo' })
await post('/api/groups', { id: 'empresa', name: 'Bolão da Empresa (demonstração)', branch: 'Matriz', sector: 'Logística', pix: 'demo@example.invalid', pixHolder: 'Titular Fictício', deadline: Date.now() + 3 * 86400000, prizeEstimate: 100000000 })
await post('/api/groups', { id: 'rua', name: 'Bolão da Rua (demonstração)', quota: 2000, branch: 'Rua de casa', sector: '', pix: 'rua@example.invalid', pixHolder: 'Titular Fictício', deadline: Date.now() + 5 * 86400000 })
const convite = (await painel()).groups.find((g) => g.id === 'empresa').invite
const nomes = ['Ana Exemplo', 'Bruno Exemplo', 'Carla Exemplo', 'Davi Exemplo', 'Elisa Exemplo', 'Fábio Exemplo', 'Gabriela Exemplo', 'Hugo Exemplo']
for (const [i, v] of [30, 20, 40, 20, 30, 10, 40, 20].entries()) {
  const f = new FormData()
  for (const [k, x] of Object.entries({ group: convite, name: nomes[i], pix: 'pessoa' + i + '@example.invalid', amount: String(v), branch: ['Matriz', 'Filial Norte'][i % 2], sector: ['Logística', 'Financeiro', 'TI'][i % 3], numbers: JSON.stringify([1 + i, 12 + i, 24 + i, 33 + i, 42 + i, 52 + i]) })) f.set(k, x)
  f.set('receipt', new Blob(['%PDF-1.4\nExemplo fictício ' + (i === 7 ? 6 : i) + '\n%%EOF'], { type: 'application/pdf' }), 'exemplo.pdf')
  await post('/api/join', f)
}
for (const [i, p] of (await painel()).participants.sort((a, b) => a.name.localeCompare(b.name)).slice(0, 6).entries()) {
  await post('/api/paid', { id: p.id, paid: true, received: p.amount, checked: true, txid: 'E00000000202612011200DEMO' + String(i).repeat(7) })
}
console.log('\nDemonstração do Bolão Fácil, com dados fictícios\nConvite: ' + origem + '/?bolao=' + convite + '\nPainel:  ' + origem + '/\nE-mail:  ' + acesso.email + '\nSenha:   ' + acesso.password + '\nEncerre com Ctrl+C. Nada será guardado.\n')
