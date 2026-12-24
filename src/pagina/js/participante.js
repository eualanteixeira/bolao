// Jornada de quem recebeu o link do bolão.
const ABAS = [['overview', 'Visão geral'], ['join', 'Participar'], ['people', 'Participantes'], ['split', 'Rateio']]
const parte = { grupo: null, aba: 'overview', pagina: 0, filtro: 'all', busca: '', premio: 0, base: null, escolhidas: new Set(), envio: null, sujo: false, geracao: 0, minhas: [] }
const refConvite = () => encodeURIComponent(estado.convite)
const encerrado = (g) => g.closed || g.prize_won !== null || agora() >= g.deadline

// Este aparelho guarda só os códigos dos envios feitos nele. Nome, valor e situação vêm sempre do servidor,
// que devolve apenas os do bolão aberto. Assim continua valendo quando o organizador troca o link.
const CHAVE_ENVIOS = 'bolao:envios'
function lerEnvios() {
  try {
    const l = JSON.parse(localStorage.getItem(CHAVE_ENVIOS))
    return Array.isArray(l) ? l.filter((x) => typeof x === 'string').slice(-50) : []
  } catch { return [] }
}
function gravarEnvios(l) { try { localStorage.setItem(CHAVE_ENVIOS, JSON.stringify(l.slice(-50))) } catch {} }
const lembrarEnvio = (codigo) => gravarEnvios([...lerEnvios().filter((x) => x !== codigo), codigo])
async function buscarMinhas() {
  const submissions = lerEnvios()
  return submissions.length ? (await enviar('/api/mine', { group: estado.convite, submissions })).mine : []
}
const participando = () => parte.minhas.some((m) => m.status !== 'rejected')
const SITUACAO = {
  pending: ['espera', 'Pendente', 'O organizador ainda vai conferir o Pix no extrato. Não precisa enviar de novo.'],
  paid: ['', 'Confirmado', 'Pagamento conferido. Você está no bolão.'],
  rejected: ['ruim', 'Recusada', 'Esta inscrição não está valendo. Fale com o organizador antes de pagar de novo.'],
}
const pintarMinhas = () => parte.minhas.length > 0 && html`<section class="folha" id="minhas"><div class="cabeca"><h2>${parte.minhas.length === 1 ? 'Sua participação' : 'Suas participações'}</h2><button type="button" class="botao leve" data-acao="esquecer">Esquecer neste aparelho</button></div>
  <ul class="linhas apostas">${parte.minhas.map((m) => {
    const [cor, titulo, texto] = SITUACAO[m.status]
    return html`<li><div class="cabeca"><div><b>${m.name}</b><br><span class="apoio pequeno">Protocolo ${m.protocol}, ${quando(m.created)}</span></div><div><b class="num">${reais(m.amount)}</b> <span class="selo ${cor}">${titulo}</span></div></div>${bolinhas(m.numbers)}<p class="pequeno">${texto}${m.reason && html`<br><b>Motivo:</b> ${m.reason}`}</p></li>`
  })}</ul></section>`
acoes.esquecer = async () => {
  if (!(await perguntar('Esquecer neste aparelho?', 'A inscrição continua valendo no bolão. Só este aparelho deixa de mostrar que ela é sua.', 'Esquecer'))) return
  const daqui = new Set(parte.minhas.map((m) => m.submission))
  gravarEnvios(lerEnvios().filter((x) => !daqui.has(x)))
  parte.minhas = []
  pintarJaParticipa()
  await atualizarConvite()
}

function telaConvite(g) {
  parte.grupo = g
  parte.minhas = []
  estado.anterior = { convite: estado.convite, nome: g.name }
  intitular(g.name)
  $('app').innerHTML = html`<div class="quadro"><aside class="lado"><b>${g.name}</b><nav class="menu" aria-label="Telas do bolão">${ABAS.map(([k, v]) => html`<button data-acao="aba" data-id="${k}">${v}</button>`)}</nav></aside>
  <main id="conteudo" tabindex="-1"><div id="falha" class="nota alerta fixo" role="alert" hidden></div>${ABAS.map(([k]) => html`<section id="v-${k}" hidden></section>`)}</main></div>`.s
  montarParticipar()
  montarPessoas()
  montarRateio()
  mostrarAba(location.hash.slice(1), false)
  atualizarConvite()
}
function mostrarAba(aba, mover = true) {
  parte.aba = ABAS.some(([k]) => k === aba) ? aba : 'overview'
  for (const [k] of ABAS) $('v-' + k).hidden = k !== parte.aba
  for (const b of document.querySelectorAll('.menu button')) b.dataset.id === parte.aba ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')
  if (mover) {
    history.replaceState(null, '', location.pathname + location.search + '#' + parte.aba)
    window.scrollTo(0, 0)
    atualizarConvite()
  }
}
acoes.aba = (id) => mostrarAba(id)

