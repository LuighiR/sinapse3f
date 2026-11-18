const TENANT_USER_MANAGEMENT_ROLES = new Set(["OWNER", "ADMIN"])
const EMPLOYEE_MANAGEMENT_ROLES = new Set(["OWNER", "ADMIN", "MANAGER"])
const KPI_REFRESH_ROLES = new Set(["OWNER", "ADMIN", "MANAGER"])
export const MAX_KPI_REFRESH_DAYS = 93

export function isKpiRefreshRangeAllowed(from: string, to: string) {
  const days = (Date.parse(to) - Date.parse(from)) / 86_400_000
  return days >= 0 && days <= MAX_KPI_REFRESH_DAYS
}

export function canRefreshKpis(role?: string | null) {
  return role ? KPI_REFRESH_ROLES.has(role.toUpperCase()) : false
}

export function canManageTenantUsers(role?: string | null) {
  return role ? TENANT_USER_MANAGEMENT_ROLES.has(role.toUpperCase()) : false
}

export function canManageEmployees(role?: string | null) {
  return role ? EMPLOYEE_MANAGEMENT_ROLES.has(role.toUpperCase()) : false
}

export function canAccessConfiguracoes(role?: string | null) {
  return canManageTenantUsers(role) || canManageEmployees(role)
}

export function isTenantAdmin(role?: string | null) {
  return role?.toUpperCase() === "ADMIN"
}
