// Entrada de participações pelo link do bolão.
import { Falha, json, resumo, limpo, novoId, q, corpoFormulario, corpoJson, limitar, rede, historico } from './base.js'
import { exigirGrupo } from './acesso.js'
import { porConvite, VALOR } from './grupos.js'
import { lerArquivo, guardar } from './anexos.js'

const HORA = 3600000
const ENVIO = /^[A-Za-z0-9-]{16,64}$/
const protocolo = (id) => id.slice(0, 8).toUpperCase()

export async function participar(req, env) {
  // Teto alto só contra rajadas. Uma empresa inteira pode usar a mesma rede.
  await limitar(env, 'envio', [rede(req)], 600, 600000)
  const f = await corpoFormulario(req)
  const g = await porConvite(env, f.get('group'))
  if (!g) throw new Falha('Bolão não encontrado. Peça o link atual ao organizador.', 404)

  function registrarTentativa(anexo) {
    if(!env.registro)return
    let numbers=[]
    try{ numbers=JSON.parse(limpo(f.get('numbers'),120)) }catch{}
    const pix=limpo(f.get('pix'),254)
    env.registro.identificar(g,{name:f.get('name'),empresa:f.get('empresa'),branch:f.get('branch'),sector:f.get('sector'),numbers,
      finalPix:pix.length>4?pix.slice(-2):'',valor:Math.round(Number(f.get('amount'))*100),anexo})
  }
  registrarTentativa(f.get('receipt')?.size?'recebido':'ausente')
  let d
  try {
    d = await validar(f, g)
    registrarTentativa('validado')
  } catch (e) {
    await limitar(env, 'envio-invalido', [rede(req), g.id], 120, HORA)
    throw e
  }
  // Mesmo envio repetido (toque duplo, conexão instável): responde sem criar outro e sem gastar limite.
  const anterior = await repetido(env, g, d)
  if (anterior) return anterior
  if (d.valor < (g.quota || 1)) throw new Falha('O valor enviado é menor que a cota mínima deste bolão.')
  // Com prêmio registrado ninguém mais entra, mesmo com o bolão reaberto: a inscrição nova diminuiria a parte dos outros.
  if (g.prize_won !== null) throw new Falha('O resultado deste bolão já foi registrado. As inscrições encerraram.', 409)
  if (g.closed_at !== null || Date.now() >= g.deadline) throw new Falha('As inscrições encerraram.', 409)
  await limitar(env, 'inscricao', [rede(req), g.id], 400, HORA)
  await limitar(env, 'inscricao-pix', [g.id, d.pix.toLowerCase()], 15, HORA)

  const chave = await guardar(env, 'receipts', g.id, d.arquivo)
  const id = novoId()
  let r
  try {
    r = await q(
      env.DB,
      'INSERT INTO participants(id,bolao_id,name,pix,amount,numbers,attachment_key,attachment_name,attachment_type,created,public_name,shared_name,public_details,submission_key,receipt_hash,branch,sector,feedback_pending) SELECT ?,?,?,?,?,?,?,?,?,?,1,1,1,?,?,?,?,1 WHERE EXISTS(SELECT 1 FROM boloes WHERE id=? AND closed_at IS NULL AND prize_won IS NULL AND deadline>? AND COALESCE(quota,1)<=?)',
      id, g.id, d.nome, d.pix, d.valor, d.numeros, chave, d.arquivo.nome, d.arquivo.tipo, Date.now(), d.envio, d.hash, d.filial, d.setor, g.id, Date.now(), d.valor,
    ).run()
  } catch (e) {
    await env.BUCKET.delete(chave)
    const outro = await repetido(env, g, d)
    if (outro) return outro
    throw e
  }
  if (!r.meta.changes) {
    await env.BUCKET.delete(chave)
    throw new Falha('As inscrições encerraram.', 409)
  }
  return json({ ok: true, protocol: protocolo(id) }, 201)
}

// Situação das inscrições feitas neste aparelho. O código do envio é aleatório e só quem enviou o tem.
export async function minhasInscricoes(req, env) {
  const b = await corpoJson(req)
  const g = await porConvite(env, b.group)
  if (!g) throw new Falha('Bolão não encontrado. Peça o link atual ao organizador.', 404)
  const envios = b.submissions
  if (!Array.isArray(envios) || envios.length > 50 || envios.some((x) => typeof x !== 'string' || !ENVIO.test(x))) throw new Falha('Pedido inválido.')
  if (!envios.length) return json({ mine: [] })
  const linhas = (await q(env.DB, `SELECT id,feedback_pending,submission_key,name,${VALOR} AS amount,numbers,paid,rejected_at,rejected_reason,created FROM participants WHERE bolao_id=? AND submission_key IN (${envios.map(() => '?').join()}) ORDER BY created,id`, g.id, ...envios).all()).results
  return json({
    mine: linhas.map((p) => ({
      feedbackPending: !!p.feedback_pending, submission: p.submission_key, protocol: protocolo(p.id), name: p.name, amount: p.amount, numbers: JSON.parse(p.numbers),
      status: p.paid ? 'paid' : p.rejected_at !== null ? 'rejected' : 'pending', reason: p.rejected_reason, created: p.created,
    })),
  })
}