// Atualiza dados sem recriar o formulário: campos, arquivo, foco e rolagem ficam como estão.
async function atualizarConvite() {
  const vez = ++parte.geracao
  const id = refConvite()
  try {
    const [visao, resumo, contas, compras, minhas, pessoas, base] = await Promise.all([
      api('/api/overview?bolao=' + id),
      api('/api/follow?limit=8&id=' + id),
      api('/api/closing?id=' + id),
      api('/api/bets?id=' + id),
      buscarMinhas(),
      parte.aba === 'people' ? buscarPessoas() : null,
      parte.aba === 'split' ? api('/api/split?id=' + id) : null,
    ])
    if (vez !== parte.geracao || !$('v-overview')) return
    const g = visao.groups[0]
    if (!g) return semConvite()
    if (g.pix_key !== parte.grupo.pix_key || g.pix_holder !== parte.grupo.pix_holder || g.pix_bank !== parte.grupo.pix_bank) parte.pixMudou = true
    const cotaAntes = parte.grupo.quota
    parte.grupo = g
    parte.minhas = minhas
    solicitarAvaliacao(minhas.find(x => x.feedbackPending))
    pintarVisao(g, resumo, contas.closing, compras.bets)
    pintarJaParticipa()
    pintarCota(cotaAntes)
    pintarDestino()
    pintarLugar()
    if (pessoas) pintarPessoas(pessoas)
    if (base) { parte.base = base; pintarRateio() }
    $('falha').hidden = true
  } catch (e) {
    if (vez !== parte.geracao || !$('falha')) return
    $('falha').hidden = false
    pintar($('falha'), html`<p>Não foi possível atualizar. O que está na tela pode estar desatualizado.</p><div class="acoes"><button class="botao leve" data-acao="tentar">Tentar novamente</button></div>`)
  }
}
acoes.tentar = async (_, b) => { b.disabled = true; await atualizarConvite(); b.disabled = false }

function semConvite() {
  parte.grupo = null
  intitular()
  $('app').innerHTML = html`<main class="centro" id="conteudo"><h1>Este link não funciona mais</h1><p class="bloco">O bolão não foi encontrado ou o organizador trocou o link. Peça o link atual a quem convidou você.</p></main>`.s
}

const linhaPessoa = (p) => html`<li>${pessoa(p.name, local(p))}<span class="num">${p.amount === null ? 'Valor privado' : reais(p.amount)}</span><span>${selo(p.paid)}</span>${p.numbers ? bolinhas(JSON.parse(p.numbers)) : html`<span class="apoio pequeno">Palpite privado</span>`}</li>`

