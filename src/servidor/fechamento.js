// Simulação, compras efetivas, fechamento versionado e reabertura.
import { Falha, json, limpo, novoId, q, corpoJson, corpoFormulario, historico, dinheiro } from './base.js'
import { exigirDono, exigirGrupo } from './acesso.js'
import { VALOR, porConvite } from './grupos.js'
import { lerArquivo, guardar, ultimoSnapshot } from './anexos.js'
import { LIMITE_POR_FAIXA, custoJogos, lerJogos } from '../comum/calculo.js'

export async function salvarPlano(req, env, me) {
  const b = await corpoJson(req)
  const grupo = limpo(b.group)
  exigirGrupo(me, grupo)
  if (!(await q(env.DB, 'SELECT id FROM boloes WHERE id=?', grupo).first())) throw new Falha('Bolão não encontrado.', 404)
  const inteiro = (v, min, max) => Number.isSafeInteger(v) && v >= min && v <= max
  if (!Array.isArray(b.rows) || b.rows.length > 15 || !inteiro(b.price, 1, 100000000) || !inteiro(b.budget, 0, 100000000000)) throw new Falha('Confira o orçamento e o preço.')
  const vistos = new Set()
  for (const r of b.rows) {
    if (!r || !inteiro(r.n, 6, 20) || vistos.has(r.n) || !inteiro(r.qty, 1, LIMITE_POR_FAIXA)) throw new Falha('Quantidade de jogos inválida.')
    vistos.add(r.n)
  }
  const acima = custoJogos(b.rows, b.price) > BigInt(b.budget)
  if (acima && b.draft !== true) throw new Falha('A simulação passa do orçamento. Salve como rascunho ou reduza os jogos.', 409)
  await env.DB.batch([
    q(env.DB, 'DELETE FROM game_plans WHERE bolao_id=?', grupo),
    q(env.DB, 'INSERT INTO plan_settings(bolao_id,price,budget,draft) VALUES(?,?,?,?) ON CONFLICT(bolao_id) DO UPDATE SET price=excluded.price,budget=excluded.budget,draft=excluded.draft', grupo, b.price, b.budget, acima ? 1 : 0),
    ...b.rows.map((r) => q(env.DB, 'INSERT INTO game_plans(bolao_id,numbers_count,quantity) VALUES(?,?,?)', grupo, r.n, r.qty)),
  ])
  return json({ ok: true, draft: acima })
}

const novoRecibo = (env, compra, chave, arq) =>
  q(env.DB, 'INSERT INTO purchase_files(id,purchase_id,file_key,file_name,file_type,shared,created) SELECT ?,?,?,?,?,1,? WHERE EXISTS(SELECT 1 FROM purchases WHERE id=? AND removed=0)', novoId(), compra, chave, arq.nome, arq.tipo, Date.now(), compra)

export async function registrarCompra(req, env, me) {
  const f = await corpoFormulario(req)
  const grupo = limpo(f.get('group'))
  exigirGrupo(me, grupo)
  const g = await q(env.DB, 'SELECT closed_at FROM boloes WHERE id=?', grupo).first()
  if (!g) throw new Falha('Bolão não encontrado.', 404)
  if (g.closed_at !== null) throw new Falha('Este bolão está fechado. Reabra para registrar compras.', 409)
  const valor = Number(f.get('amount'))
  if (!Number.isSafeInteger(valor) || valor < 1 || valor > 100000000000) throw new Falha('Informe o valor pago.')
  const { jogos, erro } = lerJogos(String(f.get('games') || '').slice(0, 100000))
  if (erro) throw new Falha(erro)
  const descricao = limpo(f.get('description'), 200)
  const arq = await lerArquivo(f.get('receipt'), false)
  if (!jogos.length && !descricao && !arq) throw new Falha('Anexe o comprovante da compra ou informe os jogos.')
  const chave = arq && (await guardar(env, 'games', grupo, arq))
  const id = novoId()
  let r
  try {
    ;[r] = await env.DB.batch([
      q(env.DB, 'INSERT INTO purchases(id,bolao_id,description,games,amount,created,created_by) SELECT ?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM boloes WHERE id=? AND closed_at IS NULL)', id, grupo, descricao, JSON.stringify(jogos), valor, Date.now(), me.name, grupo),
      q(env.DB, 'UPDATE boloes SET revision=revision+1 WHERE id=? AND closed_at IS NULL', grupo),
      ...(arq ? [novoRecibo(env, id, chave, arq)] : []),
    ])
  } catch (e) {
    if (chave) await env.BUCKET.delete(chave)
    throw e
  }
  if (!r.meta.changes) {
    if (chave) await env.BUCKET.delete(chave)
    throw new Falha('Este bolão está fechado. Reabra para registrar compras.', 409)
  }
  await historico(env, me, 'Compra registrada', { grupo, alvo: id, detalhe: dinheiro(valor) + ' • ' + jogos.length + ' jogo(s)' + (descricao ? ' • ' + descricao : '') }).run()
  return json({ ok: true, id }, 201)
}

