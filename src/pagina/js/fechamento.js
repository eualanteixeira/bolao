// Compras efetivas, fechamento versionado e prestação de contas.
telas.closing = {
  titulo: 'Fechamento',
  montar(el) {
    const g = grupoAtivo()
    const ps = adm.d.participants.filter((p) => p.bolao_id === g.id)
    const compras = adm.d.purchases.filter((c) => c.bolao_id === g.id)
    const versoes = adm.d.closings.filter((c) => c.bolao_id === g.id)
    const confirmado = confirmadoDe(g.id)
    const gasto = soma(compras, (c) => c.amount)
    const sobra = confirmado - gasto
    const pendentes = ps.filter(pendente).length
    const semId = ps.filter((p) => p.paid && !p.pix_txid).length
    const fechado = g.closed_at !== null
    const falta = !confirmado ? 'Confirme ao menos um pagamento.' : !compras.length ? 'Registre a compra dos jogos.' : sobra < 0 ? 'As compras passam do valor confirmado em ' + reais(-sobra) + '.' : ''
    el.innerHTML = html`${fechado && html`<p class="nota">Fechado em ${quando(g.closed_at)}. O grupo já vê a prestação de contas no link do bolão.</p>`}
    <dl class="numeros tres"><div><dt>Confirmado</dt><dd>${reais(confirmado)}</dd></div><div><dt>Gasto</dt><dd>${reais(gasto)}</dd></div><div><dt>${sobra < 0 ? 'Acima do confirmado' : 'Sobra'}</dt><dd class="${sobra < 0 && 'ruim'}">${reais(Math.abs(sobra))}</dd></div></dl>
    <section class="folha"><div class="cabeca"><div><h2>Compra das apostas</h2><p class="apoio pequeno">Todos que têm o link do bolão veem o valor, os jogos e os comprovantes.</p></div>${!fechado && html`<button class="botao forte" data-acao="compra">Registrar compra</button>`}</div>${compras.length ? html`<ul class="linhas apostas">${compras.map((c) => linhaCompra(c, fechado))}</ul>` : html`<p class="vazio">Depois de apostar na lotérica ou no site da CAIXA, registre aqui o valor pago e anexe o comprovante.</p>`}</section>
    <section class="folha"><h2>${fechado ? 'Bolão fechado' : 'Fechar e publicar as contas'}</h2>
    ${fechado ? html`<p class="bloco">Pagamentos e compras estão travados.${dono() ? ' Para corrigir algo, reabra: a próxima versão substitui a atual para o grupo.' : ''}</p><div class="acoes"><button class="botao forte" data-acao="copiarContas">Copiar resumo para o grupo</button>${dono() && html`<button class="botao" data-acao="reabrir">Reabrir bolão</button><button class="botao" data-acao="apagarComprovantes">Apagar comprovantes Pix</button>`}</div>`
      : html`<p class="bloco">O fechamento congela confirmados, compras e sobra, encerra as inscrições e mostra o resumo ao grupo.</p>${falta && html`<p class="nota alerta bloco">${falta}</p>`}${pendentes > 0 && html`<p class="nota alerta bloco">${plural(pendentes, 'participação pendente ficará', 'participações pendentes ficarão')} de fora.</p>`}${semId > 0 && html`<p class="nota alerta bloco">${plural(semId, 'confirmação não tem', 'confirmações não têm')} ID do Pix. Confira no extrato antes de fechar.</p>`}${dono() ? html`<div class="acoes"><button class="botao forte" data-acao="fecharBolao" ${falta && 'disabled'}>Fechar bolão</button></div>` : html`<p class="apoio bloco">Só um proprietário pode fechar.</p>`}`}</section>
    ${secaoPremio(g, ps)}
    ${versoes.length > 0 && html`<section class="folha"><h2>Versões</h2><ul class="linhas l-compras">${versoes.map((v) => html`<li><div><b>Versão ${v.version}</b><br><span class="apoio pequeno">${v.created_by}, ${quando(v.created)}</span></div><div class="num pequeno">Confirmado ${reais(v.collected)}<br>Gasto ${reais(v.spent)}<br>Sobra ${reais(v.leftover)}</div></li>`)}</ul></section>`}`.s
  },
}
// Depois do sorteio, mostra ao organizador quanto pagar a cada pessoa.
function secaoPremio(g, ps) {
  const pagos = ps.filter((p) => p.paid).sort((a, b) => a.created - b.created || (a.id < b.id ? -1 : 1))
  const base = soma(pagos, (p) => p.counted)
  const partes = g.prize_won > 0 ? ratear(g.prize_won, pagos.map((p) => p.counted)) : []
  return html`<section class="folha"><div class="cabeca"><div><h2>Prêmio</h2><p>${textoPremio(g)}</p></div>${dono() && html`<button class="botao" data-acao="premio" data-id="${g.id}">${g.prize_estimate || g.prize_won !== null ? 'Alterar prêmio' : 'Cadastrar prêmio'}</button>`}</div>
  ${partes.length > 0 && html`<ul class="linhas l-rateio">${pagos.map((p, i) => html`<li><div><b>${p.name}</b>${g.company === 1 && local(p) && html`<br><span class="apoio pequeno">${local(p)}</span>`}<br><button class="botao leve" data-acao="revelar" data-id="${p.id}">Chave ${p.pix}</button></div><span class="num">${porcento(p.counted, base)}</span><span class="num valor">${reais(partes[i])}</span></li>`)}</ul><p class="total num"><span>Total a pagar</span><span>${reais(soma(partes, (x) => x))}</span></p><p class="apoio pequeno bloco">O sistema só calcula. Os pagamentos são feitos por você, no seu banco.</p>`}</section>`
}
const linhaCompra = (c, fechado) => html`<li><div class="cabeca"><div><b>${nomeCompra(c)}</b><br><span class="apoio pequeno">${c.created_by}, ${quando(c.created)}</span></div><b class="num">${reais(c.amount)}</b></div>
  ${c.files.length ? galeria(c.files, '', (a) => html`${!a.shared && html`<span class="selo espera">Só a administração vê</span>`}<button type="button" class="botao leve" data-acao="tirarRecibo" data-id="${a.id}">Remover</button>`) : html`<p class="nota alerta">Falta o comprovante. Anexe para o grupo ver a prova da compra.</p>`}
  ${c.games.length > 0 && html`<div class="jogos">${c.games.map(bolinhas)}</div>`}
  <div class="acoes"><button class="botao ${c.files.length ? 'leve' : 'forte'}" data-acao="anexarRecibo" data-id="${c.id}">${c.files.length ? 'Anexar outro comprovante' : 'Anexar comprovante'}</button>${!fechado && html`<button class="botao leve" data-acao="tirarCompra" data-id="${c.id}">Remover compra</button>`}</div></li>`
