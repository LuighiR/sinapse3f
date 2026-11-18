import assert from "node:assert/strict"
import { test } from "node:test"
import { resolveApiBase } from "./api-base.ts"

test("normaliza a URL da API e preserva prefixos de rota", () => {
  assert.equal(
    resolveApiBase("https://api.example.com/v1///", "production"),
    "https://api.example.com/v1"
  )
  assert.equal(
    resolveApiBase("http://localhost:4000", "development"),
    "http://localhost:4000"
  )
  assert.equal(
    resolveApiBase(undefined, "development"),
    "http://localhost:3000"
  )
})

test("produção exige configuração explícita e HTTPS", () => {
  assert.throws(
    () => resolveApiBase(undefined, "production"),
    /NEXT_PUBLIC_API_URL/
  )
  assert.throws(
    () => resolveApiBase("http://api.example.com", "production"),
    /HTTPS/
  )
})

test("rejeita URLs com componentes incompatíveis com uma base de API", () => {
  for (const url of [
    "ftp://example.com",
    "https://user@example.com",
    "https://example.com?x",
    "https://example.com#x",
    "/api",
  ]) {
    assert.throws(
      () => resolveApiBase(url, "development"),
      /NEXT_PUBLIC_API_URL/
    )
  }
})
