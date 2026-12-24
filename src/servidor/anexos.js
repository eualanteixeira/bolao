// Validação e entrega de arquivos. O bucket nunca é público.
import { Falha, hex, limpo, novoId, q, historico, json, corpoJson } from './base.js'
import { exigirDono, exigirGrupo, podeVer } from './acesso.js'
import { porConvite } from './grupos.js'

const MAX = 5 * 1024 * 1024
function tipoReal(d) {
  const h = hex(d.slice(0, 12))
  if (h.startsWith('ffd8ff')) return 'image/jpeg'
  if (h.startsWith('89504e470d0a1a0a')) return 'image/png'
  if (h.startsWith('52494646') && h.slice(16) === '57454250') return 'image/webp'
  if (h.startsWith('255044462d')) return 'application/pdf'
  return null
}
export async function lerArquivo(campo, obrigatorio) {
  if (!campo || typeof campo === 'string' || !campo.size) {
    if (obrigatorio) throw new Falha('Anexe o comprovante em imagem ou PDF.')
    return null
  }
  if (campo.size > MAX) throw new Falha('O arquivo passa de 5 MB. Envie uma versão menor.')
  const dados = new Uint8Array(await campo.arrayBuffer())
  const tipo = tipoReal(dados)
  if (!tipo || tipo !== campo.type) throw new Falha('Formato de arquivo inválido. Use JPEG, PNG, WebP ou PDF.')
  return { dados, tipo, nome: limpo(campo.name, 150) || 'comprovante' }
}
export async function guardar(env, pasta, grupo, arq) {
  const chave = pasta + '/' + grupo + '/' + novoId()
  await env.BUCKET.put(chave, arq.dados, { httpMetadata: { contentType: arq.tipo } })
  return chave
}
async function entregar(env, chave, nome, tipo, ver, cache = 'no-store') {
  const obj = chave && (await env.BUCKET.get(chave))
  if (!obj) throw new Falha('Anexo não encontrado.', 404)
  const abrir = ver && tipo
  return new Response(obj.body, {
    headers: {
      'content-type': abrir ? tipo : 'application/octet-stream',
      'content-disposition': (abrir ? 'inline' : 'attachment') + "; filename*=UTF-8''" + encodeURIComponent(nome || 'comprovante'),
      'cache-control': cache,
      'x-content-type-options': 'nosniff',
    },
  })
}
export async function baixarComprovante(env, url, me, id) {
  const p = await q(env.DB, 'SELECT bolao_id,attachment_key,attachment_name,attachment_type FROM participants WHERE id=?', id).first()
  if (!p) throw new Falha('Anexo não encontrado.', 404)
  exigirGrupo(me, p.bolao_id)
  return entregar(env, p.attachment_key, p.attachment_name, p.attachment_type, url.searchParams.has('ver'))
}
// Comprovante da aposta: administração do bolão e todos que têm o link dele.
export async function baixarRecibo(env, url, me, id) {
  const f = await q(env.DB, 'SELECT f.*,c.bolao_id,c.removed FROM purchase_files f JOIN purchases c ON c.id=f.purchase_id WHERE f.id=?', id).first()
  if (!f) throw new Falha('Comprovante não encontrado.', 404)
  if (!me || !podeVer(me, f.bolao_id)) {
    const g = await porConvite(env, url.searchParams.get('bolao'))
    if (!g || g.id !== f.bolao_id || !f.shared || f.removed) throw new Falha('Comprovante não encontrado.', 404)
  }
  return entregar(env, f.file_key, f.file_name, f.file_type, true, 'private, max-age=600')
}
export async function ultimoSnapshot(env, grupo) {
  const f = await q(env.DB, 'SELECT version,created,snapshot FROM closings WHERE bolao_id=? ORDER BY version DESC LIMIT 1', grupo).first()
  return f && { version: f.version, created: f.created, ...JSON.parse(f.snapshot) }
}

// Retenção: depois do fechamento, o proprietário pode apagar os comprovantes Pix pessoais.
export async function apagarComprovantes(req, env, me) {
  exigirDono(me)
  const b = await corpoJson(req)
  const grupo = limpo(b.group)
  if (b.confirm !== 'APAGAR') throw new Falha('Digite APAGAR para confirmar.')
  const g = await q(env.DB, 'SELECT closed_at FROM boloes WHERE id=?', grupo).first()
  if (!g) throw new Falha('Bolão não encontrado.', 404)
  if (g.closed_at === null) throw new Falha('Feche o bolão antes de apagar os comprovantes.', 409)
  const lista = (await q(env.DB, 'SELECT id,attachment_key FROM participants WHERE bolao_id=? AND attachment_key IS NOT NULL', grupo).all()).results
  for (const p of lista) {
    await env.BUCKET.delete(p.attachment_key)
    await q(env.DB, 'UPDATE participants SET attachment_key=NULL,attachment_name=NULL WHERE id=?', p.id).run()
  }
  await historico(env, me, 'Comprovantes apagados', { grupo, detalhe: lista.length + ' arquivo(s)' }).run()
  return json({ ok: true, removed: lista.length })
}
