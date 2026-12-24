// Entrada do Worker. As constantes PAGINA, HASH_SCRIPT e ICONE são geradas por scripts/montar.mjs.
import { Falha, json, limpo } from './base.js'
import { quemSou, configurar, entrar, sair, trocarSenha, salvarAdmin } from './acesso.js'
import { excluirGrupo, visaoPublica, acompanhar, baseDoRateio, salvarGrupo, salvarPremio, renovarConvite } from './grupos.js'
import { avaliar, participar, salvarLugar, minhasInscricoes } from './inscricoes.js'
import { mudarPagamento, recusar, revelarPix } from './pagamentos.js'
import { baixarComprovante, baixarRecibo, apagarComprovantes } from './anexos.js'
import { salvarPlano, registrarCompra, removerCompra, anexarRecibo, removerRecibo, apostasPublicas, fechar, reabrir, fechamentoPublico } from './fechamento.js'
import { painel, exportarCsv } from './relatorios.js'
import { salvarNome, montarPagina } from './ajustes.js'

async function api(req, env, url) {
  const rota = req.method + ' ' + url.pathname
  if (req.method !== 'GET' && req.headers.get('origin') !== url.origin) throw new Falha('Origem inválida.', 403)
  switch (rota) {
    case 'GET /api/overview': return visaoPublica(env, url, await quemSou(req, env))
    case 'GET /api/follow': return acompanhar(env, url)
    case 'GET /api/split': return baseDoRateio(env, url)
    case 'GET /api/closing': return fechamentoPublico(env, url)
    case 'GET /api/bets': return apostasPublicas(env, url)
    case 'POST /api/setup': return configurar(req, env)
    case 'POST /api/login': return entrar(req, env)
    case 'POST /api/logout': return sair(req, env)
    case 'POST /api/evento': {
      const b = await corpoJson(req)
      if (!env.registro?.evento(b.etapa)) throw new Falha('Evento inválido.')
      if (b.tentativa && ['envio_inicio','envio_falhou','formulario_invalido'].includes(b.etapa)) {
        const g = await porConvite(env,b.tentativa.group)
        if(g) env.registro.identificar(g,b.tentativa)
      }
      return json({ok:true})
    }
    case 'POST /api/join': return participar(req, env)
    case 'POST /api/feedback': return avaliar(req, env)
    case 'POST /api/mine': return minhasInscricoes(req, env)
  }
  const me = await quemSou(req, env)
  const alvo = limpo(url.pathname.split('/')[3])
  if (req.method === 'GET' && url.pathname.startsWith('/api/game-receipt/')) return baixarRecibo(env, url, me, alvo)
  if (!me) throw new Falha('Entre como administrador.', 401)
  if (req.method === 'GET' && url.pathname.startsWith('/api/attachment/')) return baixarComprovante(env, url, me, alvo)
  if (req.method === 'POST' && url.pathname.startsWith('/api/reveal-pix/')) return revelarPix(env, me, alvo)
  switch (rota) {
    case 'POST /api/logs':
      exigirDono(me)
      if (!env.logs) throw new Falha('Logs indisponíveis.',503)
      return json({itens:env.logs.listar(new URLSearchParams(await corpoJson(req)))})
    case 'GET /api/logs':
      exigirDono(me)
      if (!env.logs) throw new Falha('Logs indisponíveis.',503)
      return json({itens:env.logs.listar(url.searchParams)})
    case 'GET /api/admin': return painel(env, me)
    case 'GET /api/export': return exportarCsv(env, url, me)
    case 'POST /api/admins': return salvarAdmin(req, env, me)
    case 'POST /api/password': return trocarSenha(req, env, me)
    case 'POST /api/delete-group': return excluirGrupo(req, env, me)
    case 'POST /api/groups': return salvarGrupo(req, env, me)
    case 'POST /api/prize': return salvarPremio(req, env, me)
    case 'POST /api/settings': return salvarNome(req, env, me)
    case 'POST /api/invite': return renovarConvite(req, env, me)
    case 'POST /api/plans': return salvarPlano(req, env, me)
    case 'POST /api/paid': return mudarPagamento(req, env, me)
    case 'POST /api/reject': return recusar(req, env, me)
    case 'POST /api/participant-place': return salvarLugar(req, env, me)
    case 'POST /api/purchases': return registrarCompra(req, env, me)
    case 'POST /api/purchases/remove': return removerCompra(req, env, me)
    case 'POST /api/purchases/file': return anexarRecibo(req, env, me)
    case 'POST /api/purchases/file/remove': return removerRecibo(req, env, me)
    case 'POST /api/close': return fechar(req, env, me)
    case 'POST /api/reopen': return reabrir(req, env, me)
    case 'POST /api/purge-receipts': return apagarComprovantes(req, env, me)
  }
  throw new Falha('Rota não encontrada.', 404)
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url)
    try {
      if (url.pathname.startsWith('/api/')) return await api(req, env, url)
      if (url.pathname === '/icone.png' && req.method === 'GET') {
        return new Response(Uint8Array.from(atob(ICONE), (c) => c.charCodeAt(0)), { headers: { 'content-type': 'image/png', 'cache-control': 'public, max-age=86400', 'x-content-type-options': 'nosniff' } })
      }
      if (url.pathname !== '/' || req.method !== 'GET') return new Response('Não encontrado', { status: 404 })
      return new Response(await montarPagina(env, url, PAGINA), {
        headers: {
          'content-type': 'text/html; charset=utf-8',
          'cache-control': 'no-store',
          'x-content-type-options': 'nosniff',
          'x-frame-options': 'DENY',
          'referrer-policy': 'no-referrer',
          'content-security-policy': "default-src 'self'; script-src 'sha256-" + HASH_SCRIPT + "'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
        },
      })
    } catch (e) {
      if (e instanceof Falha) {
        const { retryAfter, ...extra } = e.extra
        return json({ error: e.message, ...extra }, e.status, retryAfter ? { 'retry-after': String(retryAfter) } : {})
      }
      console.error('Falha interna na aplicação')
      return json({ error: 'Falha no servidor. Seus dados não foram alterados. Tente de novo.' }, 500)
    }
  },
}
