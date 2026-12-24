// Administração: estrutura, visão geral, bolões e ajustes.
const TELAS = [['dashboard', 'Visão geral'], ['groups', 'Bolões'], ['participants', 'Participações'], ['calculator', 'Calculadora'], ['closing', 'Fechamento'], ['feedback','Avaliações'], ['team', 'Ajustes']]
const adm = { d: null, tela: 'dashboard', grupo: 'all', foco: null }
const telas = {} // cada tela: { titulo, montar(el), atualizar?() }
const dono = () => adm.d.me.role === 'owner'
const nomeGrupo = (id) => adm.d.groups.find((g) => g.id === id)?.name || ''
const precisaGrupo = () => ['calculator', 'closing'].includes(adm.tela)
// Calculadora e Fechamento usam um bolão por vez ("foco"), sem mudar o filtro da Visão geral e das Participações.
const grupoAtivo = () => adm.d.groups.find((g) => g.id === adm.foco) || adm.d.groups.find((g) => g.id === adm.grupo) || adm.d.groups[0]
const grupoNoFiltro = () => (precisaGrupo() ? grupoAtivo()?.id : adm.grupo)
const telaAtual = () => (adm.tela === 'team' && !dono() ? minhaConta : telas[adm.tela])
const doGrupo = (lista) => (adm.grupo === 'all' ? lista : lista.filter((x) => x.bolao_id === adm.grupo))
const soma = (l, f) => l.reduce((s, x) => s + f(x), 0)
const linkConvite = (g) => location.origin + '/?bolao=' + g.invite

async function carregarPainel() { adm.d = await api('/api/admin') }
async function recarregar() { await carregarPainel(); telaPainel() }

function telaPainel() {
  const d = adm.d
  intitular('Administração')
  if (adm.grupo !== 'all' && !d.groups.some((g) => g.id === adm.grupo)) adm.grupo = 'all'
  const comFiltro = !['groups', 'team'].includes(adm.tela) && d.groups.length > 0
  const noSeletor = document.activeElement?.id === 'grupoPainel' // refazer a tela não pode tirar o foco de quem usa o teclado
  $('app').innerHTML = html`<div class="quadro"><aside class="lado"><nav class="menu seis" aria-label="Administração">${TELAS.map(([k, v]) => html`<button data-acao="tela" data-id="${k}" ${k === adm.tela && new Marcacao('aria-current="page"')}>${k === 'team' && !dono() ? 'Minha conta' : v}</button>`)}</nav></aside>
  <main id="conteudo" tabindex="-1"><div class="cabeca"><h1>${telaAtual().titulo}</h1>${comFiltro && html`<select id="grupoPainel" aria-label="Bolão" style="width:auto">${!precisaGrupo() && html`<option value="all">Todos os bolões</option>`}${d.groups.map((g) => html`<option value="${g.id}" ${g.id === grupoNoFiltro() && 'selected'}>${g.name}</option>`)}</select>`}</div><div id="tela"></div></main></div>`.s
  if (comFiltro) $('grupoPainel').onchange = async (e) => {
    const novo = e.target.value
    if (!(await podeSair())) { e.target.value = grupoNoFiltro(); return }
    if (!precisaGrupo()) adm.grupo = novo
    adm.foco = novo === 'all' ? null : novo
    telaPainel()
  }
  if (comFiltro && noSeletor) $('grupoPainel').focus()
  if (!d.groups.length && adm.tela !== 'team' && adm.tela !== 'groups') { $('tela').innerHTML = html`<p class="vazio">Nenhum bolão disponível para você.</p>`.s; return }
  telaAtual().montar($('tela'))
}
async function podeSair() {
  if (!calc.sujo) return true
  const ok = await perguntar('Descartar a simulação?', 'As mudanças na calculadora ainda não foram salvas.', 'Descartar mudanças')
  if (ok) calc.sujo = false
  return ok
}
acoes.tela = async (id) => {
  if (!(await podeSair())) return
  adm.tela = id
  history.replaceState(null, '', '/#admin-' + id)
  window.scrollTo(0, 0)
  telaPainel()
  await carregarPainel()
  const digitando = document.activeElement?.matches('#tela input, #tela select, #tela textarea')
  if (adm.tela !== id || $('dialogo').open || calc.sujo || digitando || !adm.d.groups.length) return
  telaAtual().atualizar ? telaAtual().atualizar() : telaPainel()
}

