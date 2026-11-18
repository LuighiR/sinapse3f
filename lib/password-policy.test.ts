import assert from "node:assert/strict"
import { test } from "node:test"
import { validatePassword } from "./password-policy.ts"

test("rejeita senha curta, comum ou contendo o identificador do e-mail", () => {
  for (const password of [
    "curta",
    "123456789012",
    "senha1234567",
    "PASSWORD1234",
    "Segue-ANA.souza-2026",
  ]) {
    assert.ok(
      validatePassword(password, { email: " Ana.Souza@example.com " }).length,
      password
    )
  }
})

test("aceita uma frase longa e não inclui uma parte de e-mail vazia", () => {
  assert.deepEqual(
    validatePassword("Correta-Cavalo-Bateria", { email: "ana@example.com" }),
    []
  )
  assert.deepEqual(
    validatePassword("Correta-Cavalo-Bateria", { email: "" }),
    []
  )
})
