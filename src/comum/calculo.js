// Regras de cálculo compartilhadas entre o servidor e a página. Dinheiro sempre em centavos inteiros.
export const LIMITE_POR_FAIXA = 10000

// Quantidade de apostas simples contidas em um jogo de n dezenas: C(n,6).
export function combinacoes(n) {
  let v = 1
  for (let i = 1; i <= 6; i++) v = (v * (n - i + 1)) / i
  return Math.round(v)
}

// Custo total em BigInt: 15 faixas com 10.000 jogos podem passar do inteiro seguro.
export function custoJogos(linhas, preco) {
  return linhas.reduce((s, r) => s + BigInt(combinacoes(r.n)) * BigInt(preco) * BigInt(r.qty), 0n)
}

export function maximoQueCabe(saldo, n, preco) {
  if (!(preco > 0) || !(saldo > 0)) return 0
  return Math.floor(saldo / (combinacoes(n) * preco))
}

// Divide o prêmio pelas contribuições (maiores restos). A soma é sempre igual ao prêmio.
// As contribuições devem chegar em ordem de inscrição e ID: é o critério de desempate.
export function ratear(premio, contribuicoes) {
  const base = contribuicoes.reduce((s, v) => s + BigInt(v), 0n)
  if (base <= 0n) return []
  const partes = contribuicoes.map((v, i) => {
    const produto = BigInt(premio) * BigInt(v)
    return { i, valor: produto / base, resto: produto % base }
  })
  let falta = BigInt(premio) - partes.reduce((s, p) => s + p.valor, 0n)
  const ordem = [...partes].sort((a, b) => (a.resto === b.resto ? a.i - b.i : a.resto > b.resto ? -1 : 1))
  for (const p of ordem) {
    if (falta <= 0n) break
    p.valor += 1n
    falta -= 1n
  }
  return partes.map((p) => Number(p.valor))
}

// Lê "1.234,56", "1234,56", "1234.56" ou "30". Devolve centavos ou null.
export function lerReais(texto) {
  let s = String(texto ?? '').replace(/R\$|\s/g, '')
  if (s.includes(',')) {
    if (!/^(\d+|\d{1,3}(\.\d{3})+),\d{0,2}$/.test(s)) return null
    s = s.replace(/\./g, '').replace(',', '.')
  } else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '')
  if (!/^\d+(\.\d{0,2})?$/.test(s)) return null
  const [inteiro, decimal = ''] = s.split('.')
  const c = Number(inteiro) * 100 + Number(decimal.padEnd(2, '0'))
  return Number.isSafeInteger(c) ? c : null
}

// Uma linha por jogo, de 6 a 20 dezenas diferentes entre 1 e 60.
export function lerJogos(texto) {
  const jogos = []
  for (const linha of String(texto ?? '').split(/\r?\n/)) {
    if (!linha.trim()) continue
    const d = (linha.match(/\d+/g) || []).map(Number)
    if (d.length < 6 || d.length > 20 || new Set(d).size !== d.length || d.some((x) => x < 1 || x > 60)) {
      return { erro: 'Confira a linha "' + linha.trim().slice(0, 60) + '": use de 6 a 20 dezenas diferentes, de 01 a 60.' }
    }
    jogos.push(d.sort((a, b) => a - b))
  }
  return { jogos }
}