telas.dashboard = {
  titulo: 'Visão geral',
  montar() { this.atualizar() },
  atualizar() {
    const ps = doGrupo(adm.d.participants).filter((p) => !p.rejected_at)
    const ok = ps.filter((p) => p.paid)
    const dias = new Map()
    for (const p of [...ok].sort((a, b) => (a.paid_at || a.created) - (b.paid_at || b.created))) {
      const k = new Date(p.paid_at || p.created).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
      dias.set(k, (dias.get(k) || 0) + p.counted)
    }
    let acumulado = 0
    const pontos = [...dias].map(([dia, v]) => ({ dia, v: (acumulado += v) })).slice(-14)
    const fila = ps.filter((p) => !p.paid)
    pintar($('tela'), html`<dl class="numeros"><div><dt>Arrecadado</dt><dd>${reais(acumulado)}</dd></div><div><dt>Inscrições</dt><dd>${ps.length}</dd></div><div><dt>Confirmadas</dt><dd>${ok.length}</dd></div><div><dt>Pendentes</dt><dd>${fila.length}</dd></div></dl>
    <section class="folha"><div class="cabeca"><h2>Aguardando conferência</h2>${fila.length > 0 && html`<button class="botao leve" data-acao="verFila">Conferir pagamentos</button>`}</div>${fila.length ? html`<ul class="linhas l-compras">${fila.slice(-6).reverse().map((p) => html`<li><div><b>${p.name}</b><br><span class="apoio pequeno">${nomeGrupo(p.bolao_id)}, ${quando(p.created)}</span></div><b class="num">${reais(p.amount)}</b></li>`)}</ul>` : html`<p class="vazio">Nenhum pagamento esperando conferência.</p>`}</section>
    <section class="folha"><h2>Arrecadação confirmada, acumulada por dia</h2>${pontos.length ? html`<ul class="dias bloco">${pontos.map((x) => html`<li><span class="num">${x.dia}</span><span class="trilho"><i style="width:${((100 * x.v) / acumulado).toFixed(1)}%"></i></span><b>${reais(x.v)}</b></li>`)}</ul>` : html`<p class="vazio">O gráfico aparece após a primeira confirmação.</p>`}</section>`)
  },
}
acoes.verFila = () => { conf.filtro = 'pending'; conf.busca = ''; return acoes.tela('participants') }