// Mostra o prêmio ganho, quando houver, ou o anunciado pelo organizador.
const premioNoBilhete = (g) => {
  const [rotulo, valor] = g.prize_won > 0 ? ['O bolão ganhou', reais(g.prize_won)] : g.prize_won === 0 ? ['Resultado do sorteio', 'Não foi desta vez'] : g.prize_estimate ? ['Prêmio anunciado', reais(g.prize_estimate)] : []
  return valor && html`<p class="premio"><span>${rotulo}</span><strong>${valor}</strong></p>`
}
function pintarVisao(g, d, contas, apostas) {
  const fim = encerrado(g)
  pintar($('v-overview'), html`<div class="bilhete"><div class="corpo"><svg class="marca-dagua" aria-hidden="true"><use href="#trevo"/></svg><h1>${g.name}</h1><p>${local(g) || 'Grupo privado'}</p>${g.quota && html`<p>Valor da cota: <b class="num">${reais(g.quota)}</b></p>`}${premioNoBilhete(g)}
  <div class="acoes">${g.prize_won > 0 ? html`<button class="botao" data-acao="aba" data-id="split">Ver a divisão do prêmio</button>` : html`<button class="botao" data-acao="aba" data-id="join" ${fim && 'disabled'}>${fim ? 'Inscrições encerradas' : participando() ? 'Fazer outra participação' : 'Participar do bolão'}</button>`}<button class="botao vazado" data-acao="compartilhar">Compartilhar</button></div></div>
  <div class="canhoto"><span>${fim ? 'Prazo' : 'Tempo para participar'}</span><strong ${g.closed || g.prize_won !== null ? '' : new Marcacao('data-prazo="' + Number(g.deadline) + '"')}>${g.closed ? 'Bolão fechado' : fim ? 'Encerrado' : '…'}</strong><span>Até ${quando(g.deadline)} (${fuso(g.deadline)})</span></div></div>
  ${pintarMinhas()}
  <dl class="numeros"><div><dt>Arrecadado</dt><dd>${reais(d.collected)}</dd></div><div><dt>Inscrições</dt><dd>${d.total}</dd></div><div><dt>Confirmadas</dt><dd>${d.confirmed}</dd></div><div><dt>Pendentes</dt><dd>${d.total - d.confirmed}</dd></div></dl>
  ${(apostas.length > 0 || fim) && pintarApostas(apostas)}
  ${contas && pintarContas(contas)}
  <section class="folha bloco"><div class="cabeca"><h2>Quem está participando</h2>${d.total > 0 && html`<button class="botao leve" data-acao="aba" data-id="people">Ver todos (${d.total})</button>`}</div>${d.people.length ? html`<ul class="linhas l-pessoas">${d.people.map(linhaPessoa)}</ul>` : html`<p class="vazio">Ninguém se inscreveu ainda. Seja a primeira pessoa do grupo.</p>`}</section>`)
  for (const el of document.querySelectorAll('[data-prazo]')) el.textContent = contagem(Number(el.dataset.prazo))
}
const nomeCompra = (x) => x.description || (x.games.length ? plural(x.games.length, 'jogo comprado', 'jogos comprados') : 'Compra das apostas')
// Comprovantes da compra: visíveis a todos do bolão assim que o organizador anexa.
const pintarApostas = (lista) => html`<section class="folha"><h2>Apostas compradas</h2>${lista.length ? html`<ul class="linhas apostas">${lista.map((x) => html`<li><div class="cabeca"><div><b>${nomeCompra(x)}</b><br><span class="apoio pequeno">${quando(x.created)}</span></div><b class="num">${reais(x.amount)}</b></div>
  ${x.files.length ? galeria(x.files, '?bolao=' + refConvite()) : html`<p class="apoio pequeno">O comprovante ainda não foi anexado.</p>`}
  ${x.games.length > 0 && html`<div class="jogos">${x.games.map(bolinhas)}</div>`}</li>`)}</ul>` : html`<p class="vazio">O comprovante aparece aqui assim que o organizador comprar os jogos.</p>`}</section>`
const pintarContas = (c) => html`<section class="folha"><div class="cabeca"><div><h2>Prestação de contas</h2><p class="apoio pequeno">Versão ${c.version}, de ${quando(c.created)}</p></div></div>
  ${c.revising && html`<p class="nota alerta">O organizador reabriu o bolão para corrigir dados. Uma nova versão será publicada.</p>`}
  <dl class="numeros tres"><div><dt>Confirmado</dt><dd>${reais(c.collected)}</dd></div><div><dt>Gasto</dt><dd>${reais(c.spent)}</dd></div><div><dt>Sobra</dt><dd>${reais(c.leftover)}</dd></div></dl></section>`

acoes.compartilhar = async () => {
  const link = location.origin + '/?bolao=' + refConvite()
  if (!navigator.share) return copiar(link, 'Link copiado. Cole no grupo.')
  try {
    await navigator.share({ title: parte.grupo.name, text: parte.grupo.name + ': participe e acompanhe pelo link', url: link })
  } catch (e) {
    if (e.name !== 'AbortError') await copiar(link, 'Link copiado. Cole no grupo.')
  }
}

// ---- Participar
// Rascunho só desta aba: recarregar ou voltar do aplicativo do banco não apaga o que já foi digitado.
// Guarda também o código do envio, para que repetir depois de uma queda não crie outra inscrição.
const RASCUNHO = ['name', 'amount', 'branch', 'sector', 'pix', 'empresa']
const chaveRascunho = () => 'bolao:rascunho:' + estado.convite
function guardarRascunho() {
  const campos = $('formParticipar')?.elements
  if (!campos) return
  try { sessionStorage.setItem(chaveRascunho(), JSON.stringify({ envio: parte.envio, numeros: [...parte.escolhidas], campos: RASCUNHO.map((c) => campos[c].value) })) } catch {}
}
function lerRascunho() {
  try { return JSON.parse(sessionStorage.getItem(chaveRascunho())) } catch { return null }
}
function apagarRascunho() { try { sessionStorage.removeItem(chaveRascunho()) } catch {} }

