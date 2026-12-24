// Calculadora de jogos por bolão.
const calc = { grupo: null, linhas: [], preco: 600, verba: 0, n: 6, qtd: '1', sujo: false }
const confirmadoDe = (g) => soma(adm.d.participants.filter((p) => p.bolao_id === g && p.paid), (p) => p.counted)
function carregarCalc(g) {
  const c = adm.d.settings.find((x) => x.bolao_id === g)
  Object.assign(calc, { grupo: g, sujo: false, linhas: adm.d.plans.filter((x) => x.bolao_id === g).map((x) => ({ n: x.numbers_count, qty: x.quantity })), preco: c?.price ?? 600, verba: c?.budget ?? confirmadoDe(g) })
}
const gastoCalc = () => Number(custoJogos(calc.linhas, calc.preco || 1))

telas.calculator = {
  titulo: 'Calculadora',
  montar(el) {
    const g = grupoAtivo().id
    if (calc.grupo !== g || !calc.sujo) carregarCalc(g)
    el.innerHTML = html`<section class="folha"><div class="dupla">${campo('Orçamento (R$)', 'verba', { valor: paraCampo(calc.verba), extra: DINHEIRO })}${campo('Preço da aposta simples (R$)', 'preco', { valor: paraCampo(calc.preco), extra: DINHEIRO, ajuda: 'Valor inicial editável. Confira o preço atual na lotérica ou no site da CAIXA.' })}</div><div class="acoes"><button class="botao leve" data-acao="calcVerba">Usar valor confirmado (${reais(confirmadoDe(g))})</button></div></section>
    <section class="folha"><h2>Adicionar jogos</h2><div class="dupla"><div class="campo"><label for="calcN">Dezenas por jogo</label><select id="calcN">${Array.from({ length: 15 }, (_, i) => html`<option value="${i + 6}" ${calc.n === i + 6 && 'selected'}>${i + 6} dezenas</option>`)}</select></div><div class="campo"><label for="calcQtd">Quantidade de jogos</label><input id="calcQtd" type="number" inputmode="numeric" min="1" max="10000" step="1" value="${calc.qtd}"></div></div><p id="calcPrevia" class="nota bloco" role="status"></p><div class="acoes"><button class="botao forte" data-acao="calcAdd">Adicionar jogos</button><button class="botao" data-acao="calcMax" id="calcMax"></button></div></section>
    <section class="folha"><h2>Simulação</h2><div id="calcResumo"></div></section>`.s
    const dinheiro = (id, chave, min) => ($(id).oninput = (e) => {
      const v = lerReais(e.target.value)
      e.target.setAttribute('aria-invalid', String(v === null || v < min))
      if (v !== null && v >= min) { calc[chave] = v; calc.sujo = true; pintarCalc() }
    })
    dinheiro('c-verba', 'verba', 0)
    dinheiro('c-preco', 'preco', 1)
    $('calcN').onchange = (e) => { calc.n = Number(e.target.value); pintarCalc() }
    $('calcQtd').oninput = (e) => { calc.qtd = e.target.value; pintarCalc() }
    pintarCalc()
  },
}
const jaTem = () => calc.linhas.find((r) => r.n === calc.n)?.qty || 0
function pintarCalc() {
  const gasto = gastoCalc()
  const saldo = calc.verba - gasto
  const q = Number(calc.qtd)
  const valida = Number.isInteger(q) && q >= 1 && q <= LIMITE_POR_FAIXA
  const unidade = combinacoes(calc.n) * calc.preco
  const custo = unidade * q
  for (const o of $('calcN').options) {
    const c = combinacoes(Number(o.value)) * calc.preco
    o.textContent = o.value + ' dezenas, ' + reais(c) + (c > saldo ? ' (não cabe)' : '')
  }
  const cabe = Math.min(maximoQueCabe(saldo, calc.n, calc.preco), LIMITE_POR_FAIXA - jaTem())
  $('calcPrevia').className = 'nota bloco' + (!valida || custo > saldo ? ' ruim' : '')
  $('calcPrevia').textContent = !valida ? 'Informe de 1 a 10.000 jogos.' : plural(q, 'jogo', 'jogos') + ' de ' + calc.n + ' dezenas: ' + reais(custo) + (q > 1 ? ' (' + reais(unidade) + ' cada)' : '') + '. ' + (custo > saldo ? 'Passa do saldo em ' + reais(custo - Math.max(0, saldo)) + (saldo < 0 ? ', além do excesso atual.' : '.') : 'Cabe no saldo.')
  $('calcMax').textContent = 'Usar o máximo que cabe (' + cabe.toLocaleString('pt-BR') + ')'
  $('calcMax').disabled = cabe < 1
  $('calcMax').dataset.id = cabe
  const rotulo = saldo < 0 ? 'Acima do orçamento' : saldo === 0 ? 'Orçamento utilizado' : saldo < calc.preco ? 'Saldo para eventual devolução' : 'Saldo disponível'
  pintar($('calcResumo'), html`${calc.linhas.length ? html`<ul class="linhas l-calc bloco">${calc.linhas.map((r) => html`<li><span>${plural(r.qty, 'jogo', 'jogos')} de <b>${r.n}</b> dezenas<br><span class="apoio pequeno">${plural(combinacoes(r.n) * r.qty, 'aposta simples', 'apostas simples')}</span></span><b class="num">${reais(combinacoes(r.n) * calc.preco * r.qty)}</b><button class="botao leve" data-acao="calcTirar" data-id="${r.n}" aria-label="Remover jogos de ${r.n} dezenas">Remover</button></li>`)}</ul>` : html`<p class="vazio">Adicione jogos para ver custo e saldo.</p>`}
  <dl class="numeros tres"><div><dt>Jogos</dt><dd>${soma(calc.linhas, (r) => r.qty).toLocaleString('pt-BR')}</dd></div><div><dt>Custo total</dt><dd>${reais(gasto)}</dd></div><div><dt>${rotulo}</dt><dd class="${saldo < 0 && 'ruim'}">${reais(Math.abs(saldo))}</dd></div></dl>
  ${saldo < 0 && html`<p class="nota ruim">A simulação passa do orçamento em ${reais(-saldo)}. Ela só pode ser salva como rascunho.</p>`}
  <div class="acoes"><button class="botao forte" data-acao="calcSalvar">${saldo < 0 ? 'Salvar como rascunho' : 'Salvar simulação'}</button></div><p class="apoio pequeno bloco">${calc.sujo ? 'Há mudanças não salvas.' : 'Tudo salvo.'}</p>`)
}
function somarJogos(q) {
  const r = calc.linhas.find((x) => x.n === calc.n)
  if ((r?.qty || 0) + q > LIMITE_POR_FAIXA) return avisar('O limite é de 10.000 jogos por faixa.')
  if (r) r.qty += q
  else calc.linhas.push({ n: calc.n, qty: q })
  calc.linhas.sort((a, b) => a.n - b.n)
  calc.sujo = true
  pintarCalc()
}
acoes.calcAdd = () => {
  const q = Number(calc.qtd)
  if (!Number.isInteger(q) || q < 1 || q > LIMITE_POR_FAIXA) return avisar('Informe de 1 a 10.000 jogos.')
  somarJogos(q)
}
acoes.calcMax = (q) => somarJogos(Number(q))
acoes.calcTirar = (n) => { calc.linhas = calc.linhas.filter((r) => r.n !== Number(n)); calc.sujo = true; pintarCalc() }
acoes.calcVerba = async () => {
  await carregarPainel()
  calc.verba = confirmadoDe(calc.grupo)
  calc.sujo = true
  $('c-verba').value = paraCampo(calc.verba)
  pintarCalc()
}
acoes.calcSalvar = async () => {
  if (document.querySelector('#tela [aria-invalid=true]')) return avisar('Confira o orçamento e o preço.')
  const { draft } = await enviar('/api/plans', { group: calc.grupo, price: calc.preco, budget: calc.verba, rows: calc.linhas, draft: gastoCalc() > calc.verba })
  calc.sujo = false
  await carregarPainel()
  pintarCalc()
  avisar(draft ? 'Rascunho salvo.' : 'Simulação salva.')
}
