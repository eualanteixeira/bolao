// Entrada, sessão e atualização periódica.
function topo() {
  const noPainel = !estado.convite && adm.d
  pintar($('topoAcoes'), estado.eu
    ? html`${!noPainel && html`<button data-acao="painel">Administração</button>`}<button data-acao="sair">Sair</button>`
    : html`<button data-acao="entrar">Organizador</button>`)
}
// O logo leva ao começo de onde a pessoa está: bolão aberto, painel ou página inicial.
acoes.inicio = () => {
  if (parte.grupo) return mostrarAba('overview')
  if (adm.d) return acoes.tela('dashboard')
  window.scrollTo(0, 0)
  return iniciar()
}
function telaInicial() {
  intitular()
  $('app').innerHTML = html`<main class="centro" id="conteudo"><div class="bilhete"><div class="corpo"><svg class="marca-dagua" aria-hidden="true"><use href="#trevo"/></svg><h1>Recebeu um link?</h1><p>Abra o link que o organizador enviou para participar e acompanhar o bolão.</p>${!estado.configurar && html`<div class="acoes"><button class="botao" data-acao="participarPorLink">Participar do bolão</button>${estado.anterior && html`<button class="botao vazado" data-acao="voltarAoBolao">Abrir ${estado.anterior.nome} de novo</button>`}</div>`}</div><div class="canhoto"><span>É quem organiza?</span><button class="botao ${!estado.configurar && 'vazado'}" style="margin-top:8px" data-acao="${estado.configurar ? 'configurar' : 'entrar'}">${estado.configurar ? 'Configurar primeiro acesso' : 'Entrar'}</button></div></div></main>`.s
}
// Aceita o link, a mensagem inteira do WhatsApp ou só o código. A lista de bolões nunca é pública.
const lerConvite = (texto) => (texto.match(/[?&]bolao=([\w-]+)/) || texto.trim().match(/^([\w-]+)$/))?.[1]
acoes.participarPorLink = async () => {
  let convite
  const ok = await dialogo({
    titulo: 'Participar do bolão', botao: 'Continuar',
    corpo: campo('Link do bolão', 'link', { extra: 'required autocomplete="off" autocapitalize="off" spellcheck="false"', ajuda: 'Cole o link que o organizador enviou no grupo.' }),
    aoEnviar: async (f) => {
      convite = lerConvite(f.get('link'))
      if (!convite) throw new Error('Este não parece ser um link de bolão. Copie o link inteiro que você recebeu.')
      if (!(await api('/api/overview?bolao=' + convite)).groups[0]) throw new Error('Bolão não encontrado. Peça o link atual ao organizador.')
    },
  })
  if (!ok) return
  estado.convite = convite
  history.replaceState(null, '', '/?bolao=' + refConvite() + '#join')
  return iniciar()
}
// Quem saiu da conta depois de abrir um link ainda consegue voltar a ele.
acoes.voltarAoBolao = () => {
  estado.convite = estado.anterior.convite
  history.replaceState(null, '', '/?bolao=' + refConvite())
  return iniciar()
}
function sessaoExpirou(e) {
  if (e.status !== 401 || !adm.d) return false
  // Remove da tela tudo o que é restrito antes de pedir o login.
  adm.d = null
  estado.eu = null
  calc.sujo = false
  topo()
  telaInicial()
  formEntrar('Sua sessão terminou. Entre de novo para continuar.').catch((x) => avisar(x.message))
  return true
}
async function abrirPainel() {
  estado.convite = null
  parte.grupo = null
  parte.sujo = false
  parte.geracao++
  const pedido = location.hash.startsWith('#admin-') ? location.hash.slice(7) : 'dashboard'
  adm.tela = TELAS.some(([k]) => k === pedido) ? pedido : 'dashboard'
  await carregarPainel()
  estado.eu = adm.d.me
  history.replaceState(null, '', '/#admin-' + adm.tela)
  topo()
  telaPainel()
}
const camposLogin = () => html`${campo('E-mail', 'email', { tipo: 'email', extra: 'required autocomplete="username"' })}${campo('Senha', 'password', { tipo: 'password', extra: 'required autocomplete="current-password"' })}`
async function formEntrar(texto) {
  const ok = await dialogo({ titulo: 'Organizador', botao: 'Entrar', corpo: html`${texto && html`<p class="nota alerta bloco">${texto}</p>`}${camposLogin()}<p class="apoio pequeno bloco">Esqueceu a senha? Peça a um proprietário para definir outra em Ajustes, no botão Editar ao lado do seu nome.</p>`, aoEnviar: (f) => enviar('/api/login', Object.fromEntries(f)) })
  if (ok) await abrirPainel()
}
acoes.entrar = async () => {
  if (!estado.convite) return formEntrar()
  // Pelo convite, o login leva ao painel. Só avisa se houver formulário preenchido.
  if (parte.sujo && !(await perguntar('Sair do bolão?', 'Você perderá o que preencheu na participação.', 'Continuar para o login'))) return
  return formEntrar()
}
acoes.configurar = async () => {
  const ok = await dialogo({
    titulo: 'Configurar primeiro acesso', botao: 'Criar proprietário',
    corpo: html`${campo('Código de configuração', 'token', { tipo: 'password', extra: 'required autocomplete="off"', ajuda: 'Na cópia local, o código aparece na janela do terminal.' })}${campo('Nome completo', 'name', { extra: 'required minlength="2" autocomplete="name"' })}${campo('E-mail', 'email', { tipo: 'email', extra: 'required autocomplete="username"' })}${campo('Senha', 'password', { tipo: 'password', extra: 'required minlength="12" maxlength="256" autocomplete="new-password"', ajuda: 'Mínimo de 12 caracteres.' })}`,
    aoEnviar: (f) => enviar('/api/setup', Object.fromEntries(f)),
  })
  if (ok) await abrirPainel()
}
acoes.painel = async () => {
  if (parte.sujo && !(await perguntar('Sair do bolão?', 'Você perderá o que preencheu na participação.', 'Ir para a administração'))) return
  parte.sujo = false
  await abrirPainel()
}
acoes.sair = async () => {
  if (!(await podeSair())) return
  if (parte.sujo && !(await perguntar('Sair da conta?', 'Você perderá o que preencheu na participação.', 'Sair'))) return
  await enviar('/api/logout', {})
  // Volta à tela inicial padrão, de onde quer que a pessoa saia. O logo passa a levar para ela.
  estado.eu = null
  estado.convite = null
  adm.d = null
  parte.grupo = null
  parte.sujo = false
  parte.geracao++
  history.replaceState(null, '', '/')
  topo()
  telaInicial()
  avisar('Você saiu.')
}