// O comprovante não muda valores, por isso pode entrar ou sair mesmo com o bolão fechado.
export async function anexarRecibo(req, env, me) {
  const f = await corpoFormulario(req)
  const id = limpo(f.get('purchase'))
  const c = await q(env.DB, 'SELECT bolao_id,description,(SELECT COUNT(*) FROM purchase_files WHERE purchase_id=purchases.id) AS n FROM purchases WHERE id=? AND removed=0', id).first()
  if (!c) throw new Falha('Compra não encontrada.', 404)
  exigirGrupo(me, c.bolao_id)
  if (c.n >= 20) throw new Falha('Cada compra aceita até 20 comprovantes.', 409)
  const arq = await lerArquivo(f.get('receipt'), true)
  const chave = await guardar(env, 'games', c.bolao_id, arq)
  try {
    const r = await novoRecibo(env, id, chave, arq).run()
    if (!r.meta.changes) throw new Falha('Compra não encontrada.', 404)
  } catch (e) {
    await env.BUCKET.delete(chave)
    throw e
  }
  await historico(env, me, 'Comprovante da aposta anexado', { grupo: c.bolao_id, alvo: id, detalhe: arq.nome }).run()
  return json({ ok: true }, 201)
}
export async function removerRecibo(req, env, me) {
  const id = limpo((await corpoJson(req)).id)
  const f = await q(env.DB, 'SELECT f.file_key,f.file_name,f.purchase_id,c.bolao_id FROM purchase_files f JOIN purchases c ON c.id=f.purchase_id WHERE f.id=?', id).first()
  if (!f) throw new Falha('Comprovante não encontrado.', 404)
  exigirGrupo(me, f.bolao_id)
  await env.DB.batch([
    q(env.DB, 'DELETE FROM purchase_files WHERE id=?', id),
    historico(env, me, 'Comprovante da aposta removido', { grupo: f.bolao_id, alvo: f.purchase_id, detalhe: f.file_name }),
  ])
  await env.BUCKET.delete(f.file_key)
  return json({ ok: true })
}

// O que o grupo vê assim que a compra é registrada, sem esperar o fechamento.
export async function apostasPublicas(env, url) {
  const g = await porConvite(env, url.searchParams.get('id'))
  if (!g) throw new Falha('Bolão não encontrado.', 404)
  const compras = (await q(env.DB, 'SELECT id,description,games,amount,created FROM purchases WHERE bolao_id=? AND removed=0 ORDER BY created,id', g.id).all()).results
  const arquivos = (await q(env.DB, 'SELECT f.id,f.purchase_id,f.file_type FROM purchase_files f JOIN purchases c ON c.id=f.purchase_id WHERE c.bolao_id=? AND c.removed=0 AND f.shared=1 ORDER BY f.created,f.id', g.id).all()).results
  return json({
    bets: compras.map(({ id, games, ...c }) => ({
      ...c,
      games: JSON.parse(games),
      files: arquivos.filter((f) => f.purchase_id === id).map((f) => ({ id: f.id, image: String(f.file_type).startsWith('image/') })),
    })),
  })
}

export async function removerCompra(req, env, me) {
  const b = await corpoJson(req)
  const id = limpo(b.id)
  const c = await q(env.DB, 'SELECT * FROM purchases WHERE id=? AND removed=0', id).first()
  if (!c) throw new Falha('Compra não encontrada.', 404)
  exigirGrupo(me, c.bolao_id)
  const motivo = limpo(b.reason, 300)
  if (motivo.length < 5) throw new Falha('Explique o motivo da remoção.')
  const [r] = await env.DB.batch([
    q(env.DB, 'UPDATE purchases SET removed=1 WHERE id=? AND removed=0 AND EXISTS(SELECT 1 FROM boloes WHERE id=purchases.bolao_id AND closed_at IS NULL)', id),
    q(env.DB, 'UPDATE boloes SET revision=revision+1 WHERE id=? AND closed_at IS NULL', c.bolao_id),
  ])
  if (!r.meta.changes) throw new Falha('Este bolão está fechado. Reabra para alterar compras.', 409)
  await historico(env, me, 'Compra removida', { grupo: c.bolao_id, alvo: id, detalhe: dinheiro(c.amount) + ' • ' + motivo }).run()
  return json({ ok: true })
}