telas.groups = {
  titulo: 'Bolões',
  montar(el) {
    if (!dono() && !adm.d.groups.length) { el.innerHTML = html`<p class="vazio">Nenhum bolão liberado para você. Fale com um proprietário.</p>`.s; return }
    el.innerHTML = html`${dono() && html`<div class="acoes" style="margin:0 0 18px"><button class="botao forte" data-acao="novoGrupo">Criar bolão</button></div>`}<div class="grade">${adm.d.groups.map((g) => {
      const fim = g.closed_at !== null ? 'Fechado' : agora() >= g.deadline ? 'Encerrado' : 'Aberto'
      return html`<section class="folha"><div class="cabeca" style="margin:0"><h2>${g.name}</h2><span class="selo ${fim === 'Aberto' ? '' : fim === 'Fechado' ? 'neutro' : 'espera'}">${fim}</span></div>
      <dl class="dados"><dt>Local</dt><dd>${local(g) || 'Não informado'}</dd>${g.company === 1 && html`<dt>Empresa</dt><dd>Cada pessoa informa filial e setor</dd>`}<dt>Prazo</dt><dd>${quando(g.deadline)}${fim === 'Aberto' && html`<br><span class="num" data-prazo="${g.deadline}">${contagem(g.deadline)}</span>`}</dd><dt>Cota</dt><dd>${g.quota ? reais(g.quota) : 'Não informada'}</dd><dt>Prêmio</dt><dd>${textoPremio(g)}</dd><dt>Titular</dt><dd>${g.pix_holder || 'Não informado'}</dd><dt>Banco recebedor</dt><dd>${g.pix_bank || 'Não informado'}</dd><dt>Chave Pix</dt><dd>${g.pix_key || 'Não cadastrada'}</dd></dl>
      ${!g.pix_key && html`<p class="nota alerta bloco">Cadastre a chave Pix antes de enviar o link.</p>`}
      ${g.legacy_link === 1 && html`<p class="nota alerta bloco">O link antigo ainda funciona e é fácil de adivinhar. Envie o link abaixo ao grupo e depois troque o link para desativar o antigo.</p>`}
      <div class="campo"><label for="link-${g.id}">Link para compartilhar</label><input id="link-${g.id}" class="link" readonly value="${linkConvite(g)}"></div>
      <div class="acoes"><button class="botao forte" data-acao="copiarConvite" data-id="${g.id}">Copiar link</button><a class="botao" href="${whatsapp(g, linkConvite(g))}" target="_blank" rel="noopener">Enviar no WhatsApp</a></div>
      <div class="acoes fim"><a class="botao leve" href="/?bolao=${g.invite}" target="_blank" rel="noopener">Ver como participante</a>${dono() && html`<button class="botao leve" data-acao="editarGrupo" data-id="${g.id}" ${g.closed_at !== null && 'disabled'}>Editar</button><button class="botao leve" data-acao="premio" data-id="${g.id}">Prêmio</button><button class="botao leve" data-acao="renovar" data-id="${g.id}">Trocar link</button><button class="botao leve" data-acao="excluirGrupo" data-id="${g.id}" aria-label="Excluir bolão ${g.name}" title="Excluir bolão" style="color:#b42318;min-width:44px;min-height:44px"><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/></svg></button>`}</div></section>`
    })}</div>`.s
  },
}
document.addEventListener('focusin', (e) => { if (e.target.matches?.('input.link')) e.target.select() })
acoes.copiarConvite = (id) => copiar(linkConvite(adm.d.groups.find((g) => g.id === id)), 'Link copiado.')
acoes.excluirGrupo = async (id) => {
  const g = adm.d.groups.find(x => x.id === id)
  if (!g || !dono()) return
  const ok = await dialogo({
    titulo: 'Excluir bolão?', perigo: true, botao: 'Excluir definitivamente',
    corpo: html`<p class="bloco">Você vai excluir <b>${g.name}</b> e todas as inscrições, comprovantes, jogos, compras, fechamentos e histórico deste bolão. O link deixará de funcionar.</p><p class="nota ruim bloco">Não é possível desfazer. Backups anteriores podem conter esses dados.</p>${campo('Digite EXCLUIR para confirmar', 'confirm', { extra: 'required autocomplete="off" pattern="EXCLUIR"' })}`,
    aoEnviar: f => enviar('/api/delete-group', { id, name: g.name, revision: g.revision, confirm: f.get('confirm') }),
  })
  if (ok) {
    if (adm.foco === id) adm.foco = null
    await recarregar()
    avisar('Bolão excluído.')
  }
}
acoes.renovar = async (id) => {
  if (!(await perguntar('Trocar o link de ' + nomeGrupo(id) + '?', 'Todos os links já enviados param de funcionar agora. Você precisará mandar o novo link ao grupo.', 'Trocar link'))) return
  await enviar('/api/invite', { id })
  await recarregar()
  avisar('Link trocado. Copie e envie o novo ao grupo.')
}

