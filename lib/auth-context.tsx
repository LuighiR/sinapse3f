"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import {
  ApiError,
  getAuthContext,
  login,
  logoutRequest,
  refreshTokens,
  type LoginResponse,
} from "@/lib/api"

interface Session {
  accessToken: string
  user: LoginResponse["user"]
  tenantId: string
  tenantName: string
  tenantRole: string
  expiresAt: number
}

interface AuthContextValue {
  session: Session | null
  signIn: (email: string, password: string) => Promise<boolean>
  logout: () => Promise<void>
}

const AuthContext = React.createContext<AuthContextValue | undefined>(undefined)
const AUTH_CHANNEL = "sinapse-auth"
const LOGOUT_KEY = "sinapse_logged_out"
const TENANT_KEY = "sinapse_tenant"

function readStorage(storage: "localStorage" | "sessionStorage", key: string) {
  try {
    return window[storage].getItem(key)
  } catch {
    return null
  }
}

function writeStorage(
  storage: "localStorage" | "sessionStorage",
  key: string,
  value: string | null
) {
  try {
    if (value === null) window[storage].removeItem(key)
    else window[storage].setItem(key, value)
  } catch {
    // Private browsing or a storage policy can disable optional persistence.
  }
}

async function withAuthLock<T>(action: () => Promise<T>): Promise<T> {
  // Hold the lock until Set-Cookie has been processed so tabs rotate in order.
  return await (navigator.locks?.request(AUTH_CHANNEL, action) ?? action())
}

function buildSession(response: LoginResponse): Session | null {
  const tenantId = readStorage("sessionStorage", TENANT_KEY)
  const tenant =
    response.tenants.find(({ id }) => id === tenantId) ?? response.tenants[0]
  if (!tenant) return null
  if (
    !response.accessToken ||
    !Number.isFinite(response.expiresInSeconds) ||
    response.expiresInSeconds <= 0
  ) {
    throw new Error("Resposta de autenticação inválida.")
  }
  return {
    accessToken: response.accessToken,
    user: response.user,
    tenantId: tenant.id,
    tenantName: tenant.name,
    tenantRole: tenant.role,
    expiresAt: Date.now() + response.expiresInSeconds * 1_000,
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = React.useState<Session | null>(null)
  const [hydrated, setHydrated] = React.useState(false)
  const sessionRef = React.useRef<Session | null>(null)
  const generation = React.useRef(0)
  const channel = React.useRef<BroadcastChannel | null>(null)
  const pendingRefresh = React.useRef<Promise<void> | null>(null)
  const router = useRouter()

  const storeSession = React.useCallback((next: Session | null) => {
    sessionRef.current = next
    setSession(next)
    writeStorage("sessionStorage", TENANT_KEY, next?.tenantId ?? null)
  }, [])

  const clearSession = React.useCallback(() => {
    generation.current += 1
    storeSession(null)
  }, [storeSession])

  const logout = React.useCallback(async () => {
    clearSession()
    writeStorage("localStorage", LOGOUT_KEY, "1")
    channel.current?.postMessage("logout")
    router.replace("/login")
    try {
      await withAuthLock(logoutRequest)
    } catch {
      toast.error(
        "Você saiu desta sessão local. A API não confirmou o encerramento da sessão."
      )
    }
  }, [clearSession, router])

  const signIn = React.useCallback(
    (email: string, password: string) => {
      const current = ++generation.current
      return withAuthLock(async () => {
        const response = await login(email, password)
        if (current !== generation.current) return false
        const next = buildSession(response)
        if (!next) {
          await logoutRequest()
          return false
        }
        writeStorage("localStorage", LOGOUT_KEY, null)
        storeSession(next)
        return true
      })
    },
    [storeSession]
  )

  const restoreSession = React.useCallback(() => {
    if (pendingRefresh.current) return pendingRefresh.current

    const current = generation.current
    const previousSession = sessionRef.current
    const restore = withAuthLock(async () => {
      if (
        current !== generation.current ||
        readStorage("localStorage", LOGOUT_KEY)
      )
        return
      try {
        const tokens = await refreshTokens()
        const context = await getAuthContext(tokens.accessToken)
        if (current !== generation.current) return
        if (previousSession && context.user.id !== previousSession.user.id) {
          clearSession()
          return
        }
        storeSession(buildSession({ ...tokens, ...context }))
      } catch {
        if (current === generation.current) clearSession()
      }
    }).finally(() => {
      pendingRefresh.current = null
    })

    pendingRefresh.current = restore
    return restore
  }, [clearSession, storeSession])

  React.useEffect(() => {
    writeStorage("sessionStorage", "sinapse_session", null)

    const openedChannel =
      typeof BroadcastChannel === "undefined"
        ? null
        : new BroadcastChannel(AUTH_CHANNEL)
    channel.current = openedChannel
    if (openedChannel) {
      openedChannel.onmessage = (event) => {
        if (event.data === "logout") clearSession()
      }
    }
    const onStorage = (event: StorageEvent) => {
      if (event.key === LOGOUT_KEY && event.newValue) clearSession()
    }
    window.addEventListener("storage", onStorage)

    let mounted = true
    void restoreSession()
      .catch(() => clearSession())
      .finally(() => {
        if (mounted) setHydrated(true)
      })
    return () => {
      mounted = false
      channel.current = null
      openedChannel?.close()
      window.removeEventListener("storage", onStorage)
    }
  }, [clearSession, restoreSession])

  React.useEffect(() => {
    if (!session) return

    const renew = () => {
      void restoreSession().catch(() => clearSession())
    }
    const remaining = session.expiresAt - Date.now()
    const delay = Math.max(0, remaining - Math.min(60_000, remaining / 2))
    const timer = setTimeout(renew, delay)

    const onExpired = (event: Event) => {
      // Ignore late responses from requests sent with a previous access token.
      if ((event as CustomEvent).detail === sessionRef.current?.accessToken)
        renew()
    }
    const onVisibility = () => {
      if (
        document.visibilityState === "visible" &&
        Date.now() >= session.expiresAt
      )
        renew()
    }
    window.addEventListener("session-expired", onExpired)
    document.addEventListener("visibilitychange", onVisibility)
    return () => {
      clearTimeout(timer)
      window.removeEventListener("session-expired", onExpired)
      document.removeEventListener("visibilitychange", onVisibility)
    }
  }, [session, clearSession, restoreSession])

  if (!hydrated) {
    return (
      <main className="grid min-h-svh place-items-center">
        <p role="status" className="text-sm text-muted-foreground">
          Verificando sessão…
        </p>
      </main>
    )
  }

  return (
    <AuthContext value={{ session, signIn, logout }}>{children}</AuthContext>
  )
}

export function useAuth() {
  const ctx = React.useContext(AuthContext)
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider")
  return ctx
}

export function useRequireAuth() {
  const { session } = useAuth()
  if (!session) throw new ApiError(401)
  return session
}
