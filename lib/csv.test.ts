import assert from "node:assert/strict"
import { test } from "node:test"
import { escapeCsvValue, toCsvLine } from "./csv.ts"

test("neutraliza prefixos de fórmula e caracteres de controle", () => {
  for (const value of [
    "=x",
    "+55",
    "-1",
    "@x",
    "\tx",
    "\rx",
    "\nx",
    "  =x",
    "＝x",
  ]) {
    assert.ok(escapeCsvValue(value).replace(/^"/, "").startsWith("'"), value)
  }
})

test("mantém o escape e a formatação de células do CSV", () => {
  assert.equal(
    toCsvLine(["Ana", "1.234,56", 'Cliente "VIP"; Centro', "a\nb"]),
    'Ana;1.234,56;"Cliente ""VIP""; Centro";"a\nb"'
  )
})

test("preserva a fórmula neutralizada em uma única célula", () => {
  assert.equal(escapeCsvValue('=IF(TRUE;"A";"B")'), `"'=IF(TRUE;""A"";""B"")"`)
})
