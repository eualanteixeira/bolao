// Bolões, convites e consultas públicas do grupo.
import { Falha, json, aleatorio, limpo, novoId, q, corpoJson, historico, dinheiro } from './base.js'
import { exigirDono } from './acesso.js'
import { nomeDoSistema } from './ajustes.js'

// Valor que conta: o conferido no extrato ou, em registros antigos, o informado.
export const VALOR = 'COALESCE(received_amount,amount)'
const NOME = 'CASE WHEN shared_name=1 AND (public_details=1 OR paid=1) THEN name ELSE NULL END'

export async function excluirGrupo(req, env, me) {
  exigirDono(me)
  const b = await corpoJson(req)
  if (!limpo(b.id) || b.confirm !== 'EXCLUIR' || !Number.isSafeInteger(b.revision) || !limpo(b.name)) throw new Falha('Digite EXCLUIR para confirmar.')
  if (!env.excluirBolao) throw new Falha('Exclusão indisponível neste ambiente.', 501)
  if (!env.excluirBolao(b.id, b.revision, b.name)) throw new Falha('Bolão alterado ou já excluído. Atualize a página.', 409)
  env.logs?.removerGrupo(b.id)
  return json({ ok: true })
}

export async function porConvite(env, ref) {
  const r = limpo(ref)
  if (!r) return null
  return q(env.DB, 'SELECT * FROM boloes WHERE invite=? OR (id=? AND legacy_link=1) LIMIT 1', r, r).first()
}
async function exigirConvite(env, url) {
  const g = await porConvite(env, url.searchParams.get('id'))
  if (!g) throw new Falha('Bolão não encontrado. Peça o link atual ao organizador.', 404)
  return g
}