function montarParticipar() {
  const antes = lerRascunho()
  parte.escolhidas = new Set(antes?.numeros)
  parte.envio = antes?.envio || crypto.randomUUID()
  parte.sujo = false
  $('v-join').innerHTML = html`<div class="cabeca"><div><h1>Participar</h1><p class="apoio">Três passos. Leva cerca de dois minutos.</p></div></div>
  <div id="jaParticipa"></div>
  <div class="folha"><form id="formParticipar" novalidate><section class="passo"><h2><span>1</span>Faça o Pix</h2>${campo('Valor da participação (R$)', 'amount', { extra: DINHEIRO, valor: '', ajuda: html`<span id="ajudaCota"></span>` })}<div id="destino"></div></section>
  <section class="passo"><h2><span>2</span>Envie seus dados</h2>
  ${antes && html`<p class="nota bloco">Recuperamos o que você já tinha preenchido. Anexe o comprovante de novo.</p>`}
  <div class="dupla">${campo('Nome completo', 'name', { extra: 'required minlength="2" maxlength="120" autocomplete="name"' })}</div>
  <div id="empresaSuporte" hidden>${campo('Empresa (opcional)', 'empresa', { extra: 'maxlength="100" autocomplete="organization"', ajuda:'Para o organizador localizar sua tentativa em caso de erro.' })}</div>
  <div class="dupla" id="lugar" hidden>${campo('Sua filial', 'branch', { extra: 'maxlength="60" list="filiais" autocomplete="off"' })}${campo('Seu setor', 'sector', { extra: 'maxlength="60" list="setores" autocomplete="off"' })}<datalist id="filiais"></datalist><datalist id="setores"></datalist></div>
  ${campo('Sua chave Pix', 'pix', { extra: 'required maxlength="254" autocomplete="off"', ajuda: 'Para receber sua parte ou uma devolução. Só a administração vê.' })}
  ${campoAnexo('Comprovante do Pix', 'receipt', { obrigatorio: true, ajuda: 'Foto, captura de tela ou PDF. Só a administração vê.' })}</section>
  <section class="passo etapa-dezenas"><h2><span>3</span>Escolha 1 palpite de 6 dezenas</h2><p class="contagem bloco" id="contagem" role="status">0 de 6 escolhidas</p>
  <div class="volante" role="group" aria-label="Dezenas de 01 a 60">${Array.from({ length: 60 }, (_, i) => html`<button type="button" class="bola" aria-pressed="false" data-acao="dezena" data-id="${i + 1}">${dois(i + 1)}</button>`)}</div>
  <div class="acoes botoes-dezenas"><button type="button" class="botao leve" data-acao="limparDezenas">Limpar dezenas</button><button type="button" class="botao leve" data-acao="completar">Completar ao acaso</button></div></section>
  <section class="passo"><p class="apoio" id="avisoDados"></p>
  <p class="erro" role="alert" id="erroParticipar"></p><div class="acoes"><button class="botao forte" type="submit" id="enviarParticipar">Enviar participação</button></div></section></form></div>`.s
  $('formParticipar').oninput = () => { parte.sujo = true; guardarRascunho() }
  $('c-amount').oninput = () => desenharPix(parte.grupo)
  $('formParticipar').onsubmit = enviarParticipacao
  parte.pixMudou = false
  if (antes) {
    RASCUNHO.forEach((c, i) => { $('formParticipar').elements[c].value = antes.campos?.[i] || '' })
    marcarDezenas()
  }
  pintarDestino()
  pintarLugar()
  pintarCota(parte.grupo.quota)
  pintarJaParticipa()
}
function pintarCota() {
  const cota = parte.grupo.quota
  pintar($('ajudaCota'),html`${cota ? 'Cota mínima de ' + reais(cota) + '. ' : ''}Deixe em branco para escolher o valor no banco. Antes de enviar o comprovante, informe aqui quanto pagou.`)
}
function pintarJaParticipa() {
  pintar($('jaParticipa'), participando() ? html`<div class="nota bloco"><p><b>Você já está participando deste bolão.</b> Só preencha de novo se for outra participação, com outro Pix.</p><div class="acoes"><button type="button" class="botao leve" data-acao="aba" data-id="overview">Ver minha participação</button></div></div>` : html``)
}
// Filial e setor só aparecem em bolão de empresa, mesmo que o organizador mude a opção com o formulário aberto.
function pintarLugar() {
  const g = parte.grupo
  if (!$('lugar')) return
  $('lugar').hidden = !g.company
  $('empresaSuporte').hidden = !g.company
  const opcoes = (lista) => html`${(lista || []).map((x) => html`<option value="${x}"></option>`)}`
  pintar($('filiais'), opcoes(g.branches))
  pintar($('setores'), opcoes(g.sectors))
  pintar($('avisoDados'), html`Seu nome, ${g.company && 'filial, setor, '}valor, situação do pagamento e palpite aparecem para todos que têm o link. Sua chave Pix e seu comprovante, só para a administração. Ao tentar enviar, o proprietário poderá consultar os dados informados por até 30 dias para suporte, inclusive em caso de erro. O registro técnico contém apenas o final da chave e a situação do anexo.`)
}
function pintarDestino() {
  const g = parte.grupo
  if (!$('destino')) return
  const fim = encerrado(g)
  pintar($('destino'), html`${parte.pixMudou && html`<p class="nota ruim bloco" role="alert"><b>Os dados do Pix mudaram.</b> Confira o banco, o titular e a chave antes de pagar. Se você já pagou na chave anterior, avise o organizador.</p>`}
  ${fim ? html`<p class="nota alerta bloco">As inscrições encerraram. Não faça o Pix. O que você preencheu continua na tela.</p>`
    : /^\d{11}$/.test(g.pix_key) && !cpfPix(g.pix_key) ? html`<p class="nota alerta bloco">O organizador precisa conferir o tipo da chave Pix e salvar o celular com DDI antes de receber.</p>`
    : g.pix_key ? html`<div class="pix"><dl>${g.quota && html`<dt>Cota mínima</dt><dd class="num">${reais(g.quota)}</dd>`}<dt>Quem recebe</dt><dd>${g.pix_holder || 'Titular não informado'}</dd><dt>Banco recebedor</dt><dd>${g.pix_bank || 'Não informado'}</dd><dt>Chave Pix</dt><dd>${g.pix_key}</dd></dl><button type="button" class="botao" data-acao="copiarPix">Copiar chave</button></div><div id="qrPix"></div>`
    : html`<p class="nota alerta bloco">O organizador ainda não cadastrou a chave Pix. Fale com ele antes de pagar.</p>`}`)
  desenharPix(g)
  const b = $('enviarParticipar')
  if (b && !b.dataset.ocupado) { b.disabled = fim; b.textContent = fim ? 'Inscrições encerradas' : 'Enviar participação' }
}
aCada.push(() => { if (parte.grupo && $('destino')) pintarDestino() })