const textoPremio = (g) => (g.prize_won > 0 ? 'Ganhou ' + reais(g.prize_won) : g.prize_won === 0 ? 'Não premiado' : g.prize_estimate ? reais(g.prize_estimate) + ' (anunciado)' : 'Não cadastrado')
// Campo opcional em reais: vazio vira null.
const lerPremioDigitado = (texto, nome, minimo) => {
  if (!String(texto).trim()) return null
  const v = lerReais(texto)
  if (v === null || v < minimo) throw new Error(nome + ': digite um valor como 1.000.000,00.')
  return v
}
acoes.premio = async (id) => {
  const g = adm.d.groups.find((x) => x.id === id) || grupoAtivo()
  const opcional = 'inputmode="decimal" autocomplete="off" placeholder="0,00"'
  const ok = await dialogo({
    titulo: 'Prêmio: ' + g.name, botao: 'Salvar prêmio',
    corpo: html`${campo('Prêmio anunciado (R$)', 'estimate', { valor: g.prize_estimate ? paraCampo(g.prize_estimate) : '', extra: opcional, ajuda: 'Estimativa do concurso. Aparece para o grupo e já preenche o rateio.' })}${campo('Prêmio que o bolão ganhou (R$)', 'won', { valor: g.prize_won === null ? '' : paraCampo(g.prize_won), extra: opcional, ajuda: 'Preencha depois do sorteio. Todos veem quanto cabe a cada um. Se não ganhou, digite 0.' })}
    ${g.closed_at === null && html`<p class="nota alerta bloco">O bolão ainda está aberto. Feche antes de informar o prêmio ganho, para as partes não mudarem.</p>`}`,
    aoEnviar: (f) => enviar('/api/prize', { group: g.id, estimate: lerPremioDigitado(f.get('estimate'), 'Prêmio anunciado', 1), won: lerPremioDigitado(f.get('won'), 'Prêmio ganho', 0) }),
  })
  if (ok) { await recarregar(); avisar('Prêmio salvo.') }
}
const paraDataLocal = (ms) => new Date(ms - new Date(ms).getTimezoneOffset() * 60000).toISOString().slice(0, 16)
async function formGrupo(g) {
  const novo = !g
  g = g || { name: '', branch: '', sector: '', pix_key: '', pix_holder: '', deadline: Date.now() + 7 * 86400000, prize_estimate: null, company: 0, quota: null }
  const inscritos = novo ? 0 : adm.d.participants.filter((p) => p.bolao_id === g.id).length
  const ok = await dialogo({
    titulo: novo ? 'Criar bolão' : 'Editar bolão', botao: novo ? 'Criar bolão' : 'Salvar bolão',
    corpo: html`${campo('Nome do bolão', 'name', { valor: g.name, extra: 'required maxlength="120"' })}<label class="marcar"><input type="checkbox" name="company" ${g.company === 1 && 'checked'}><span><b>Bolão de empresa</b><br>Cada pessoa informa a própria filial e o setor ao se inscrever.</span></label><div class="dupla">${campo('Filial do bolão (opcional)', 'branch', { valor: g.branch, extra: 'maxlength="120"' })}${campo('Setor do bolão (opcional)', 'sector', { valor: g.sector, extra: 'maxlength="120"' })}</div><div class="campo"><label for="tipoPix">Tipo da chave que recebe</label><select id="tipoPix" name="pixType"><option value="">Sem chave Pix</option><option value="tel">Celular</option><option value="email">E-mail</option><option value="cpf">CPF</option><option value="cnpj">CNPJ</option><option value="evp">Chave aleatória</option></select></div><div id="areaDDI" hidden><div class="campo"><label for="paisPix">País do celular</label><select id="paisPix"></select><small id="previaPix" aria-live="polite"></small></div></div>${campo('Chave Pix que recebe', 'pix', { valor: g.pix_key, extra: 'maxlength="254" autocomplete="off"', ajuda: inscritos ? 'Já há inscrições. Se mudar a chave, quem está com o link aberto recebe um alerta.' : 'O sistema não verifica a chave no banco. Confira antes de salvar.' })}${campo('Nome completo do titular', 'pixHolder', { valor: g.pix_holder, extra: 'maxlength="120" autocomplete="off"' })}${campo('Banco recebedor', 'pixBank', { valor: g.pix_bank || '', extra: 'maxlength="100" autocomplete="off" placeholder="Nome do banco ou instituição"', ajuda: 'Informe a instituição vinculada à chave Pix. Os participantes verão este nome para conferir o destino.' })}<p class="apoio bloco">Para ativar o QR Code e o Pix Copia e Cola, selecione o estado e a cidade de quem recebe. A cidade identifica o município do titular no código Pix. Para celular brasileiro, informe o DDD e o número.</p><div class="dupla"><div class="campo"><label for="pixUF">Estado do titular</label><select id="pixUF"><option value="">Selecione a UF</option>${Object.keys(municipiosPix).map(uf => html`<option value="${uf}">${uf}</option>`)}</select></div><div class="campo"><label for="pixCidade">Cidade do titular</label><select id="pixCidade" name="pixCity"></select></div></div>${campo('Encerramento das inscrições', 'deadline', { tipo: 'datetime-local', valor: paraDataLocal(g.deadline), extra: 'required', ajuda: 'Horário deste aparelho: ' + Intl.DateTimeFormat().resolvedOptions().timeZone + ' (' + fuso(g.deadline) + ').' })}${campo('Cota mínima (R$, opcional)', 'quota', { valor: g.quota ? paraCampo(g.quota) : '', extra: 'inputmode="decimal" autocomplete="off" placeholder="0,00"', ajuda: 'Valor mínimo por inscrição. Deixe em branco se não houver mínimo.' })}${campo('Prêmio anunciado (R$, opcional)', 'prizeEstimate', { valor: g.prize_estimate ? paraCampo(g.prize_estimate) : '', extra: 'inputmode="decimal" autocomplete="off" placeholder="0,00"', ajuda: 'Aparece para o grupo e já preenche o rateio.' })}`,
    aoAbrir: () => {
      configurarCelularPix()
      const uf = $('pixUF'), cidade = $('pixCidade')
      uf.value = g.pix_city?.split('/')[1] || ''
      uf.onchange = () => {
        cidade.disabled = !uf.value
        cidade.replaceChildren(new Option(uf.value ? 'Selecione a cidade' : 'Escolha a UF primeiro',''))
        for (const nome of municipiosPix[uf.value] || []) cidade.add(new Option(nome,nome+'/'+uf.value))
      }
      uf.onchange()
      if (g.pix_city) cidade.value = g.pix_city
    },
    aoEnviar: async (f) => {
      const b = Object.fromEntries(f)
      if (b.pixType || b.pix.trim()) {
        const v = b.pixType === 'tel' ? telefonePix(b.pix,$('paisPix').value) : b.pix
        b.pix = validarChavePix(b.pixType,v)
        if (!b.pix) throw new Error(({tel:'Confira o país e o celular com DDD.',cpf:'Confira os 11 dígitos do CPF.',cnpj:'Confira os 14 caracteres e os dígitos verificadores do CNPJ.',email:'Use o e-mail cadastrado no Pix, com até 77 caracteres.',evp:'Cole a chave aleatória de 36 caracteres gerada pelo banco, com os hífens.'})[b.pixType] || 'Selecione o tipo da chave.')
      }
      if ($('pixUF').value && !b.pixCity) throw new Error('Selecione a cidade do titular.')
      b.pixCity = b.pixCity || ''
      b.deadline = new Date(b.deadline).getTime()
      b.company = f.has('company')
      b.prizeEstimate = lerPremioDigitado(b.prizeEstimate, 'Prêmio anunciado', 1)
      b.quota = lerPremioDigitado(b.quota, 'Valor da cota', 1)
      if (!novo) {
        b.id = g.id
        // Dados de quando a janela abriu: o servidor recusa se alguém mudou o bolão nesse meio-tempo.
        b.seen = Object.fromEntries(['name', 'branch', 'sector', 'pix_key', 'pix_holder', 'pix_city', 'pix_bank', 'deadline', 'prize_estimate', 'company', 'quota'].map((c) => [c, g[c]]))
      }
      await enviar('/api/groups', b)
    },
  })
  if (ok) { await recarregar(); avisar('Bolão salvo.') }
}
acoes.novoGrupo = () => formGrupo()
acoes.editarGrupo = (id) => formGrupo(adm.d.groups.find((g) => g.id === id))

