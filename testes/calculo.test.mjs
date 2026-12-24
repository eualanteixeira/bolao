import test from 'node:test'
import { strict as a } from 'node:assert'
import { combinacoes, custoJogos, maximoQueCabe, ratear, lerReais, lerJogos } from '../src/comum/calculo.js'

test('as 15 faixas de dezenas', () => {
  const c = [1, 7, 28, 84, 210, 462, 924, 1716, 3003, 5005, 8008, 12376, 18564, 27132, 38760]
  c.forEach((v, i) => a.equal(combinacoes(i + 6), v))
  a.equal(combinacoes(7) * 600, 4200); a.equal(combinacoes(8) * 600, 16800); a.equal(combinacoes(20) * 600, 23256000)
})
test('verba de R$ 45,00', () => {
  a.equal(maximoQueCabe(4500, 7, 600), 1)
  a.equal(4500 - Number(custoJogos([{ n: 7, qty: 1 }], 600)), 300)
  a.equal(Number(custoJogos([{ n: 7, qty: 2 }], 600)) - 4500, 3900)
  a.equal(maximoQueCabe(-100, 6, 600), 0)
})
test('rateio fecha nos centavos', () => {
  a.deepEqual(ratear(10000, [1, 1, 1]), [3334, 3333, 3333])
  a.deepEqual(ratear(10001, [5, 5, 5]), [3334, 3334, 3333])
  a.deepEqual(ratear(100000000, [3000, 2000, 4000, 2000, 3000, 1000]).filter((_, i) => i === 0 || i === 4), [20000000, 20000000])
  a.deepEqual(ratear(100, []), []); a.deepEqual(ratear(100, [0]), [])
  for (let k = 0; k < 500; k++) {
    const v = Array.from({ length: 1 + (k % 103) }, () => 1 + Math.floor(Math.random() * 1e8))
    const p = Math.floor(Math.random() * 1e13)
    a.equal(ratear(p, v).reduce((s, x) => s + x, 0), p)
  }
})
test('leitura de valores em reais', () => {
  for (const [t, v] of [['30', 3000], ['30,5', 3050], ['1.234,56', 123456], ['1234.56', 123456], ['1.000.000', 100000000], ['R$ 0,01', 1]]) a.equal(lerReais(t), v, t)
  for (const t of ['', 'abc', '-5', '1,234', '1.2.3', '1e5']) a.equal(lerReais(t), null, t)
})
test('leitura de jogos', () => {
  a.deepEqual(lerJogos('60 1 2 3 4 5\n\n').jogos, [[1, 2, 3, 4, 5, 60]])
  for (const t of ['1 2 3 4 5', '1 1 2 3 4 5', '0 1 2 3 4 5', '1 2 3 4 5 61']) a.ok(lerJogos(t).erro, t)
})
