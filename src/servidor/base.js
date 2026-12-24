// Utilitários de resposta, leitura limitada, criptografia e banco.
export class Falha extends Error {
  constructor(mensagem, status = 400, extra = {}) {
    super(mensagem)
    this.status = status
    this.extra = extra
  }
}
export const json = (dados, status = 200, headers = {}) =>
  new Response(JSON.stringify(dados), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers },
  })
export const hex = (b) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, '0')).join('')
export const aleatorio = (bytes = 32) => hex(crypto.getRandomValues(new Uint8Array(bytes)))
export const resumo = async (dado) =>
  hex(await crypto.subtle.digest('SHA-256', typeof dado === 'string' ? new TextEncoder().encode(dado) : dado))
export const limpo = (x, max = 120) => (typeof x === 'string' ? x.trim().slice(0, max) : '')
export const novoId = () => crypto.randomUUID()
export const q = (db, sql, ...args) => db.prepare(sql).bind(...args)
export const dinheiro = (c) => 'R$ ' + (c / 100).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+,)/g, '.')

export async function lerCorpo(req, limite) {
  if (Number(req.headers.get('content-length') || 0) > limite) throw new Falha('Arquivo muito grande.', 413)
  if (!req.body) return new Uint8Array()
  const leitor = req.body.getReader()
  const partes = []
  let tamanho = 0
  while (true) {
    const { done, value } = await leitor.read()
    if (done) break
    tamanho += value.length
    if (tamanho > limite) {
      await leitor.cancel()
      throw new Falha('Arquivo muito grande.', 413)
    }
    partes.push(value)
  }
  const saida = new Uint8Array(tamanho)
  let pos = 0
  for (const p of partes) {
    saida.set(p, pos)
    pos += p.length
  }
  return saida
}
export async function corpoJson(req, limite = 16384) {
  try {
    const b = JSON.parse(new TextDecoder().decode(await lerCorpo(req, limite)))
    if (b && typeof b === 'object' && !Array.isArray(b)) return b
  } catch (e) {
    if (e instanceof Falha) throw e
  }
  throw new Falha('Pedido inválido.')
}
export async function corpoFormulario(req) {
  const bytes = await lerCorpo(req, 6 * 1024 * 1024)
  try {
    return await new Response(bytes, { headers: { 'content-type': req.headers.get('content-type') || '' } }).formData()
  } catch {
    throw new Falha('Formulário inválido.')
  }
}

// Contador por janela. Só um resumo do endereço de rede é guardado.
export async function limitar(env, tipo, partes, max, janelaMs) {
  const chave = tipo + ':' + (await resumo(partes.join('|')))
  const agora = Date.now()
  const r = await q(
    env.DB,
    'INSERT INTO rate_limits(key,count,reset_at) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=CASE WHEN reset_at<=? THEN 1 ELSE count+1 END, reset_at=CASE WHEN reset_at<=? THEN excluded.reset_at ELSE reset_at END RETURNING count,reset_at',
    chave, agora + janelaMs, agora, agora,
  ).first()
  if (r.count > max) {
    const s = Math.max(1, Math.ceil((r.reset_at - agora) / 1000))
    const m = Math.ceil(s / 60)
    throw new Falha('Muitas tentativas. Tente de novo em ' + m + (m === 1 ? ' minuto.' : ' minutos.'), 429, { retryAfter: s })
  }
  return chave
}
export const rede = (req) => req.headers.get('cf-connecting-ip') || 'desconhecida'

// Registro de histórico. Com "se", só grava quando a operação de mesmo código foi aplicada.
export function historico(env, me, acao, { grupo = null, alvo = null, detalhe = '', op = null } = {}) {
  const v = [novoId(), Date.now(), me?.id ?? null, me?.name ?? 'Sistema', grupo, alvo, acao, String(detalhe).slice(0, 1000)]
  const campos = 'INSERT INTO audit_log(id,at,admin_id,admin_name,bolao_id,target_id,action,detail) '
  if (!op) return q(env.DB, campos + 'VALUES(?,?,?,?,?,?,?,?)', ...v)
  return q(env.DB, campos + 'SELECT ?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM participants WHERE id=? AND last_op=?)', ...v, alvo, op)
}