acoes.copiarPix = () => copiarDestino(false)
acoes.copiarCodigoPix = () => copiarDestino(true)
async function copiarDestino(comCodigo) {
  const anterior = comCodigo ? pixAtual(parte.grupo).codigo : null
  // Confere titular, chave e prazo no servidor antes de copiar.
  const antes = parte.grupo
  const g = (await api('/api/overview?bolao=' + refConvite())).groups[0]
  if (!g) return semConvite()
  parte.grupo = g
  const mudou = g.pix_key !== antes.pix_key || g.pix_holder !== antes.pix_holder || g.pix_bank !== antes.pix_bank || g.pix_city !== antes.pix_city || g.quota !== antes.quota
  if (mudou) { parte.pixMudou = true; pintarCota() }
  pintarDestino()
  if (mudou) return avisar('Os dados do Pix mudaram. Confira antes de copiar novamente.')
  if (encerrado(g)) return avisar('As inscrições encerraram. A chave não foi copiada.')
  parte.pixMudou = false
  if (comCodigo && (!anterior || anterior !== pixAtual(g).codigo)) return avisar('Confira o valor e copie novamente.')
  if (comCodigo) return copiar(anterior, 'Pix copiado. Confira o valor e o titular no banco.')
  await copiar(g.pix_key, 'Chave copiada. Confira o nome ' + g.pix_holder + ' no seu banco.')
  pintarDestino()
}
function marcarDezenas() {
  for (const b of document.querySelectorAll('.bola')) b.setAttribute('aria-pressed', String(parte.escolhidas.has(Number(b.dataset.id))))
  $('contagem').textContent = parte.escolhidas.size + ' de 6 escolhidas'
}
function pintarDezenas() {
  parte.sujo = true
  marcarDezenas()
  guardarRascunho()
  if ($('contagem').nextElementSibling === $('erroParticipar')) $('erroParticipar').textContent = ''
}
acoes.dezena = (id) => {
  const n = Number(id)
  if (!parte.escolhidas.delete(n)) {
    if (parte.escolhidas.size >= 6) return avisar('Você já escolheu 6. Toque em uma dezena marcada para trocar.')
    parte.escolhidas.add(n)
  }
  pintarDezenas()
}
acoes.limparDezenas = () => { parte.escolhidas.clear(); pintarDezenas() }
acoes.completar = () => {
  while (parte.escolhidas.size < 6) {
    const x = crypto.getRandomValues(new Uint8Array(1))[0]
    if (x < 240) parte.escolhidas.add((x % 60) + 1) // descarta 240 a 255 para manter chances iguais
  }
  pintarDezenas()
}
async function enviarParticipacao(e) {
  e.preventDefault()
  const f = e.target
  const erro = $('erroParticipar')
  const referencia = f.elements.receipt.dataset.ref || novaReferencia()
  delete f.elements.receipt.dataset.ref
  const contexto = () => {
    const c = f.elements, pix = c.pix.value.trim()
    return {group:estado.convite,name:c.name.value,empresa:c.empresa.value,branch:c.branch.value,sector:c.sector.value,
      valor:lerReais(c.amount.value),numbers:[...parte.escolhidas],finalPix:pix.length>4?pix.slice(-2):'',
      anexo:anexos.has(c.receipt)?'selecionado':c.receipt.dataset.falhou?'erro':'ausente'}
  }
  const parar = (texto, el, depoisDe) => {
    eventoTecnico(el ? 'formulario_invalido' : 'envio_falhou',referencia,true,contexto())
    mostrarErro(erro,texto+' Código de suporte '+referencia,el,depoisDe)
  }
  erro.textContent = ''
  const valor = lerReais(f.elements.amount.value)
  if (f.elements.name.value.trim().length < 2) return parar('Informe seu nome completo.', f.elements.name)
  if (valor && valor < parte.grupo.quota) return parar('Cota mínima de ' + reais(parte.grupo.quota), f.elements.amount)
  if (!valor || valor > 100000000) return parar('Informe o valor enviado, por exemplo 30,00.', f.elements.amount)
  if (parte.grupo.company && !f.elements.branch.value.trim()) return parar('Informe sua filial.', f.elements.branch)
  if (parte.grupo.company && !f.elements.sector.value.trim()) return parar('Informe seu setor.', f.elements.sector)
  if (!f.elements.pix.value.trim()) return parar('Informe sua chave Pix.', f.elements.pix)
  if (!anexos.get(f.elements.receipt)) return parar('Anexe o comprovante do Pix.', f.elements.receipt)
  if (parte.escolhidas.size !== 6) return parar('Escolha 6 dezenas. ' + (parte.escolhidas.size === 5 ? 'Falta 1.' : 'Faltam ' + (6 - parte.escolhidas.size) + '.'), document.querySelector('.bola'), $('contagem'))
  const b = $('enviarParticipar')
  b.disabled = true
  b.dataset.ocupado = '1'
  b.textContent = 'Enviando…'
  eventoTecnico('envio_inicio',referencia,true,contexto())
  try {
    f.inert = true
    const { arquivo, url } = await anexos.get(f.elements.receipt)
    const d = await dadosDe(f)
    d.set('amount', (valor / 100).toFixed(2))
    d.set('group', estado.convite)
    d.set('numbers', JSON.stringify([...parte.escolhidas]))
    d.set('submission', parte.envio)
    lembrarEnvio(parte.envio) // antes de enviar: se a resposta se perder, a inscrição ainda é reconhecida
    const r = await confirmarEnvio(d, texto => { b.textContent = texto },api,referencia)
    eventoTecnico(r.recuperado ? 'recuperado' : 'confirmado',referencia)
    parte.sujo = false
    apagarRascunho()
    $('v-join').innerHTML = html`<div class="folha"><h1 tabindex="-1">Participação enviada</h1><p class="bloco">O organizador vai conferir o Pix no extrato. Até lá, sua inscrição aparece como pendente.</p><div class="bloco">${bolinhas([...parte.escolhidas].sort((a, x) => a - x))}</div><p class="bloco">Protocolo: <b class="num">${r.protocol}</b></p>${arquivo.type === 'application/pdf' ? html`<p class="certo bloco">Comprovante recebido: ${arquivo.name}</p>` : html`<p class="certo bloco">Comprovante recebido</p><button type="button" class="ver pequena" data-acao="ampliar" aria-label="Ampliar o comprovante enviado"><img src="${url}" alt="Comprovante enviado"></button>`}<div class="acoes"><button class="botao forte" data-acao="aba" data-id="people">Ver participantes</button><button class="botao" data-acao="outra">Fazer outra participação</button></div></div>`.s
    window.scrollTo(0, 0)
    $('v-join').querySelector('h1').focus()
    // Um segundo toque apressado não pode acionar os botões que acabaram de aparecer.
    $('v-join').classList.add('calma')
    setTimeout(() => $('v-join')?.classList.remove('calma'), 900)
    if (r.feedbackPending !== false) solicitarAvaliacao({ submission: parte.envio, protocol: r.protocol })
    atualizarConvite()
  } catch (x) {
    // O mesmo código de envio é mantido: repetir depois de uma queda não duplica a inscrição.
    parar(x.message)
    atualizarConvite()
  } finally {
    f.inert = false
    delete b.dataset.ocupado
    if ($('enviarParticipar')) pintarDestino()
  }
}
acoes.outra = () => montarParticipar()

