// Conferência manual. Cada identificador Pix vale para uma única participação em todo o sistema.
import { Falha, json, limpo, novoId, q, corpoJson, historico, dinheiro } from './base.js'
import { exigirGrupo, podeVer } from './acesso.js'

// E + ISPB (8) + data e hora (12) + sequência (11) = 32 caracteres.
const ID_PIX = /^E\d{8}20\d{2}(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])([01]\d|2[0-3])[0-5]\d[A-Za-z0-9]{11}$/i

export async function mudarPagamento(req, env, me) {
  const b = await corpoJson(req)
  if (typeof b.paid !== 'boolean') throw new Falha('Status inválido.')
  const id = limpo(b.id)
  const p = await q(env.DB, 'SELECT p.*,g.closed_at FROM participants p JOIN boloes g ON g.id=p.bolao_id WHERE p.id=?', id).first()
  if (!p) throw new Falha('Participação não encontrada.', 404)
  exigirGrupo(me, p.bolao_id)
  if (p.closed_at !== null) throw new Falha('Este bolão está fechado. Reabra antes de mudar pagamentos.', 409)
  if (b.paid && p.rejected_at !== null) throw new Falha('Esta inscrição foi recusada. Desfaça a recusa antes de confirmar.', 409)
  const op = novoId()
  const aberto = 'EXISTS(SELECT 1 FROM boloes WHERE id=participants.bolao_id AND closed_at IS NULL)'
  const revisao = q(env.DB, 'UPDATE boloes SET revision=revision+1 WHERE id=? AND closed_at IS NULL', p.bolao_id)
  let acao, comando, detalhe

  if (b.paid) {
    const txid = limpo(b.txid, 64).replace(/\s/g, '')
    const recebido = b.received === undefined ? p.amount : b.received
    if (txid && !ID_PIX.test(txid)) throw new Falha('Informe o ID da transação Pix: 32 caracteres, começando com E.')
    if (!Number.isSafeInteger(recebido) || recebido < 1 || recebido > 100000000) throw new Falha('Informe o valor que entrou no extrato.')
    if (b.checked !== true) throw new Falha('Confirme que conferiu o crédito no extrato.')
    const duvida = b.distinct === true ? null : await suspeita(env, me, p, txid)
    if (duvida) throw new Falha(duvida, 409, { distinct: true })
    acao = 'Pagamento confirmado'
    detalhe = p.name + ' • ' + dinheiro(recebido) + (recebido !== p.amount ? ' (informado ' + dinheiro(p.amount) + ')' : '') + (txid ? ' • ' + txid : '')
    comando = q(env.DB, `UPDATE participants SET paid=1,paid_at=?,pix_txid=?,received_amount=?,confirmed_by=?,last_op=? WHERE id=? AND paid=0 AND rejected_at IS NULL AND ${aberto}`, Date.now(), txid || null, recebido, me.name, op, id)
  } else {
    const motivo = limpo(b.reason, 300)
    if (motivo.length < 5) throw new Falha('Explique o motivo da reversão.')
    acao = 'Confirmação revertida'
    detalhe = p.name + ' • ' + motivo + (p.pix_txid ? ' • ' + p.pix_txid : '')
    comando = q(env.DB, `UPDATE participants SET paid=0,paid_at=NULL,pix_txid=NULL,received_amount=NULL,confirmed_by=NULL,last_op=? WHERE id=? AND paid=1 AND ${aberto}`, op, id)
  }
  let r
  try {
    ;[r] = await env.DB.batch([comando, revisao, historico(env, me, acao, { grupo: p.bolao_id, alvo: id, detalhe, op })])
  } catch (e) {
    // O índice único do banco decide, inclusive quando duas pessoas confirmam ao mesmo tempo.
    const outro = b.paid && (await q(env.DB, 'SELECT p.name,p.bolao_id,g.name AS grupo FROM participants p JOIN boloes g ON g.id=p.bolao_id WHERE upper(p.pix_txid)=upper(?)', limpo(b.txid, 64).replace(/\s/g, '')).first())
    if (!outro) throw e
    const visivel = me.role === 'owner' || me.groups.includes(outro.bolao_id)
    throw new Falha('Este recebimento já foi usado' + (visivel ? ' para ' + outro.name + ' em ' + outro.grupo + '.' : ' em outro bolão.'), 409)
  }
  if (!r.meta.changes) throw new Falha('Outra pessoa já alterou esta participação. Atualize a lista.', 409)
  return json({ ok: true })
}