// O histórico guarda datas em UTC. Aqui elas aparecem no horário de quem lê.
const comDataLocal = (t) => t.replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, (x) => quando(Date.parse(x)))
const blocoSenha = () => html`<section class="folha"><h2>Minha conta</h2><p class="bloco">${adm.d.me.name}<br><span class="apoio">${adm.d.me.email}</span></p><div class="acoes"><button class="botao" data-acao="senha">Trocar minha senha</button></div></section>`
const minhaConta = { titulo: 'Minha conta', montar(el) { el.innerHTML = blocoSenha().s } }
telas.team = {
  titulo: 'Ajustes',
  montar(el) {
    const d = adm.d
    el.innerHTML = html`<section class="folha"><div class="cabeca"><div><h2>Nome do sistema</h2><p>${d.brand}</p></div><button class="botao" data-acao="trocarNome">Trocar nome</button></div><p class="apoio pequeno">Aparece no topo, na aba do navegador e na prévia do link enviado ao grupo.</p></section>
    <section class="folha"><div class="cabeca"><h2>Quem tem acesso</h2><button class="botao forte" data-acao="novoAdmin">Adicionar pessoa</button></div><ul class="linhas l-compras">${d.admins.map((a) => html`<li><div><b>${a.name}</b> ${!a.active && html`<span class="selo ruim">Desativado</span>`}<br><span class="apoio pequeno">${a.email}</span><br><span class="pequeno">${a.role === 'owner' ? 'Proprietário, acessa tudo' : 'Colaborador: ' + (a.groups.map(nomeGrupo).join(', ') || 'nenhum bolão')}</span></div><button class="botao leve" data-acao="editarAdmin" data-id="${a.id}">Editar</button></li>`)}</ul></section>${blocoSenha()}
    <section class="folha"><div class="cabeca"><h2>Logs técnicos</h2><button class="botao" data-acao="logsTecnicos">Consultar logs</button></div><p class="apoio">Últimos 30 dias, até 400 mil registros.</p></section>
    <section class="folha"><h2>Histórico</h2><p class="apoio pequeno">As 200 ações mais recentes.</p><ul class="historico bloco">${d.audit.map((x) => html`<li><b>${x.action}</b>${x.bolao_id && ' em ' + nomeGrupo(x.bolao_id)}<br>${x.detail && html`${comDataLocal(x.detail)}<br>`}<span class="apoio pequeno">${x.admin_name}, ${quando(x.at)}</span></li>`)}</ul></section>`.s
  },
}
acoes.trocarNome = async () => {
  const ok = await dialogo({
    titulo: 'Trocar o nome do sistema', botao: 'Salvar nome',
    corpo: campo('Nome', 'name', { valor: adm.d.brand, extra: 'required minlength="2" maxlength="40" autocomplete="off"', ajuda: 'Até 40 letras. Quem já está com a página aberta vê o nome novo em instantes.' }),
    aoEnviar: (f) => enviar('/api/settings', { name: f.get('name') }),
  })
  if (ok) { await recarregar(); avisar('Nome salvo.') }
}
async function formAdmin(a) {
  const novo = !a
  a = a || { name: '', role: 'collaborator', active: 1, groups: [] }
  const eu = a.id === adm.d.me.id
  const ok = await dialogo({
    titulo: novo ? 'Adicionar pessoa' : 'Editar acesso', botao: novo ? 'Adicionar' : 'Salvar acesso',
    corpo: html`${campo('Nome completo', 'name', { valor: a.name, extra: 'required minlength="2" maxlength="120"' })}${novo && campo('E-mail', 'email', { tipo: 'email', extra: 'required autocomplete="off"' })}${!eu && html`<div class="campo"><label for="c-role">Tipo de acesso</label><select id="c-role" name="role"><option value="collaborator">Colaborador: confere pagamentos e registra compras</option><option value="owner" ${a.role === 'owner' && 'selected'}>Proprietário: acessa e altera tudo</option></select></div><fieldset id="gruposAdmin" class="campo"><legend class="rotulo">Bolões permitidos</legend>${adm.d.groups.map((g) => html`<label class="marcar" style="margin:0"><input type="checkbox" name="groups" value="${g.id}" ${a.groups.includes(g.id) && 'checked'}>${g.name}</label>`)}</fieldset>`}
    ${!eu && campo(novo ? 'Senha inicial' : 'Nova senha (opcional)', 'password', { tipo: 'password', extra: (novo ? 'required ' : '') + 'minlength="12" maxlength="256" autocomplete="new-password"', ajuda: 'Mínimo de 12 caracteres.' + (novo ? ' A pessoa pode trocar depois.' : '') })}
    ${eu && html`<p class="apoio pequeno bloco">Para mudar a sua senha, use Trocar minha senha.</p>`}${!novo && !eu && html`<label class="marcar"><input type="checkbox" name="active" ${a.active === 1 && 'checked'}>Acesso ativo. Ao desmarcar, a pessoa sai na hora.</label>`}`,
    aoAbrir: (f) => {
      const s = f.elements.role
      const v = () => { if (s) f.querySelector('#gruposAdmin').hidden = s.value === 'owner' }
      v()
      if (s) s.onchange = v
    },
    aoEnviar: (f) => enviar('/api/admins', { id: a.id, name: f.get('name'), email: f.get('email'), role: eu ? 'owner' : f.get('role'), groups: f.getAll('groups'), password: f.get('password') || undefined, active: novo || eu ? true : f.has('active') }),
  })
  if (ok) { await recarregar(); avisar('Acesso salvo.') }
}
acoes.novoAdmin = () => formAdmin()
acoes.editarAdmin = (id) => formAdmin(adm.d.admins.find((a) => a.id === id))
acoes.senha = async () => {
  const ok = await dialogo({
    titulo: 'Trocar minha senha', botao: 'Trocar senha',
    corpo: html`${campo('Senha atual', 'current', { tipo: 'password', extra: 'required autocomplete="current-password"' })}${campo('Nova senha', 'password', { tipo: 'password', extra: 'required minlength="12" maxlength="256" autocomplete="new-password"', ajuda: 'Mínimo de 12 caracteres. Seus outros aparelhos serão desconectados.' })}`,
    aoEnviar: (f) => enviar('/api/password', Object.fromEntries(f)),
  })
  if (ok) avisar('Senha trocada.')
}