export async function fechar(req, env, me) {
  exigirDono(me)
  const b = await corpoJson(req)
  const grupo = limpo(b.group)
  const g = await q(env.DB, 'SELECT * FROM boloes WHERE id=?', grupo).first()
  if (!g) throw new Falha('Bolão não encontrado.', 404)
  if (g.closed_at !== null) throw new Falha('Este bolão já está fechado.', 409)
  const pessoas = (await q(env.DB, `SELECT id,name,shared_name,public_details,${VALOR} AS amount,paid FROM participants WHERE bolao_id=? AND rejected_at IS NULL ORDER BY created,id`, grupo).all()).results
  const compras = (await q(env.DB, 'SELECT id,description,games,amount,(SELECT COUNT(*) FROM purchase_files WHERE purchase_id=purchases.id AND shared=1) AS files FROM purchases WHERE bolao_id=? AND removed=0 ORDER BY created,id', grupo).all()).results
  const pagos = pessoas.filter((p) => p.paid)
  const collected = pagos.reduce((s, p) => s + p.amount, 0)
  const spent = compras.reduce((s, c) => s + c.amount, 0)
  const pending = pessoas.length - pagos.length
  if (!collected) throw new Falha('Confirme ao menos um pagamento antes de fechar.', 409)
  if (!compras.length) throw new Falha('Registre a compra dos jogos antes de fechar.', 409)
  if (spent > collected) throw new Falha('As compras passam do valor confirmado em ' + dinheiro(spent - collected) + '. Corrija antes de fechar.', 409)
  if (pending && b.acceptPending !== true) throw new Falha('Há ' + pending + ' participação(ões) pendente(s). Confirme que elas ficam de fora.', 409)
  const snapshot = {
    collected, spent, leftover: collected - spent, confirmed: pagos.length, pending,
    people: pagos.map((p) => ({ id: p.id, name: p.name, shown: !!(p.shared_name && p.public_details), amount: p.amount })),
    purchases: compras.map((c) => ({ id: c.id, description: c.description, games: JSON.parse(c.games), amount: c.amount, receipt: c.files > 0 })),
  }
  const agora = Date.now()
  // A revisão garante que nada mudou entre a leitura e o congelamento.
  const [r] = await env.DB.batch([
    q(env.DB, 'INSERT INTO closings(id,bolao_id,version,created,created_by,snapshot) SELECT ?,?,(SELECT COALESCE(MAX(version),0)+1 FROM closings WHERE bolao_id=?),?,?,? WHERE EXISTS(SELECT 1 FROM boloes WHERE id=? AND closed_at IS NULL AND revision=?)', novoId(), grupo, grupo, agora, me.name, JSON.stringify(snapshot), grupo, g.revision),
    q(env.DB, 'UPDATE boloes SET closed_at=? WHERE id=? AND closed_at IS NULL AND revision=?', agora, grupo, g.revision),
  ])
  if (!r.meta.changes) throw new Falha('Os dados mudaram durante o fechamento. Confira e tente de novo.', 409)
  await historico(env, me, 'Bolão fechado', { grupo, detalhe: 'Confirmado ' + dinheiro(collected) + ' • gasto ' + dinheiro(spent) + ' • sobra ' + dinheiro(collected - spent) }).run()
  return json({ ok: true }, 201)
}

export async function reabrir(req, env, me) {
  exigirDono(me)
  const b = await corpoJson(req)
  const grupo = limpo(b.group)
  const motivo = limpo(b.reason, 300)
  if (motivo.length < 5) throw new Falha('Explique o motivo da reabertura.')
  const r = await q(env.DB, 'UPDATE boloes SET closed_at=NULL,revision=revision+1 WHERE id=? AND closed_at IS NOT NULL', grupo).run()
  if (!r.meta.changes) throw new Falha('Este bolão não está fechado.', 409)
  await historico(env, me, 'Bolão reaberto', { grupo, detalhe: motivo }).run()
  return json({ ok: true })
}

export async function fechamentoPublico(env, url) {
  const g = await porConvite(env, url.searchParams.get('id'))
  if (!g) throw new Falha('Bolão não encontrado.', 404)
  const f = await ultimoSnapshot(env, g.id)
  if (!f) return json({ closing: null })
  const { version, created, collected, spent, leftover, confirmed } = f
  return json({ closing: { version, created, collected, spent, leftover, confirmed, revising: g.closed_at === null } })
}