// ---- Participantes
function montarPessoas() {
  $('v-people').innerHTML = html`<div class="cabeca"><h1>Participantes</h1></div><div class="folha"><div class="barra"><input id="buscaPessoas" type="search" placeholder="${parte.grupo.company ? 'Buscar por nome, filial ou setor' : 'Buscar por nome'}" aria-label="Buscar em todo o bolão"><select id="filtroPessoas" aria-label="Situação do pagamento"><option value="all">Todos</option><option value="paid">Confirmados</option><option value="pending">Pendentes</option></select></div><div id="listaPessoas" aria-live="polite"><p class="vazio">Carregando…</p></div></div>`.s
  const mudar = () => { parte.pagina = 0; parte.busca = $('buscaPessoas').value; parte.filtro = $('filtroPessoas').value; atualizarConvite() }
  $('buscaPessoas').oninput = atraso(mudar)
  $('filtroPessoas').onchange = mudar
}
const buscarPessoas = () => api('/api/follow?id=' + refConvite() + '&offset=' + parte.pagina * 100 + '&status=' + parte.filtro + '&q=' + encodeURIComponent(parte.busca))
function pintarPessoas(d) {
  const paginas = Math.max(1, Math.ceil(d.matched / 100))
  if (parte.pagina >= paginas) { parte.pagina = 0; return atualizarConvite() }
  pintar($('listaPessoas'), html`<p class="apoio pequeno">${plural(d.matched, 'inscrição', 'inscrições')}${paginas > 1 && ', página ' + (parte.pagina + 1) + ' de ' + paginas}</p>
  ${d.people.length ? html`<ul class="linhas l-pessoas">${d.people.map(linhaPessoa)}</ul>` : html`<p class="vazio">${d.total ? 'Nenhuma inscrição com esse filtro.' : 'Ninguém se inscreveu ainda.'}</p>`}
  ${paginas > 1 && html`<div class="acoes"><button class="botao" data-acao="pagina" data-id="-1" ${parte.pagina === 0 && 'disabled'}>Anterior</button><button class="botao" data-acao="pagina" data-id="1" ${parte.pagina + 1 >= paginas && 'disabled'}>Próxima</button></div>`}`)
}
acoes.pagina = async (d) => { parte.pagina += Number(d); await atualizarConvite(); $('listaPessoas').scrollIntoView({ block: 'start' }) }

