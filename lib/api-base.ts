export function resolveApiBase(
  raw: string | undefined,
  nodeEnv: string | undefined
) {
  const isProduction = nodeEnv === "production"
  const configured = raw?.trim()
  if (!configured) {
    if (isProduction)
      throw new Error("NEXT_PUBLIC_API_URL deve ser definida em produção")
    return "http://localhost:3000"
  }

  let url: URL
  try {
    url = new URL(configured)
  } catch {
    throw new Error("NEXT_PUBLIC_API_URL deve ser uma URL absoluta")
  }
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    /[?#]/.test(configured)
  ) {
    throw new Error(
      "NEXT_PUBLIC_API_URL deve ser uma URL HTTP(S) sem credenciais, query ou fragmento"
    )
  }
  if (isProduction && url.protocol !== "https:") {
    throw new Error("NEXT_PUBLIC_API_URL deve usar HTTPS em produção")
  }
  return url.href.replace(/\/+$/, "")
}
