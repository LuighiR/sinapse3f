// Executar na raiz do frontend: node --test app/dashboard/compras/relatorios-valor.test.ts
import assert from "node:assert/strict"
import { register } from "node:module"
import { test } from "node:test"

register("./teste-tsx.mjs", import.meta.url)

const { painel } = await import("./comercial.fixture.ts")
const calc = await import("./relatorios-calculos.ts")

type Painel = ReturnType<typeof painel>

function linhas(dados: Painel, filial = "") {
  return calc.estocados(dados, filial)
}

test("valor a preço de venda usa só o preço principal e nunca vira zero sem preço", () => {
  const dados = painel()
  const todas = linhas(dados)
  const p1Matriz = todas.find(
    (l) => l.posicao.produto === "p1" && l.posicao.filial === "f1"
  )!
  const p1Bage = todas.find(
    (l) => l.posicao.produto === "p1" && l.posicao.filial === "f2"
  )!
  // Matriz usa o geral (10,50); Bagé usa o principal da filial (9,90).
  assert.equal(calc.valorVenda(dados, p1Matriz, 2), 21)
  assert.equal(calc.valorVenda(dados, p1Bage, 10), 99)
  assert.equal(calc.valorVenda(dados, p1Matriz, null), null)
  assert.equal(calc.valorVenda(dados, p1Matriz, 0), 0)
  const semPreco = todas.find((l) => l.posicao.produto === "p2")!
  assert.equal(calc.valorVenda(dados, semPreco, 5), null)
})

test("exposição soma só itens com preço e conta os que ficaram de fora", () => {
  const dados = painel()
  const todas = linhas(dados)
  const p1 = todas.find(
    (l) => l.posicao.produto === "p1" && l.posicao.filial === "f1"
  )!
  const p2 = todas.find((l) => l.posicao.produto === "p2")!
  const total = calc.exposicao(dados, [
    { linha: p1, quantidade: 4 },
    { linha: p2, quantidade: 3 },
    { linha: p1, quantidade: null },
  ])
  assert.deepEqual(total, { valor: 42, comPreco: 1, semPreco: 2 })
  assert.deepEqual(calc.exposicao(dados, []), {
    valor: 0,
    comPreco: 0,
    semPreco: 0,
  })
})