async function iniciar() {
  try {
    const d = await api('/api/overview' + (estado.convite ? '?bolao=' + refConvite() : ''))
    estado.eu = d.me
    estado.configurar = d.setup
    topo()
    if (estado.convite) d.groups[0] ? telaConvite(d.groups[0]) : semConvite()
    else if (d.me) await abrirPainel()
    else telaInicial()
  } catch (e) {
    $('app').innerHTML = html`<main class="centro"><h1>Não foi possível abrir</h1><p class="bloco">${e.message}</p><div class="acoes"><button class="botao forte" data-acao="reiniciar">Tentar novamente</button></div></main>`.s
  }
}
acoes.reiniciar = iniciar
window.addEventListener('beforeunload', (e) => { if (parte.sujo || calc.sujo) e.preventDefault() })
window.addEventListener('hashchange', () => { if (parte.grupo) mostrarAba(location.hash.slice(1)) })
async function atualizarSozinho() {
  if (document.hidden) return
  if (parte.grupo && $('v-overview')) return atualizarConvite()
  if (adm.d && ['dashboard', 'participants'].includes(adm.tela) && !$('dialogo').open) {
    try {
      await carregarPainel()
      if (adm.d && !$('dialogo').open) telas[adm.tela].atualizar?.()
    } catch (e) {
      if (!sessaoExpirou(e)) avisar('Sem atualização: ' + e.message)
    }
  }
}
setInterval(atualizarSozinho, 30000)
// Quem volta do aplicativo do banco vê logo a chave, o prazo e a situação atuais.
document.addEventListener('visibilitychange', atualizarSozinho)
iniciar()
