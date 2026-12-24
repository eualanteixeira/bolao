// Nome escolhido para o sistema e página inicial, com o título certo para a prévia do link.
import { Falha, json, limpo, q, corpoJson, historico } from './base.js'
import { exigirDono } from './acesso.js'
import { porConvite } from './grupos.js'

export const NOME_PADRAO = 'Bolão Fácil'
export async function nomeDoSistema(env) {
  return (await env.DB.prepare("SELECT value FROM app_settings WHERE key='name'").first())?.value || NOME_PADRAO
}
export async function salvarNome(req, env, me) {
  exigirDono(me)
  const nome = limpo((await corpoJson(req)).name, 200).replace(/\s+/g, ' ')
  if (nome.length < 2 || nome.length > 40) throw new Falha('Use um nome de 2 a 40 letras.')
  const antes = await nomeDoSistema(env)
  await env.DB.batch([
    q(env.DB, "INSERT INTO app_settings(key,value) VALUES('name',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", nome),
    historico(env, me, 'Nome do sistema alterado', { detalhe: antes + ' → ' + nome }),
  ])
  return json({ ok: true, name: nome })
}

// O script da página não muda aqui: só título, descrição e nome no topo recebem os dados do banco.
export async function montarPagina(env, url, modelo) {
  let nome = NOME_PADRAO
  let grupo = null
  try {
    nome = await nomeDoSistema(env)
    grupo = await porConvite(env, url.searchParams.get('bolao'))
  } catch (e) {
    console.error('Nome do sistema indisponível', e?.message)
  }
  const trocas = {
    NOME: nome,
    TITULO: grupo ? grupo.name + ' | ' + nome : nome,
    DESCRICAO: grupo ? 'Abra para participar e acompanhar o bolão.' : 'Organizador privado de bolões.',
    ORIGEM: url.origin,
  }
  return modelo.replace(/%(NOME|TITULO|DESCRICAO|ORIGEM)%/g, (_, k) => trocas[k].replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';'))
}