// ---- Rateio
function montarRateio() {
  parte.simulado = false
  $('v-split').innerHTML = html`<div class="cabeca"><div id="rateioTitulo"></div></div><div class="folha">${campo('Prêmio (R$)', 'premio', { extra: 'inputmode="decimal" autocomplete="off" placeholder="Ex.: 1.000.000,00"' })}<div id="rateioOrigem"></div><div id="rateio"><p class="vazio">Carregando…</p></div></div>`.s
  $('c-premio').oninput = () => { parte.simulado = true; pintarRateio() }
}
acoes.premioCadastrado = () => { parte.simulado = false; pintarRateio(); $('c-premio').focus() }
function pintarRateio() {
  const d = parte.base
  if (!d || !$('rateio')) return
  const g = parte.grupo
  const ganhou = g.prize_won > 0
  const cadastrado = ganhou ? g.prize_won : g.prize_estimate || 0
  // O valor do organizador fica preenchido até a pessoa testar outro.
  if (!parte.simulado) $('c-premio').value = cadastrado ? paraCampo(cadastrado) : ''
  const oficial = ganhou && !parte.simulado
  pintar($('rateioTitulo'), oficial
    ? html`<h1>Divisão do prêmio</h1><p class="apoio">O organizador informou em ${quando(g.prize_won_at)} que o bolão ganhou ${reais(g.prize_won)}.</p>`
    : html`<h1>Simular rateio</h1><p class="apoio">Veja quanto caberia a cada pessoa. É uma simulação, não um pagamento.</p>`)
  pintar($('rateioOrigem'), !cadastrado ? html`` : parte.simulado
    ? html`<button type="button" class="botao leve" style="margin-top:10px" data-acao="premioCadastrado">Voltar ao prêmio ${ganhou ? 'ganho' : 'anunciado'} (${reais(cadastrado)})</button>`
    : html`<p class="apoio pequeno" style="margin-top:5px">${ganhou ? 'Prêmio ganho pelo bolão.' : 'Prêmio anunciado, cadastrado pelo organizador.'} Você pode testar outro valor.</p>`)
  const texto = $('c-premio').value.trim()
  const premio = texto ? lerReais(texto) : 0
  if (premio === null || premio > 1e13) return pintar($('rateio'), html`<p class="erro" role="alert">Digite um valor como 1.000.000,00.</p>`)
  if (!d.collected) return pintar($('rateio'), html`<p class="vazio">Ainda não há pagamentos confirmados. A divisão aparece após a primeira confirmação.</p>`)
  const linhas = d.people.map((p) => ({ nome: p.name || 'Nome privado', v: p.amount }))
  if (d.privateCount) linhas.push({ nome: plural(d.privateCount, 'participação antiga', 'participações antigas') + ' com dados privados', v: d.privateCollected })
  const partes = ratear(premio, linhas.map((x) => x.v))
  pintar($('rateio'), html`<p class="bloco">Base confirmada: <b>${reais(d.collected)}</b> em ${plural(d.confirmed, 'participação', 'participações')}</p>
  <ul class="linhas l-rateio bloco">${linhas.map((x, i) => html`<li><b>${x.nome}</b><span class="num">${porcento(x.v, d.collected)}</span><span class="num valor">${reais(partes[i])}</span></li>`)}</ul><p class="total num"><span>Total dividido</span><span>${reais(partes.reduce((a, x) => a + x, 0))}</span></p>`)
}