telas.feedback = {
  titulo: 'Avaliações',
  montar(el) {
    const respostas = doGrupo(adm.d.feedback || [])
    const n = respostas.length
    if (!n) { el.innerHTML = '<p class="vazio">Ainda não há avaliações para este filtro.</p>'; return }
    const contagem = escalaAvaliacao.map((_,i)=>respostas.filter(x=>x.score===i+1).length)
    const sugestoes = respostas.filter(x=>x.suggestion)
    el.innerHTML = html`<section class="folha">
      <h2>${plural(n,'avaliação','avaliações')}</h2>
      <p class="bloco">Média de <b>${(soma(respostas,x=>x.score)/n).toFixed(1).replace('.',',')} de 5</b> · <b>${Math.round(100*(contagem[3]+contagem[4])/n)}%</b> de respostas boas ou excelentes</p>
      ${escalaAvaliacao.map(([icone,nome],i)=>html`<div class="faixa-nota"><span>${icone} ${nome}</span><progress aria-label="${nome}" value="${contagem[i]}" max="${n}"></progress><b>${contagem[i]}</b></div>`)}
      </section><section class="folha"><h2>Sugestões (${sugestoes.length})</h2>
      ${sugestoes.length ? sugestoes.map(x=>html`<div class="bloco"><b>${nomeGrupo(x.bolao_id)}</b><p style="white-space:pre-wrap;overflow-wrap:anywhere">${x.suggestion}</p></div>`) : 'Nenhuma sugestão recebida.'}</section>`.s
  },
  atualizar() { this.montar($('tela')) }
}