// Em bolão de empresa, sugere as filiais e os setores já usados para manter a mesma grafia.
async function sugestoes(env, g) {
  const usados = (await q(env.DB, 'SELECT DISTINCT branch,sector FROM participants WHERE bolao_id=? AND rejected_at IS NULL LIMIT 500', g.id).all()).results
  const unicos = (campo) => [...new Set([g[campo], ...usados.map((x) => x[campo])].filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR')).slice(0, 60)
  return { branches: unicos('branch'), sectors: unicos('sector') }
}

export async function visaoPublica(env, url, me) {
  const ref = limpo(url.searchParams.get('bolao'))
  const brand = await nomeDoSistema(env)
  if (ref) {
    const g = await porConvite(env, ref)
    // O ID interno nunca sai na consulta pública: devolve a referência usada no link.
    const groups = g
      ? [{ id: ref, name: g.name, branch: g.branch, sector: g.sector, deadline: g.deadline, pix_key: g.pix_key, pix_holder: g.pix_holder, pix_city: g.pix_city, pix_bank: g.pix_bank, quota: g.quota, closed: g.closed_at !== null, company: !!g.company, ...(g.company ? await sugestoes(env, g) : {}), prize_estimate: g.prize_estimate, prize_won: g.prize_won, prize_won_at: g.prize_won_at }]
      : []
    return json({ groups, me: me && { name: me.name, role: me.role }, setup: false, brand, now: Date.now() })
  }
  const setup = !(await env.DB.prepare('SELECT id FROM admins LIMIT 1').first())
  return json({ groups: [], me: me && { name: me.name, role: me.role }, setup, brand, now: Date.now() })
}

const totais = (env, gid) =>
  q(
    env.DB,
    `SELECT COUNT(*) AS total,COALESCE(SUM(paid),0) AS confirmed,COALESCE(SUM(CASE WHEN paid=1 THEN ${VALOR} ELSE 0 END),0) AS collected,COALESCE(SUM(CASE WHEN paid=1 AND public_details=0 THEN ${VALOR} ELSE 0 END),0) AS private_collected,COALESCE(SUM(CASE WHEN paid=1 AND public_details=0 THEN 1 ELSE 0 END),0) AS private_count FROM participants WHERE bolao_id=? AND rejected_at IS NULL`,
    gid,
  ).first()

export const semAcento = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

export async function acompanhar(env, url) {
  const g = await exigirConvite(env, url)
  const p = url.searchParams
  const inteiro = (x, max) => Math.max(0, Math.min(max, Math.floor(Number(x)) || 0))
  const offset = inteiro(p.get('offset'), 1000000)
  const limite = inteiro(p.get('limit'), 100) || 100
  const busca = semAcento(limpo(p.get('q')))
  const status = p.get('status')
  // Inscrição recusada some para o grupo, mas continua no painel do organizador.
  const onde = 'WHERE bolao_id=? AND rejected_at IS NULL' + (status === 'paid' ? ' AND paid=1' : status === 'pending' ? ' AND paid=0' : '')
  const campos = `SELECT ${NOME} AS name,CASE WHEN public_details=0 THEN NULL WHEN paid=1 THEN ${VALOR} ELSE amount END AS amount,CASE WHEN public_details=1 THEN numbers ELSE NULL END AS numbers,paid${g.company ? ",CASE WHEN public_details=1 THEN branch ELSE '' END AS branch,CASE WHEN public_details=1 THEN sector ELSE '' END AS sector" : ''} FROM participants ${onde} ORDER BY created,id`
  let people, matched
  const c = await totais(env, g.id)
  if (busca) {
    // Busca no grupo inteiro e só em dados visíveis, sem diferenciar acentos.
    const todos = (await q(env.DB, campos, g.id).all()).results.filter((x) => x.name && semAcento([x.name, x.branch, x.sector].join(' ')).includes(busca))
    matched = todos.length
    people = todos.slice(offset, offset + limite)
  } else {
    people = (await q(env.DB, campos + ' LIMIT ? OFFSET ?', g.id, limite, offset).all()).results
    matched = status === 'paid' ? c.confirmed : status === 'pending' ? c.total - c.confirmed : c.total
  }
  return json({ people, matched, total: c.total, confirmed: c.confirmed, collected: c.collected, privateCollected: c.private_collected, privateCount: c.private_count })
}

// Uma única consulta: base, tabela e total sempre refletem a mesma versão das confirmações.
export async function baseDoRateio(env, url) {
  const g = await exigirConvite(env, url)
  const linhas = (
    await q(env.DB, `SELECT ${NOME} AS name,${VALOR} AS amount,public_details FROM participants WHERE bolao_id=? AND paid=1 ORDER BY created,id`, g.id).all()
  ).results
  const privados = linhas.filter((x) => !x.public_details)
  return json({
    people: linhas.filter((x) => x.public_details).map(({ name, amount }) => ({ name, amount })),
    privateCollected: privados.reduce((s, x) => s + x.amount, 0),
    privateCount: privados.length,
    confirmed: linhas.length,
    collected: linhas.reduce((s, x) => s + x.amount, 0),
  })
}

// Prêmio em centavos. Vazio apaga o valor.
function lerPremio(v, minimo) {
  if (v === null || v === undefined || v === '') return null
  if (!Number.isSafeInteger(v) || v < minimo || v > 10000000000000) throw new Falha('Confira o valor do prêmio.')
  return v
}
function lerCota(v) {
  if (v === null || v === undefined || v === '') return null
  if (!Number.isSafeInteger(v) || v < 1 || v > 100000000) throw new Falha('Confira o valor da cota.')
  return v
}
// O prêmio anunciado e o ganho podem mudar a qualquer momento: não alteram pagamentos nem compras.
export async function salvarPremio(req, env, me) {
  exigirDono(me)
  const b = await corpoJson(req)
  const id = limpo(b.group)
  const anunciado = lerPremio(b.estimate, 1)
  const ganho = lerPremio(b.won, 0)
  const antes = await q(env.DB, 'SELECT prize_estimate,prize_won,prize_won_at FROM boloes WHERE id=?', id).first()
  if (!antes) throw new Falha('Bolão não encontrado.', 404)
  const quando = ganho === null ? null : ganho === antes.prize_won ? antes.prize_won_at : Date.now()
  const texto = (v) => (v === null ? 'vazio' : dinheiro(v))
  await env.DB.batch([
    q(env.DB, 'UPDATE boloes SET prize_estimate=?,prize_won=?,prize_won_at=? WHERE id=?', anunciado, ganho, quando, id),
    historico(env, me, 'Prêmio cadastrado', { grupo: id, detalhe: 'Anunciado: ' + texto(anunciado) + ' • ganho: ' + texto(ganho) }),
  ])
  return json({ ok: true })
}

export async function salvarGrupo(req, env, me) {
  exigirDono(me)
  const b = await corpoJson(req)
  const g = { name: limpo(b.name), branch: limpo(b.branch), sector: limpo(b.sector), pix: limpo(b.pix, 254), titular: limpo(b.pixHolder), cidade: limpo(b.pixCity,80), banco: limpo(b.pixBank,100), prazo: Number(b.deadline) }
  if (!g.name) throw new Falha('Informe o nome do bolão.')
  if (g.pix || b.pixType) {
    g.pix = validarChavePix(b.pixType ?? tipoDaChave(g.pix),g.pix)
    if (!g.pix) throw new Falha('Confira a chave Pix e o tipo escolhido.')
  }
  if (g.pix && g.titular.length < 3) throw new Falha('Informe o nome completo do titular da chave Pix.')
  if (!Number.isSafeInteger(g.prazo) || g.prazo <= 0 || g.prazo > 8640000000000000) throw new Falha('Informe a data de encerramento.')
  // Sem o campo, a edição mantém o prêmio que já estava cadastrado.
  const anunciado = lerPremio(b.prizeEstimate, 1)
  const cota = lerCota(b.quota)
  const empresa = b.company === true ? 1 : 0
  const id = limpo(b.id)
  if (!id) {
    const novo = novoId()
    await env.DB.batch([
      q(env.DB, 'INSERT INTO boloes(id,name,branch,sector,deadline,pix_key,pix_holder,pix_city,pix_bank,invite,legacy_link,prize_estimate,company,quota) VALUES(?,?,?,?,?,?,?,?,?,?,0,?,?,?)', novo, g.name, g.branch, g.sector, g.prazo, g.pix, g.titular, g.cidade, g.banco, aleatorio(16), anunciado, empresa, cota),
      historico(env, me, 'Bolão criado', { grupo: novo, detalhe: g.name }),
    ])
    return json({ ok: true, id: novo }, 201)
  }
  const antes = await q(env.DB, 'SELECT * FROM boloes WHERE id=?', id).first()
  if (!antes) throw new Falha('Bolão não encontrado.', 404)
  // "seen" traz os dados de quando a janela foi aberta. Se alguém mudou o bolão nesse meio-tempo, salvar devolveria a chave antiga.
  if (b.seen && ['name', 'branch', 'sector', 'pix_key', 'pix_holder', 'pix_city', 'pix_bank', 'deadline', 'prize_estimate', 'company', 'quota'].some((c) => c in b.seen && b.seen[c] !== antes[c])) {
    throw new Falha('Este bolão foi alterado enquanto você editava. Nada foi salvo. Feche esta janela e abra de novo para ver os dados atuais.', 409)
  }
  const premio = b.prizeEstimate === undefined ? antes.prize_estimate : anunciado
  const deEmpresa = b.company === undefined ? antes.company : empresa
  const novaCota = b.quota === undefined ? antes.quota : cota
  const mudou = []
  if (antes.name !== g.name) mudou.push('nome: ' + antes.name + ' → ' + g.name)
  if (antes.branch !== g.branch || antes.sector !== g.sector) mudou.push('filial ou setor')
  if (antes.pix_key !== g.pix) mudou.push('chave Pix: ' + (antes.pix_key || 'vazia') + ' → ' + (g.pix || 'vazia'))
  const banco = b.pixBank === undefined && antes.pix_key === g.pix ? antes.pix_bank : g.banco
  if (banco !== antes.pix_bank) mudou.push('banco recebedor alterado')
  if (b.pixCity !== undefined && antes.pix_city !== g.cidade) mudou.push("cidade do Pix alterada")
  if (antes.pix_holder !== g.titular) mudou.push('titular: ' + (antes.pix_holder || 'vazio') + ' → ' + (g.titular || 'vazio'))
  if (antes.deadline !== g.prazo) mudou.push('encerramento: ' + new Date(antes.deadline).toISOString() + ' → ' + new Date(g.prazo).toISOString())
  if (antes.prize_estimate !== premio) mudou.push('prêmio anunciado: ' + (premio === null ? 'vazio' : dinheiro(premio)))
  if (antes.quota !== novaCota) mudou.push('cota: ' + (antes.quota === null ? 'vazia' : dinheiro(antes.quota)) + ' → ' + (novaCota === null ? 'vazia' : dinheiro(novaCota)))
  if (antes.company !== deEmpresa) mudou.push(deEmpresa ? 'passou a pedir filial e setor' : 'deixou de pedir filial e setor')
  const r = await q(env.DB, 'UPDATE boloes SET name=?,branch=?,sector=?,deadline=?,pix_key=?,pix_holder=?,pix_city=?,pix_bank=?,prize_estimate=?,company=?,quota=? WHERE id=? AND closed_at IS NULL', g.name, g.branch, g.sector, g.prazo, g.pix, g.titular, b.pixCity === undefined ? antes.pix_city : g.cidade, banco, premio, deEmpresa, novaCota, id).run()
  if (!r.meta.changes) throw new Falha('Este bolão está fechado. Reabra antes de editar.', 409)
  if (mudou.length) await historico(env, me, 'Bolão editado', { grupo: id, detalhe: mudou.join(' • ') }).run()
  return json({ ok: true, id })
}

export async function renovarConvite(req, env, me) {
  exigirDono(me)
  const id = limpo((await corpoJson(req)).id)
  const convite = aleatorio(16)
  const r = await q(env.DB, 'UPDATE boloes SET invite=?,legacy_link=0 WHERE id=?', convite, id).run()
  if (!r.meta.changes) throw new Falha('Bolão não encontrado.', 404)
  await historico(env, me, 'Convite renovado', { grupo: id, detalhe: 'Links anteriores deixaram de funcionar.' }).run()
  return json({ ok: true, invite: convite })
}