// Só o bolão marcado como de empresa pede filial e setor. Nos outros, o que vier é ignorado.
const texto60 = (x) => limpo(x, 60).replace(/\s+/g, ' ')
function lerLugar(filial, setor) {
  const l = { filial: texto60(filial), setor: texto60(setor) }
  if (!l.filial) throw new Falha('Informe a filial.')
  if (!l.setor) throw new Falha('Informe o setor.')
  return l
}
// O organizador completa ou corrige a filial e o setor de quem já se inscreveu.
export async function salvarLugar(req, env, me) {
  const b = await corpoJson(req)
  const id = limpo(b.id)
  const p = await q(env.DB, 'SELECT bolao_id,name,branch,sector FROM participants WHERE id=?', id).first()
  if (!p) throw new Falha('Participação não encontrada.', 404)
  exigirGrupo(me, p.bolao_id)
  const l = lerLugar(b.branch, b.sector)
  const antes = [p.branch, p.sector].filter(Boolean).join(', ') || 'vazio'
  await env.DB.batch([
    q(env.DB, 'UPDATE participants SET branch=?,sector=? WHERE id=?', l.filial, l.setor, id),
    historico(env, me, 'Filial e setor alterados', { grupo: p.bolao_id, alvo: id, detalhe: p.name + ' • ' + antes + ' → ' + l.filial + ', ' + l.setor }),
  ])
  return json({ ok: true })
}

async function validar(f, g) {
  const nome = limpo(f.get('name'))
  const pix = limpo(f.get('pix'), 254)
  const valor = Math.round(Number(f.get('amount')) * 100)
  if (nome.length < 2) throw new Falha('Informe seu nome completo.')
  if (!pix) throw new Falha('Informe sua chave Pix.')
  const lugar = g.company ? lerLugar(f.get('branch'), f.get('sector')) : { filial: '', setor: '' }
  if (!Number.isSafeInteger(valor) || valor < 1 || valor > 100000000) throw new Falha('Informe uma contribuição entre R$ 0,01 e R$ 1.000.000,00.')
  let n
  try {
    n = JSON.parse(String(f.get('numbers')))
  } catch {}
  if (!Array.isArray(n) || n.length !== 6 || new Set(n).size !== 6 || n.some((x) => !Number.isInteger(x) || x < 1 || x > 60)) {
    throw new Falha('Escolha exatamente 6 dezenas diferentes, de 01 a 60.')
  }
  const envio = limpo(f.get('submission'), 64) || null
  if (envio && !ENVIO.test(envio)) throw new Falha('Identificador de envio inválido.')
  const arquivo = await lerArquivo(f.get('receipt'), true)
  return { nome, pix, ...lugar, valor, numeros: JSON.stringify(n.sort((a, b) => a - b)), envio, arquivo, hash: await resumo(arquivo.dados) }
}

async function repetido(env, g, d) {
  if (!d.envio) return null
  const p = await q(env.DB, 'SELECT id,bolao_id,name,pix,amount,numbers,receipt_hash FROM participants WHERE submission_key=?', d.envio).first()
  if (!p) return null
  if (p.bolao_id !== g.id || p.name !== d.nome || p.pix !== d.pix || p.amount !== d.valor || p.numbers !== d.numeros || p.receipt_hash !== d.hash) {
    throw new Falha('Já recebemos este envio com outros dados. Fale com o organizador para corrigir.', 409)
  }
  return json({ ok: true, repeated: true, protocol: protocolo(p.id) })
}

// A resposta não guarda protocolo, participante, horário ou código de envio.
export async function avaliar(req, env) {
  const b = await corpoJson(req)
  if (!Number.isInteger(b.score) || b.score < 1 || b.score > 5) throw new Falha('Escolha uma avaliação.')
  const texto = b.suggestion ?? ''
  if (typeof texto !== 'string' || texto.length > 500) throw new Falha('Use até 500 caracteres.')
  if (typeof b.submission !== 'string' || !ENVIO.test(b.submission)) throw new Falha('Envio inválido.')
  await limitar(env,'avaliar',[rede(req)],600,600000)
  const g = await porConvite(env,b.group)
  if (!g) throw new Falha('Convite inválido.',404)
  const onde = 'bolao_id=? AND submission_key=? AND feedback_pending=1'
  const [r] = await env.DB.batch([
    q(env.DB,'INSERT INTO feedback(id,bolao_id,score,suggestion) SELECT ?,bolao_id,?,? FROM participants WHERE '+onde,novoId(),b.score,texto.trim(),g.id,b.submission),
    q(env.DB,'UPDATE participants SET feedback_pending=0 WHERE '+onde,g.id,b.submission)
  ])
  if (!r.meta.changes) {
    const existe = await q(env.DB,'SELECT 1 FROM participants WHERE bolao_id=? AND submission_key=?',g.id,b.submission).first()
    if (!existe) throw new Falha('Participação não encontrada.',404)
    return json({ok:true,already:true})
  }
  return json({ok:true})
}