// Fotos de bilhete costumam ser grandes: são reduzidas para abrir rápido no celular do grupo.
const anexoAposta = (obrigatorio) => campoAnexo('Comprovante da compra', 'receipt', { obrigatorio, reduzir: 1.5 * 1024 * 1024, ajuda: 'Todos do bolão vão ver. Antes de anexar, cubra CPF, código de barras e QR Code.' })

acoes.compra = async () => {
  const g = grupoAtivo()
  const preco = adm.d.settings.find((x) => x.bolao_id === g.id)?.price ?? 600
  const ok = await dialogo({
    titulo: 'Registrar compra: ' + g.name, botao: 'Registrar compra',
    corpo: html`${campo('Valor pago (R$)', 'amount', { extra: DINHEIRO })}${anexoAposta(false)}<div class="campo"><label for="c-games">Jogos comprados (opcional)</label><textarea id="c-games" name="games" placeholder="03 12 24 35 42 58"></textarea><small id="dicaCompra" role="status">Um jogo por linha, de 6 a 20 dezenas.</small></div>${campo('Descrição (opcional)', 'description', { extra: 'maxlength="200" placeholder="Ex.: Lotérica do centro, concurso 0000"' })}`,
    aoAbrir: (f) => {
      f.elements.games.oninput = () => {
        const { jogos, erro } = lerJogos(f.elements.games.value)
        $('dicaCompra').textContent = erro || (jogos.length ? plural(jogos.length, 'jogo', 'jogos') + '. Com a aposta simples a ' + reais(preco) + ', o total seria ' + reais(soma(jogos, (j) => combinacoes(j.length) * preco)) + '.' : 'Um jogo por linha, de 6 a 20 dezenas.')
      }
    },
    aoEnviar: (f) => {
      const v = lerReais(f.get('amount'))
      if (!v) throw new Error('Informe o valor pago, por exemplo 42,00.')
      f.set('amount', String(v))
      f.set('group', g.id)
      return api('/api/purchases', { method: 'POST', body: f })
    },
  })
  if (ok) { await recarregar(); avisar('Compra registrada. O grupo já pode ver.') }
}
acoes.anexarRecibo = async (id) => {
  const ok = await dialogo({
    titulo: 'Anexar comprovante', botao: 'Anexar e mostrar ao grupo', corpo: anexoAposta(true),
    aoEnviar: (f) => { f.set('purchase', id); return api('/api/purchases/file', { method: 'POST', body: f }) },
  })
  if (ok) { await recarregar(); avisar('Comprovante anexado. O grupo já pode ver.') }
}
acoes.tirarRecibo = async (id) => {
  if (!(await perguntar('Remover este comprovante?', 'O grupo deixa de ver a imagem. A compra e o valor continuam registrados.', 'Remover comprovante'))) return
  await enviar('/api/purchases/file/remove', { id })
  await recarregar()
  avisar('Comprovante removido.')
}
acoes.tirarCompra = async (id) => {
  if (await pedirMotivo('Remover esta compra?', 'O valor sai do total gasto. A remoção fica no histórico.', 'Remover compra', (reason) => enviar('/api/purchases/remove', { id, reason }))) { await recarregar(); avisar('Compra removida.') }
}
acoes.fecharBolao = async () => {
  const g = grupoAtivo()
  const pendentes = adm.d.participants.filter((p) => p.bolao_id === g.id && pendente(p)).length
  const aberto = agora() < g.deadline
  const ok = await dialogo({
    titulo: 'Fechar ' + g.name + '?', botao: 'Fechar bolão',
    corpo: html`<p class="bloco">O grupo verá o total confirmado, o gasto e a sobra.${aberto && ' As inscrições ainda estão abertas e serão encerradas agora.'}</p>${pendentes > 0 && html`<label class="marcar"><input type="checkbox" name="acceptPending" required>Entendo que ${plural(pendentes, 'participação pendente fica', 'participações pendentes ficam')} de fora.</label>`}`,
    aoEnviar: (f) => enviar('/api/close', { group: g.id, acceptPending: f.has('acceptPending') }),
  })
  if (ok) { await recarregar(); avisar('Bolão fechado e contas publicadas.') }
}
acoes.reabrir = async () => {
  const g = grupoAtivo()
  if (await pedirMotivo('Reabrir ' + g.name + '?', 'O grupo continua vendo a versão atual, com aviso de correção. ' + (g.prize_won !== null ? 'As inscrições continuam encerradas, porque o resultado já foi registrado.' : 'Se o prazo ainda não passou, as inscrições voltam a abrir.'), 'Reabrir bolão', (reason) => enviar('/api/reopen', { group: g.id, reason }))) { await recarregar(); avisar('Bolão reaberto.') }
}
acoes.copiarContas = () => {
  const g = grupoAtivo()
  const v = adm.d.closings.find((c) => c.bolao_id === g.id)
  const jogos = adm.d.purchases.filter((c) => c.bolao_id === g.id).flatMap((c) => c.games)
  return copiar(['Prestação de contas: ' + g.name, 'Confirmado: ' + reais(v.collected) + ' (' + plural(v.confirmed, 'participação', 'participações') + ')', 'Gasto: ' + reais(v.spent), 'Sobra: ' + reais(v.leftover), ...(g.prize_won > 0 ? ['Prêmio ganho: ' + reais(g.prize_won)] : []), ...(jogos.length ? ['', 'Jogos:', ...jogos.map((j) => j.map(dois).join(' '))] : []), '', 'Detalhes: ' + linkConvite(g)].join('\n'), 'Resumo copiado.')
}
acoes.apagarComprovantes = async () => {
  const g = grupoAtivo()
  const ok = await dialogo({
    titulo: 'Apagar comprovantes Pix?', botao: 'Apagar definitivamente', perigo: true,
    corpo: html`<p class="bloco">Apaga as imagens e PDFs enviados pelos participantes de ${g.name}. Valores, status e ID do Pix continuam. Não há como desfazer.</p>${campo('Digite APAGAR para confirmar', 'confirm', { extra: 'required autocomplete="off"' })}`,
    aoEnviar: (f) => enviar('/api/purge-receipts', { group: g.id, confirm: f.get('confirm') }),
  })
  if (ok) { await recarregar(); avisar('Comprovantes apagados.') }
}