const escalaAvaliacao = [['😞','Péssima'],['🙁','Ruim'],['😐','Regular'],['🙂','Boa'],['😍','Excelente']]
function solicitarAvaliacao(m) {
  if (!m || $('pesquisa')) return
  const d = document.createElement('dialog')
  d.id = 'pesquisa'
  d.setAttribute('aria-labelledby','tituloPesquisa')
  d.innerHTML = html`<form>
    <p class="certo">Participação salva · Protocolo ${m.protocol}</p>
    <h2 id="tituloPesquisa" class="bloco">Como foi sua experiência?</h2>
    <p>Escolha uma opção para continuar.</p>
    <div class="escala" role="radiogroup" aria-labelledby="tituloPesquisa">
    ${escalaAvaliacao.map(([icone,nome],i)=>html`<label><input type="radio" name="nota" value="${i+1}" required><span><b aria-hidden="true">${icone}</b>${nome}</span></label>`)}
    </div>
    <label for="sugestao">O que podemos melhorar? (opcional)</label>
    <textarea id="sugestao" rows="3" maxlength="500" placeholder="Escreva sua sugestão sem incluir dados pessoais."></textarea>
    <small id="contador">0/500 caracteres</small>
    <p class="erro" role="alert"></p>
    <button class="botao forte" disabled type="submit">Enviar avaliação</button>
  </form>`.s
  document.body.append(d)
  const form = d.querySelector('form'), botao = d.querySelector('button'), texto = $('sugestao')
  d.oncancel = e => e.preventDefault()
  form.onchange = () => { if (!form.inert) botao.disabled = !form.elements.nota.value }
  texto.oninput = () => { $('contador').textContent = texto.value.length+'/500 caracteres' }
  form.onsubmit = async e => {
    e.preventDefault()
    if (botao.disabled || !form.elements.nota.value) return
    botao.disabled = true
    form.inert = true
    try {
      await enviar('/api/feedback',{group:estado.convite,submission:m.submission,score:Number(form.elements.nota.value),suggestion:texto.value})
      d.close()
      d.remove()
      avisar('💚 Obrigado pela sua avaliação!')
      atualizarConvite()
    } catch (erro) {
      form.inert = false
      botao.disabled = false
      form.querySelector('.erro').textContent = erro.message
    }
  }
  d.showModal()
}
