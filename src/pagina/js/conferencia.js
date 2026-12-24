// Participações: fila de conferência, confirmação com ID do Pix, reversão e exportação.
const conf = { filtro: 'all', busca: '', mostrar: 50 }
const simplificar = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const pendente = (p) => !p.paid && !p.rejected_at
const FILTROS = { all: () => true, pending: pendente, paid: (p) => p.paid, dup: (p) => p.duplicates > 0, rejected: (p) => p.rejected_at }
const filtrados = () =>
  doGrupo(adm.d.participants).filter((p) =>
    FILTROS[conf.filtro](p) && simplificar([p.name, p.branch, p.sector].join(' ')).includes(simplificar(conf.busca)))

telas.participants = {
  titulo: 'Participações',
  montar(el) {
    conf.mostrar = 50
    el.innerHTML = html`<div class="folha"><div class="barra"><input id="buscaConf" type="search" placeholder="Buscar por nome, filial ou setor" aria-label="Buscar por nome, filial ou setor" value="${conf.busca}"><select id="filtroConf" aria-label="Situação">${[['all', 'Todas'], ['pending', 'Pendentes'], ['paid', 'Confirmadas'], ['rejected', 'Recusadas'], ['dup', 'Comprovante repetido']].map(([k, v]) => html`<option value="${k}" ${k === conf.filtro && 'selected'}>${v}</option>`)}</select></div><div id="listaConf"></div></div>`.s
    $('buscaConf').oninput = (e) => { conf.busca = e.target.value; this.atualizar() }
    $('filtroConf').onchange = (e) => { conf.filtro = e.target.value; this.atualizar() }
    this.atualizar()
  },
  atualizar() {
    const lista = filtrados()
    const base = '/api/export?tz=' + new Date().getTimezoneOffset() + (adm.grupo === 'all' ? '' : '&group=' + encodeURIComponent(adm.grupo))
    pintar($('listaConf'), html`<p class="apoio pequeno">${plural(lista.length, 'participação', 'participações')}</p><ul class="linhas l-conferir">${lista.slice(0, conf.mostrar).map(linhaConferir)}</ul>${!lista.length && html`<p class="vazio">Nenhuma participação com esse filtro.</p>`}
    <div class="acoes">${lista.length > conf.mostrar && html`<button class="botao" data-acao="mostrarMais">Mostrar mais</button>`}${conf.filtro !== 'dup' && html`<a class="botao leve" download href="${base + '&status=' + conf.filtro + '&q=' + encodeURIComponent(conf.busca)}">Exportar filtradas (CSV)</a>`}<a class="botao leve" download href="${base}">Exportar todas (CSV)</a></div>`)
  },
}
acoes.mostrarMais = () => { conf.mostrar += 50; telas.participants.atualizar() }

