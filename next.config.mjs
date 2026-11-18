import { resolveApiBase } from "./lib/api-base.ts"

const apiBase = resolveApiBase(process.env.NEXT_PUBLIC_API_URL, process.env.NODE_ENV)
const production = process.env.NODE_ENV === "production"
const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  ...(production
    ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }]
    : []),
]

/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  images: { unoptimized: true },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }]
  },
  async rewrites() {
    return ["login", "refresh", "logout"].map((action) => ({
      source: `/auth/${action}`,
      destination: `${apiBase}/auth/${action}`,
    }))
  },
}

export default nextConfig
