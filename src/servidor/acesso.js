// Login, sessão, papéis e equipe.
import { Falha, json, hex, aleatorio, resumo, limpo, novoId, q, corpoJson, limitar, rede, historico } from './base.js'

const SESSAO_MS = 43200000
const COOKIE = '__Host-bolao='
const normalEmail = (x) => limpo(x, 254).toLowerCase()
const emailValido = (x) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x)
const senhaValida = (s) => typeof s === 'string' && s.length >= 12 && s.length <= 256

async function hashSenha(senha, sal) {
  const te = new TextEncoder()
  const k = await crypto.subtle.importKey('raw', te.encode(senha), 'PBKDF2', false, ['deriveBits'])
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: te.encode(sal), iterations: 100000 }, k, 256))
}
function igual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false
  let n = 0
  for (let i = 0; i < a.length; i++) n |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return n === 0
}
const lerToken = (req) => {
  const t = (req.headers.get('cookie') || '').split(';').map((x) => x.trim()).find((x) => x.startsWith(COOKIE))?.slice(COOKIE.length)
  return t && /^[a-f0-9]{64}$/.test(t) ? t : null
}

export async function quemSou(req, env) {
  const token = lerToken(req)
  if (!token) return null
  const a = await q(
    env.DB,
    'SELECT a.id,a.name,a.email,a.role FROM sessions s JOIN admins a ON a.id=s.admin_id WHERE s.token_hash=? AND s.expires>? AND a.active=1',
    await resumo(token), Date.now(),
  ).first()
  if (!a) return null
  const g = a.role === 'owner' ? [] : (await q(env.DB, 'SELECT bolao_id FROM admin_groups WHERE admin_id=?', a.id).all()).results
  return { ...a, groups: g.map((x) => x.bolao_id) }
}
export const podeVer = (me, grupo) => me.role === 'owner' || me.groups.includes(grupo)
export function exigirDono(me) {
  if (me.role !== 'owner') throw new Falha('Somente um proprietário pode fazer isso.', 403)
}
export function exigirGrupo(me, grupo) {
  // Mesma resposta para bolão inexistente e não autorizado.
  if (!podeVer(me, grupo)) throw new Falha('Bolão não encontrado.', 404)
}

async function abrirSessao(env, adminId) {
  const token = aleatorio()
  const agora = Date.now()
  await env.DB.batch([
    q(env.DB, 'DELETE FROM sessions WHERE expires<=?', agora),
    q(env.DB, 'DELETE FROM rate_limits WHERE reset_at<=?', agora),
    q(env.DB, 'INSERT INTO sessions(token_hash,admin_id,expires) VALUES(?,?,?)', await resumo(token), adminId, agora + SESSAO_MS),
  ])
  return { 'set-cookie': COOKIE + token + '; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=43200' }
}

export async function configurar(req, env) {
  await limitar(env, 'setup', [rede(req)], 8, 900000)
  const b = await corpoJson(req)
  if (!env.ADMIN_SETUP_TOKEN || !igual(await resumo(String(b.token || '')), await resumo(env.ADMIN_SETUP_TOKEN))) {
    throw new Falha('Código de configuração inválido.', 403)
  }
  const nome = limpo(b.name)
  const email = normalEmail(b.email)
  if (nome.length < 2 || !emailValido(email) || !senhaValida(b.password)) {
    throw new Falha('Informe nome, e-mail e senha de pelo menos 12 caracteres.')
  }
  const id = novoId()
  const sal = aleatorio()
  const r = await q(
    env.DB,
    "INSERT INTO admins(id,email,name,salt,password_hash,role) SELECT ?,?,?,?,?,'owner' WHERE NOT EXISTS(SELECT 1 FROM admins)",
    id, email, nome, sal, await hashSenha(b.password, sal),
  ).run()
  if (!r.meta.changes) throw new Falha('O primeiro administrador já foi configurado.', 409)
  const prazo = Date.now() + 7 * 86400000
  const criar = 'INSERT OR IGNORE INTO boloes(id,name,branch,sector,deadline,pix_key,invite,legacy_link,company) VALUES(?,?,?,?,?,?,?,0,?)'
  await env.DB.batch([
    q(env.DB, criar, 'empresa', 'Bolão da Empresa', 'Matriz', 'Geral', prazo, '', aleatorio(16), 1),
    q(env.DB, criar, 'rua', 'Bolão da Rua', 'Rua de casa', 'Vizinhança', prazo, '', aleatorio(16), 0),
    historico(env, { id, name: nome }, 'Configuração inicial', { detalhe: 'Primeiro proprietário criado.' }),
  ])
  return json({ ok: true }, 200, await abrirSessao(env, id))
}

export async function entrar(req, env) {
  const b = await corpoJson(req)
  const email = normalEmail(b.email)
  const senha = typeof b.password === 'string' ? b.password : ''
  // O limite por conta e rede evita que colegas na mesma rede se bloqueiem.
  await limitar(env, 'login-rede', [rede(req)], 100, 900000)
  const chave = await limitar(env, 'login', [rede(req), email], 10, 900000)
  const a = senha.length > 256 ? null : await q(env.DB, 'SELECT * FROM admins WHERE email=? AND active=1', email).first()
  const h = await hashSenha(senha.slice(0, 256), a?.salt || '0'.repeat(64))
  if (!a || !igual(h, a.password_hash)) throw new Falha('E-mail ou senha inválidos.', 401)
  await q(env.DB, 'DELETE FROM rate_limits WHERE key=?', chave).run()
  return json({ ok: true }, 200, await abrirSessao(env, a.id))
}