function linhaConferir(p) {
  const grupo = adm.d.groups.find((g) => g.id === p.bolao_id)
  const fechado = grupo?.closed_at !== null
  const empresa = grupo?.company === 1
  return html`<li><div><b>${p.name}</b><br>${empresa && html`${local(p) || 'Filial e setor não informados'}<br>`}<span class="apoio pequeno">${nomeGrupo(p.bolao_id)}, ${quando(p.created)}<br>Protocolo ${p.id.slice(0, 8).toUpperCase()}</span></div>
  <div><b class="num">${reais(p.counted)}</b><br>${p.rejected_at ? html`<span class="selo ruim">Recusada</span>` : selo(p.paid)}${p.paid === 1 && p.counted !== p.amount && html`<br><span class="apoio pequeno">Informado: ${reais(p.amount)}</span>`}</div>
  ${bolinhas(JSON.parse(p.numbers))}
  ${p.duplicates > 0 && html`<p class="nota ruim" style="grid-column:1/-1">Este mesmo comprovante foi enviado em outra inscrição. Confira no extrato se há um crédito para cada uma.</p>`}
  ${p.rejected_at && html`<p class="apoio pequeno" style="grid-column:1/-1">Recusada por ${p.rejected_by} em ${quando(p.rejected_at)}. Motivo: ${p.rejected_reason}</p>`}
  ${p.paid === 1 && html`<p class="apoio pequeno" style="grid-column:1/-1">${p.pix_txid ? 'Confirmado por ' + p.confirmed_by + ' em ' + quando(p.paid_at) + '. ID ' + p.pix_txid : 'Confirmado sem ID do Pix.' + (p.confirmed_by ? ' Por ' + p.confirmed_by + ' em ' + quando(p.paid_at) : '') + ''}</p>`}
  <div class="acoes">${p.paid ? html`<button class="botao leve" data-acao="reverter" data-id="${p.id}" ${fechado && 'disabled'}>Reverter</button>` : p.rejected_at ? html`<button class="botao leve" data-acao="desfazerRecusa" data-id="${p.id}" ${fechado && 'disabled'}>Desfazer recusa</button>` : html`<button class="botao forte leve" style="flex:0 1 auto" data-acao="confirmar" data-id="${p.id}" ${fechado && 'disabled'}>Conferir pagamento</button><button class="botao leve" data-acao="recusar" data-id="${p.id}" ${fechado && 'disabled'}>Recusar</button>`}
  ${p.has_attachment ? html`<a class="botao leve" target="_blank" rel="noopener" href="/api/attachment/${p.id}?ver=1">Abrir comprovante</a>` : html`<span class="selo neutro">Sem comprovante</span>`}<button class="botao leve" data-acao="revelar" data-id="${p.id}">Chave ${p.pix}</button>${empresa && html`<button class="botao leve" data-acao="lugar" data-id="${p.id}">Filial e setor</button>`}</div></li>`
}
acoes.lugar = async (id) => {
  const p = adm.d.participants.find((x) => x.id === id)
  const usados = (c) => [...new Set(adm.d.participants.filter((x) => x.bolao_id === p.bolao_id).map((x) => x[c]).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR')).map((x) => html`<option value="${x}"></option>`)
  const ok = await dialogo({
    titulo: 'Filial e setor de ' + p.name, botao: 'Salvar',
    corpo: html`${campo('Filial', 'branch', { valor: p.branch, extra: 'required maxlength="60" list="filiais" autocomplete="off"' })}${campo('Setor', 'sector', { valor: p.sector, extra: 'required maxlength="60" list="setores" autocomplete="off"' })}<datalist id="filiais">${usados('branch')}</datalist><datalist id="setores">${usados('sector')}</datalist>`,
    aoEnviar: (f) => enviar('/api/participant-place', { id, branch: f.get('branch'), sector: f.get('sector') }),
  })
  if (ok) { await carregarPainel(); telas.participants.atualizar(); avisar('Filial e setor salvos.') }
}
acoes.confirmar = async (id) => {
  const p = adm.d.participants.find((x) => x.id === id)
  const ok = await dialogo({
    titulo: 'Conferir pagamento de ' + p.name, botao: 'Confirmar pagamento',
    corpo: html`<p class="bloco">Valor informado: <b>${reais(p.amount)}</b></p>${p.duplicates > 0 && html`<p class="nota ruim bloco">Atenção: o mesmo comprovante aparece em outra inscrição.</p>`}
    ${p.has_attachment ? html`${String(p.attachment_type).startsWith('image/') && html`<button type="button" class="ver bloco" data-acao="ampliar" aria-label="Ampliar o comprovante"><img src="/api/attachment/${p.id}?ver=1" alt="Comprovante enviado por ${p.name}"></button>`}<p class="bloco"><a target="_blank" rel="noopener" href="/api/attachment/${p.id}?ver=1">Abrir comprovante em outra aba</a></p>` : html`<p class="nota alerta bloco">Esta inscrição não tem comprovante.</p>`}
    ${campo('ID da transação Pix (opcional)', 'txid', { extra: 'autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="64"', ajuda: 'Está no comprovante e no detalhe do extrato. São 32 caracteres e começa com E.' })}
    <label class="marcar"><input type="checkbox" name="checked" required>Conferi o crédito no valor informado no extrato da conta que recebe.</label><label class="marcar" id="outroCredito" hidden><input type="checkbox" name="distinct">São dois créditos diferentes no extrato, cada um com o próprio ID.</label>`,
    aoEnviar: (f) => {
      // Comprovante repetido ou ID quase igual a outro: o servidor pede uma segunda confirmação.
      return enviar('/api/paid', { id, paid: true, txid: f.get('txid'), checked: f.has('checked'), distinct: f.has('distinct') }).catch((e) => {
        if (e.dados?.distinct) $('outroCredito').hidden = false
        throw e
      })
    },
  })
  if (ok) { await carregarPainel(); telas.participants.atualizar(); avisar('Pagamento confirmado.') }
}
acoes.reverter = async (id) => {
  const p = adm.d.participants.find((x) => x.id === id)
  const ok = await pedirMotivo('Reverter a confirmação?', p.name + ' volta a ficar pendente e ' + reais(p.counted) + ' saem do total.', 'Reverter confirmação', (reason) => enviar('/api/paid', { id, paid: false, reason }))
  if (ok) { await carregarPainel(); telas.participants.atualizar(); avisar('Confirmação revertida.') }
}
acoes.recusar = async (id) => {
  const p = adm.d.participants.find((x) => x.id === id)
  const ok = await pedirMotivo('Recusar a inscrição de ' + p.name + '?', 'Ela some da lista que o grupo vê e não entra nas contas. O motivo aparece para quem se inscreveu. O sistema não devolve dinheiro: se o Pix entrou, a devolução é com você. Dá para desfazer.', 'Recusar inscrição', (reason) => enviar('/api/reject', { id, rejected: true, reason }))
  if (ok) { await carregarPainel(); telas.participants.atualizar(); avisar('Inscrição recusada.') }
}
acoes.desfazerRecusa = async (id) => {
  const p = adm.d.participants.find((x) => x.id === id)
  if (!(await perguntar('Desfazer a recusa?', p.name + ' volta a aparecer para o grupo como pendente.', 'Desfazer recusa', false))) return
  await enviar('/api/reject', { id, rejected: false })
  await carregarPainel()
  telas.participants.atualizar()
  avisar('Recusa desfeita.')
}
acoes.revelar = async (id) => {
  const { pix } = await enviar('/api/reveal-pix/' + id, {})
  await dialogo({ titulo: 'Chave Pix pessoal', botao: 'Copiar chave', corpo: html`<p class="bloco"><b>${adm.d.participants.find((x) => x.id === id).name}</b><br>${pix}</p><p class="apoio pequeno bloco">Esta consulta ficou registrada no histórico.</p>`, aoEnviar: async () => { setTimeout(() => copiar(pix, 'Chave copiada.')) } })
}