acoes.logsTecnicos = () => dialogo({
  titulo:'Logs técnicos',
  corpo:html`${campo('Nome, empresa, bolão, filial ou setor','busca',{extra:'maxlength="120" autocomplete="off"'})}
    <label class="marcar"><input type="checkbox" name="somente" value="1">Uma linha por tentativa identificada</label>
    <div class="dupla">${campo('Código de suporte','codigo',{extra:'maxlength="16" autocomplete="off"'})}
    <label>Nível<select name="nivel"><option value="">Todos</option>${['DEBUG','INFO','WARN','ERROR'].map(n=>html`<option>${n}</option>`)}</select></label></div>
    <label>Operação<select name="rota"><option value="">Todas</option><option value="join">Inscrições</option><option value="evento">Navegador</option><option value="mine">Consulta de inscrição</option><option value="login">Login</option></select></label>
    <div class="acoes"><button type="submit" class="botao forte">Buscar</button><button type="button" class="botao" id="maisLogs" disabled>Mais antigos</button></div>
    <div id="listaLogs" aria-live="polite"></div>`,
  aoAbrir(f){
    const lista=$('listaLogs'), mais=$('maisLogs')
    let antes=0,seq=0
    async function buscar(pagina){
      const n=++seq
      mais.disabled=true
      const p=new URLSearchParams(new FormData(f))
      p.set('codigo',p.get('codigo').trim().toUpperCase())
      if (pagina) p.set('antes',antes)
      lista.textContent='Consultando…'
      try{
        const {itens}=await enviar('/api/logs',Object.fromEntries(p))
        if(n!==seq)return
        lista.innerHTML=html`${itens.length ? itens.map(x=>html`<div class="bloco pequeno"><b>${x.nivel} · ${new Date(x.at).toLocaleString('pt-BR')}</b><br>${x.metodo} ${x.rota} · ${x.etapa} ${x.status ? ' · HTTP '+x.status : ''} · ${x.ms} ms<br>${x.navegador} · ${x.sistema}<br><code>${x.codigo}</code>
          ${x.pessoa && html`<div style="overflow-wrap:anywhere"><strong>${x.pessoa.nome || 'Nome não informado'} · ${x.resultado}</strong><br>Bolão ${x.pessoa.bolao}
          ${x.pessoa.empresa && html`<br>Empresa ${x.pessoa.empresa}`}${x.pessoa.filial && html`<br>Filial ${x.pessoa.filial}`}${x.pessoa.setor && html` · Setor ${x.pessoa.setor}`}
          <br>Valor ${x.pessoa.valor ? reais(x.pessoa.valor) : 'não informado'} · Pix ${x.pessoa.pix || 'oculto'}
          <br>Dezenas ${x.pessoa.dezenas.map(dois).join(' · ') || 'não informadas'}<br>Comprovante ${x.pessoa.anexo}</div>`}</div>`) : 'Nenhum registro encontrado.'}`.s
        antes=itens.at(-1)?.id
        mais.disabled=itens.length<100
      }catch(e){lista.textContent=e.message}
    }
    f.onsubmit=e=>{e.preventDefault();buscar(false)}
    mais.onclick=()=>buscar(true)
    buscar(false)
  }
})
