import assert from "node:assert/strict"
import { test } from "node:test"
import { ApiError, userFacingError } from "./api-errors.ts"

test("mensagens de autorização e conexão vêm de textos locais", () => {
  assert.equal(
    userFacingError(new ApiError(401, "interno"), "fallback"),
    "Sessão expirada. Entre novamente."
  )
  assert.equal(
    userFacingError(new ApiError(403, "interno"), "fallback"),
    "Você não tem permissão para esta ação."
  )
  assert.equal(
    userFacingError(new TypeError("Failed to fetch"), "fallback"),
    "Erro de conexão. Tente novamente."
  )
})

test("só preserva mensagens conhecidas no status previsto", () => {
  assert.equal(
    userFacingError(new ApiError(409, "E-mail já cadastrado"), "fallback"),
    "E-mail já cadastrado"
  )
  assert.equal(
    userFacingError(new ApiError(500, "E-mail já cadastrado"), "fallback"),
    "fallback"
  )
  assert.equal(
    userFacingError(new ApiError(400, "interno"), "fallback"),
    "fallback"
  )
  assert.equal(userFacingError(new Error("interno"), "fallback"), "fallback")
})