// Recusar não apaga nada: tira a inscrição da lista do grupo e das contas, guarda o motivo e pode ser desfeito.
export async function recusar(req, env, me) {
  const b = await corpoJson(req)
  if (typeof b.rejected !== 'boolean') throw new Falha('Status inválido.')
  const id = limpo(b.id)
  const p = await q(env.DB, 'SELECT p.bolao_id,p.name,p.amount,p.paid,g.closed_at FROM participants p JOIN boloes g ON g.id=p.bolao_id WHERE p.id=?', id).first()
  if (!p) throw new Falha('Participação não encontrada.', 404)
  exigirGrupo(me, p.bolao_id)
  if (p.closed_at !== null) throw new Falha('Este bolão está fechado. Reabra antes de mudar inscrições.', 409)
  const motivo = limpo(b.reason, 300)
  if (b.rejected && motivo.length < 5) throw new Falha('Explique o motivo da recusa.')
  if (b.rejected && p.paid) throw new Falha('Este pagamento já foi confirmado. Reverta a confirmação antes de recusar.', 409)
  const op = novoId()
  const aberto = 'EXISTS(SELECT 1 FROM boloes WHERE id=participants.bolao_id AND closed_at IS NULL)'
  const comando = b.rejected
    ? q(env.DB, `UPDATE participants SET rejected_at=?,rejected_by=?,rejected_reason=?,last_op=? WHERE id=? AND paid=0 AND rejected_at IS NULL AND ${aberto}`, Date.now(), me.name, motivo, op, id)
    : q(env.DB, `UPDATE participants SET rejected_at=NULL,rejected_by=NULL,rejected_reason=NULL,last_op=? WHERE id=? AND rejected_at IS NOT NULL AND ${aberto}`, op, id)
  const [r] = await env.DB.batch([
    comando,
    q(env.DB, 'UPDATE boloes SET revision=revision+1 WHERE id=? AND closed_at IS NULL', p.bolao_id),
    historico(env, me, b.rejected ? 'Inscrição recusada' : 'Recusa desfeita', { grupo: p.bolao_id, alvo: id, detalhe: p.name + ' • ' + dinheiro(p.amount) + (b.rejected ? ' • ' + motivo : ''), op }),
  ])
  if (!r.meta.changes) throw new Falha('Outra pessoa já alterou esta participação. Atualize a lista.', 409)
  return json({ ok: true })
}

// O índice único só barra o ID idêntico. Aqui aparecem os casos que pedem um segundo olhar:
// o mesmo arquivo de alguém já confirmado e um ID que difere em uma ou duas letras de outro já usado.
async function suspeita(env, me, p, txid) {
  const usados = (await q(env.DB, 'SELECT name,bolao_id,pix_txid,receipt_hash FROM participants WHERE paid=1 AND id<>? ORDER BY paid_at DESC LIMIT 3000', p.id).all()).results
  const id = txid.toUpperCase()
  if (usados.some((x) => x.pix_txid?.toUpperCase() === id)) return null // a gravação recusa e diz quem usou
  const quem = (x) => (podeVer(me, x.bolao_id) ? x.name : 'uma pessoa de outro bolão')
  const mesmo = p.receipt_hash && usados.find((x) => x.receipt_hash === p.receipt_hash)
  if (mesmo) return 'O comprovante é o mesmo de ' + quem(mesmo) + ', já confirmado. Só confirme se houver outro crédito no extrato, com outro ID.'
  const parecido = id && usados.find((x) => x.pix_txid?.length === id.length && [...x.pix_txid.toUpperCase()].filter((c, i) => c !== id[i]).length <= 2)
  if (parecido) return 'Este ID é quase igual ao que já foi usado para ' + quem(parecido) + '. Confira letra por letra no extrato.'
  return null
}

export async function revelarPix(env, me, id) {
  const p = await q(env.DB, 'SELECT bolao_id,name,pix FROM participants WHERE id=?', id).first()
  if (!p) throw new Falha('Participação não encontrada.', 404)
  exigirGrupo(me, p.bolao_id)
  await historico(env, me, 'Chave pessoal consultada', { grupo: p.bolao_id, alvo: id, detalhe: p.name }).run()
  return json({ pix: p.pix })
}