export async function sair(req, env) {
  const token = lerToken(req)
  if (token) await q(env.DB, 'DELETE FROM sessions WHERE token_hash=?', await resumo(token)).run()
  return json({ ok: true }, 200, { 'set-cookie': COOKIE + '; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0' })
}

export async function trocarSenha(req, env, me) {
  await limitar(env, 'senha', [me.id], 10, 900000)
  const b = await corpoJson(req)
  const a = await q(env.DB, 'SELECT salt,password_hash FROM admins WHERE id=?', me.id).first()
  if (!igual(await hashSenha(String(b.current || '').slice(0, 256), a.salt), a.password_hash)) throw new Falha('A senha atual não confere.', 403)
  if (!senhaValida(b.password)) throw new Falha('A nova senha precisa ter de 12 a 256 caracteres.')
  const sal = aleatorio()
  await env.DB.batch([
    q(env.DB, 'UPDATE admins SET salt=?,password_hash=? WHERE id=?', sal, await hashSenha(b.password, sal), me.id),
    q(env.DB, 'DELETE FROM sessions WHERE admin_id=?', me.id),
    historico(env, me, 'Senha alterada', { alvo: me.id }),
  ])
  return json({ ok: true }, 200, await abrirSessao(env, me.id))
}

// Sem id cria. Com id altera papel, grupos, acesso e, se enviada, a senha.
export async function salvarAdmin(req, env, me) {
  exigirDono(me)
  await limitar(env, 'equipe', [me.id], 60, 3600000)
  const b = await corpoJson(req)
  const nome = limpo(b.name)
  const papel = b.role === 'collaborator' ? 'collaborator' : 'owner'
  const ativo = b.active === false ? 0 : 1
  const pedidos = Array.isArray(b.groups) ? [...new Set(b.groups.map((x) => limpo(x)))].slice(0, 200) : []
  if (nome.length < 2) throw new Falha('Informe o nome completo.')
  if (b.role !== 'owner' && b.role !== 'collaborator') throw new Falha('Escolha o tipo de acesso.')
  const validos = new Set((await env.DB.prepare('SELECT id FROM boloes').all()).results.map((x) => x.id))
  const grupos = papel === 'owner' ? [] : pedidos.filter((g) => validos.has(g))
  if (papel === 'collaborator' && ativo && !grupos.length) throw new Falha('Escolha ao menos um bolão para o colaborador.')
  const vincular = (id) => [
    q(env.DB, 'DELETE FROM admin_groups WHERE admin_id=?', id),
    ...grupos.map((g) => q(env.DB, 'INSERT INTO admin_groups(admin_id,bolao_id) VALUES(?,?)', id, g)),
  ]
  const detalhe = nome + ' • ' + (papel === 'owner' ? 'proprietário' : 'colaborador em ' + grupos.length + ' bolão(ões)') + (ativo ? '' : ' • acesso desativado')
  const alvo = limpo(b.id)

  if (!alvo) {
    const email = normalEmail(b.email)
    if (!emailValido(email) || !senhaValida(b.password)) throw new Falha('Informe e-mail e senha de pelo menos 12 caracteres.')
    if (await q(env.DB, 'SELECT id FROM admins WHERE email=?', email).first()) throw new Falha('E-mail já cadastrado.', 409)
    const id = novoId()
    const sal = aleatorio()
    await env.DB.batch([
      q(env.DB, 'INSERT INTO admins(id,email,name,salt,password_hash,role) VALUES(?,?,?,?,?,?)', id, email, nome, sal, await hashSenha(b.password, sal), papel),
      ...vincular(id),
      historico(env, me, 'Acesso criado', { alvo: id, detalhe }),
    ])
    return json({ ok: true, id }, 201)
  }
  if (alvo === me.id && (papel !== 'owner' || !ativo)) throw new Falha('Você não pode remover o seu próprio acesso.', 409)
  // Uma sessão esquecida aberta não pode bastar para tomar a conta.
  if (alvo === me.id && b.password) throw new Falha('Para mudar a sua senha, use Trocar minha senha. Ela pede a senha atual.', 409)
  if (b.password && !senhaValida(b.password)) throw new Falha('A nova senha precisa ter de 12 a 256 caracteres.')
  const r = await q(
    env.DB,
    "UPDATE admins SET name=?,role=?,active=? WHERE id=? AND ((?='owner' AND ?=1) OR EXISTS(SELECT 1 FROM admins o WHERE o.role='owner' AND o.active=1 AND o.id<>?))",
    nome, papel, ativo, alvo, papel, ativo, alvo,
  ).run()
  if (!r.meta.changes) throw new Falha('Administrador não encontrado ou único proprietário ativo.', 409)
  const extra = []
  if (b.password) {
    const sal = aleatorio()
    extra.push(q(env.DB, 'UPDATE admins SET salt=?,password_hash=? WHERE id=?', sal, await hashSenha(b.password, sal), alvo))
  }
  if ((b.password || !ativo) && alvo !== me.id) extra.push(q(env.DB, 'DELETE FROM sessions WHERE admin_id=?', alvo))
  await env.DB.batch([...vincular(alvo), ...extra, historico(env, me, 'Acesso alterado', { alvo, detalhe: detalhe + (b.password ? ' • senha redefinida' : '') })])
  return json({ ok: true, id: alvo })
}
