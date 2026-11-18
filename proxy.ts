import { randomBytes } from "node:crypto"
import { NextResponse, type NextRequest } from "next/server"
import { resolveApiBase } from "./lib/api-base"

const isDev = process.env.NODE_ENV === "development"
const apiOrigin = new URL(
  resolveApiBase(process.env.NEXT_PUBLIC_API_URL, process.env.NODE_ENV)
).origin

export function proxy(request: NextRequest) {
  const nonce = randomBytes(16).toString("base64")
  const policy = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src 'self' ${apiOrigin}${isDev ? " ws: wss:" : ""}`,
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
  ].join("; ")

  const requestHeaders = new Headers(request.headers)
  requestHeaders.set("x-nonce", nonce)
  requestHeaders.set("Content-Security-Policy", policy)

  const response = NextResponse.next({ request: { headers: requestHeaders } })
  response.headers.set("Content-Security-Policy", policy)
  response.headers.set("Cache-Control", "private, no-store")
  return response
}

export const config = {
  matcher: ["/((?!auth/|_next/static|_next/image|favicon.ico).*)"],
}
