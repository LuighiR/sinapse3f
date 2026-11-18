import { resolveApiBase } from "./api-base.ts"
import { ApiError } from "./api-errors.ts"
import { buildEmployeesQuery } from "./employee-admin.ts"
import {
  normalizeEmployee,
  type EmployeeLike,
  type NormalizedEmployee,
} from "./normalize-employee.ts"

const API_BASE = resolveApiBase(process.env.NEXT_PUBLIC_API_URL, process.env.NODE_ENV)

export { ApiError } from "./api-errors.ts"

function encodePathId(id: string) {
  if (!id || id === "." || id === "..") throw new TypeError("Identificador inválido.")
  return encodeURIComponent(id)
}

type RequestOptions = Omit<RequestInit, "headers"> & {
  headers?: Record<string, string>
  token?: string
  tenantId?: string
  sameOrigin?: boolean
}

export async function api<T>(
  path: string,
  opts: RequestOptions = {},
): Promise<T> {
  const { token, tenantId, headers: extraHeaders, sameOrigin, ...rest } = opts

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...extraHeaders,
  }

  if (token) headers["Authorization"] = `Bearer ${token}`
  if (tenantId) headers["X-Tenant-Id"] = tenantId

  const res = await fetch(`${sameOrigin ? "" : API_BASE}${path}`, { headers, ...rest })

  if (!res.ok) {
    if (res.status === 401 && !path.startsWith("/auth/")) {
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("session-expired", { detail: token }))
      }
    }
    const body = await res.json().catch(() => ({}))
    throw new ApiError(res.status, body?.message)
  }

  if (res.status === 204) return undefined as T
  return res.json() as Promise<T>
}

// ── Auth ──

export interface AuthUser {
  id: string
  email: string
  name: string | null
}

export interface AuthTenant {
  id: string
  name: string
  slug: string
  role: string
  backendClientId: string
}

export interface LoginResponse extends RefreshResponse {
  user: AuthUser
  tenants: AuthTenant[]
}

export interface RefreshResponse {
  tokenType: string
  accessToken: string
  expiresInSeconds: number
}

const authOptions = {
  method: "POST",
  credentials: "include",
  cache: "no-store",
  redirect: "error",
  sameOrigin: true,
} as const

export function getAuthContext(token: string) {
  return api<{ user: AuthUser; tenants: AuthTenant[] }>("/auth/context", { token, cache: "no-store" })
}

export function login(email: string, password: string) {
  return api<LoginResponse>("/auth/login", {
    ...authOptions,
    body: JSON.stringify({ email, password }),
  })
}

export function refreshTokens() {
  return api<RefreshResponse>("/auth/refresh", authOptions)
}

export function logoutRequest() {
  return api<void>("/auth/logout", authOptions)
}

// -- Tenant users --

export type TenantUserRole = "OWNER" | "ADMIN" | "MANAGER" | "VIEWER"

export interface TenantUser {
  id: string
  email: string
  name: string | null
  isActive: boolean
  role: TenantUserRole
  membershipIsActive: boolean
}

export interface CreateTenantUserInput {
  email: string
  password: string
  role: TenantUserRole
  name?: string
  isActive?: boolean
}

export interface UpdateTenantUserInput {
  name?: string
  password?: string
  role?: TenantUserRole
  isActive?: boolean
  membershipIsActive?: boolean
}

export function getTenantUsers(opts: { token: string; tenantId: string }) {
  return api<TenantUser[]>("/tenant-users", {
    token: opts.token,
    tenantId: opts.tenantId,
  })
}

export function createTenantUser(
  opts: { token: string; tenantId: string } & CreateTenantUserInput,
) {
  const { token, tenantId, ...body } = opts
  return api<TenantUser>("/tenant-users", {
    method: "POST",
    token,
    tenantId,
    body: JSON.stringify(body),
  })
}

export function updateTenantUser(
  opts: { token: string; tenantId: string; userId: string } & UpdateTenantUserInput,
) {
  const { token, tenantId, userId, ...body } = opts
  return api<TenantUser>(`/tenant-users/${encodePathId(userId)}`, {
    method: "PATCH",
    token,
    tenantId,
    body: JSON.stringify(body),
  })
}

// ── Company ──

export interface Branch {
  id: number
  name: string
  clientId: string
  /** Optional ERP code from API; KPI `branchId` uses internal `id`. */
  erpId?: number
}

export function getBranches(opts: { token: string; tenantId: string }) {
  return api<Branch[]>("/companies/current/branches", {
    token: opts.token,
    tenantId: opts.tenantId,
  })
}

export interface WhatsAppCity {
  id: string
  name: string
  isActive?: boolean
}

export function getWhatsAppCities(opts: {
  token: string
  tenantId: string
  activeOnly?: boolean
}) {
  const params = new URLSearchParams()
  if (opts.activeOnly) params.set("activeOnly", "true")
  const qs = params.toString()
  return api<WhatsAppCity[]>(
    `/whatsapp-cities${qs ? `?${qs}` : ""}`,
    {
      token: opts.token,
      tenantId: opts.tenantId,
    },
  )
}

export type { EmployeeLike, NormalizedEmployee }

export type Employee = NormalizedEmployee

export type CreateEmployeeInput = {
  name: string
  branchId: number
  erpId: number
  extensionNumber?: string | null
  extensionUuid?: string | null
  chatId?: string | null
  isNonCommercial?: boolean
  isActive?: boolean
}

export type UpdateEmployeeInput = {
  name?: string
  branchId?: number
  erpId?: number
  extensionNumber?: string | null
  extensionUuid?: string | null
  chatId?: string | null
  isNonCommercial?: boolean
  isActive?: boolean
}

export async function getEmployees(opts: {
  token: string
  tenantId: string
  includeInactive?: boolean
  search?: string
  branchId?: number
}) {
  const qs = buildEmployeesQuery({
    includeInactive: opts.includeInactive,
    search: opts.search,
    branchId: opts.branchId,
  }).toString()
  const rows = await api<EmployeeLike[]>(
    `/companies/current/employees${qs ? `?${qs}` : ""}`,
    {
      token: opts.token,
      tenantId: opts.tenantId,
    },
  )
  return rows.map(normalizeEmployee)
}

export function createEmployee(
  opts: { token: string; tenantId: string } & CreateEmployeeInput,
) {
  const { token, tenantId, ...body } = opts
  return api<EmployeeLike>("/companies/current/employees", {
    method: "POST",
    token,
    tenantId,
    body: JSON.stringify(body),
  }).then(normalizeEmployee)
}

export function updateEmployee(
  opts: {
    token: string
    tenantId: string
    employeeId: number
  } & UpdateEmployeeInput,
) {
  const { token, tenantId, employeeId, ...body } = opts
  return api<EmployeeLike>(`/companies/current/employees/${encodePathId(String(employeeId))}`, {
    method: "PATCH",
    token,
    tenantId,
    body: JSON.stringify(body),
  }).then(normalizeEmployee)
}

// ── KPI Types ──

export interface KpiPeriod {
  from: string
  to: string
  key: string
}

export interface CountValue {
  count: number
  value: string
}

export type BudgetCard =
  | "created"
  | "open"
  | "wonInPeriod"
  | "lostInPeriod"
  | "closedOutsidePeriod"
  | "resolvedInPeriod"
  | "unclassified"

export interface BudgetSummary {
  period: KpiPeriod
  total: CountValue
  open: CountValue
  /** Legado: aberto no periodo e ganho hoje. Nao usar nos cards. */
  won: CountValue
  /** Legado: aberto no periodo e cancelado hoje. Nao usar nos cards. */
  lost: CountValue
  wonInPeriod: CountValue
  lostInPeriod: CountValue
  closedOutsidePeriod: CountValue & { won: CountValue; lost: CountValue }
  resolvedInPeriod: CountValue
  unclassified: CountValue
}

export interface SalesSummary {
  period: KpiPeriod
  total: { count: number; value: string }
  active: { count: number; value: string }
  canceled: { count: number; value: string }
  averageDaily: { count: string; value: string }
  averageTicket: { value: string }
}

export interface DailySeries {
  period: KpiPeriod
  series: { date: string; count: number; value: string }[]
}

export interface FollowUpSummary {
  period: KpiPeriod
  total: { count: number; value: string }
  within24h: {
    total: { count: number; value: string }
    converted: { count: number; value: string; percentage: string }
    lost: { count: number; value: string; percentage: string }
    open: { count: number; value: string; percentage: string }
  }
  after24h: {
    total: { count: number; value: string }
    converted: { count: number; value: string; percentage: string }
    lost: { count: number; value: string; percentage: string }
    open: { count: number; value: string; percentage: string }
  }
}

// ── KPI Fetchers ──

export interface KpiOpts {
  token: string
  tenantId: string
  from: string
  to: string
  sellerId?: string
  branchId?: string
  status?: string
  orderType?: string
  card?: BudgetCard
  referenceAt?: string
  hasLinkedBudget?: string
  extensionUuid?: string
  extensionNumber?: string
  chatId?: string
  /** WhatsApp city filter (uuid). Effect only when WHATSAPP_KPI_SOURCE=canonical. */
  whatsappCityId?: string
  registeredEmployeesOnly?: boolean
  employeeId?: string
  direction?: string
  outcome?: string // ANSWERED | UNANSWERED | UNCLASSIFIED
  /** When "true", matches KPI inbound universe (short numeric destinations). */
  isInboundToCompany?: string
  /** When "true", only calls that do not resolve to a unique Employee. */
  withoutEmployee?: string
  callerNumber?: string
  destinationNumber?: string
  durationMin?: string
  durationMax?: string
  page?: string
  pageSize?: string
}

function kpiPeriodParams(opts: Pick<KpiOpts, "from" | "to">) {
  return new URLSearchParams({ from: opts.from, to: opts.to })
}

function kpiParams(opts: KpiOpts) {
  const p: Record<string, string> = { from: opts.from, to: opts.to }
  if (opts.sellerId) p.sellerId = opts.sellerId
  if (opts.branchId) p.branchId = String(opts.branchId)
  if (opts.status) p.status = opts.status
  if (opts.orderType) p.orderType = opts.orderType
  if (opts.card) p.card = opts.card
  if (opts.hasLinkedBudget) p.hasLinkedBudget = opts.hasLinkedBudget
  if (opts.extensionUuid) p.extensionUuid = opts.extensionUuid
  if (opts.extensionNumber) p.extensionNumber = opts.extensionNumber
  if (opts.chatId) p.chatId = opts.chatId
  if (opts.whatsappCityId) p.whatsappCityId = opts.whatsappCityId
  if (opts.employeeId) p.employeeId = opts.employeeId
  if (opts.direction) p.direction = opts.direction
  if (opts.outcome) p.outcome = opts.outcome
  if (opts.isInboundToCompany) p.isInboundToCompany = opts.isInboundToCompany
  if (opts.withoutEmployee) p.withoutEmployee = opts.withoutEmployee
  if (opts.callerNumber) p.callerNumber = opts.callerNumber
  if (opts.destinationNumber) p.destinationNumber = opts.destinationNumber
  if (opts.durationMin) p.durationMin = opts.durationMin
  if (opts.durationMax) p.durationMax = opts.durationMax
  if (opts.page) p.page = opts.page
  if (opts.pageSize) p.pageSize = opts.pageSize
  return new URLSearchParams(p)
}

export function getBudgetSummary(opts: KpiOpts) {
  return api<BudgetSummary>(`/kpis/budgets/summary?${kpiParams(opts)}`, {
    token: opts.token,
    tenantId: opts.tenantId,
  })
}

export function getBudgetDaily(opts: KpiOpts) {
  return api<DailySeries>(`/kpis/budgets/daily?${kpiParams(opts)}`, {
    token: opts.token,
    tenantId: opts.tenantId,
  })
}

export interface BudgetDrilldownRow {
  id: string
  sourceTable: string
  sourceRecordId: number
  budgetDate: string
  budgetDatetime: string
  closingDate: string | null
  cancellationDate: string | null
  cancelationTime: string | null
  branchId: number
  branchName: string
  sellerId: number
  sellerName: string
  statusNormalized: string
  channel: string | null
  customerName: string
  cpfCnpj: string | null
  valueAmount: string
  sequential: string | null
  davId: string | null
  sequentialLinkedSale: string | null
}

export interface BudgetDrilldown {
  period: KpiPeriod
  filters: {
    sellerId?: number
    status?: string
    card?: BudgetCard
    branchId?: number
    branchName?: string
  }
  rows: BudgetDrilldownRow[]
}

export function getBudgetDrilldown(opts: KpiOpts) {
  return api<BudgetDrilldown>(`/kpis/budgets/drilldown?${kpiParams(opts)}`, {
    token: opts.token,
    tenantId: opts.tenantId,
  })
}

export function getBudgetFollowUp(opts: KpiOpts & { referenceAt: string }) {
  const p = kpiParams(opts)
  p.set("referenceAt", opts.referenceAt)
  return api<FollowUpSummary>(
    `/kpis/budgets/follow-up/summary?${p}`,
    { token: opts.token, tenantId: opts.tenantId },
  )
}

// ── Follow-up Daily ──

export interface FollowUpDailyRow {
  date: string
  window: string
  status: string
  count: number
  value: string
}

export interface FollowUpDaily {
  period: KpiPeriod
  rows: FollowUpDailyRow[]
}

export function getBudgetFollowUpDaily(opts: KpiOpts & { referenceAt: string }) {
  const p = kpiParams(opts)
  p.set("referenceAt", opts.referenceAt)
  return api<FollowUpDaily>(`/kpis/budgets/follow-up/daily?${p}`, {
    token: opts.token,
    tenantId: opts.tenantId,
  })
}

/** Returns a DailySeries-compatible shape filtered by window + status */
export async function getFollowUpDailySeries(
  opts: KpiOpts & { referenceAt: string },
  window: string,
  fStatus: string,
): Promise<DailySeries> {
  const data = await getBudgetFollowUpDaily(opts)
  return {
    period: data.period,
    series: data.rows
      .filter((r) => r.window === window && r.status === fStatus)
      .map((r) => ({ date: r.date, count: r.count, value: r.value })),
  }
}

// ── Follow-up Drilldown ──

export interface FollowUpDrilldownRow {
  id: string
  sourceTable: string
  sourceRecordId: number
  budgetDate: string
  budgetDatetime: string
  closingDate: string | null
  cancellationDate: string | null
  cancelationTime: string | null
  branchId: number
  branchName: string
  sellerId: number
  sellerName: string
  statusNormalized: string
  channel: string | null
  customerName: string
  cpfCnpj: string | null
  valueAmount: string
  sequential: string | null
  davId: string | null
  sequentialLinkedSale: string | null
  followUpWindow: string
  followUpStatus: string
}

export interface FollowUpDrilldown {
  period: KpiPeriod
  filters: {
    referenceAt?: string
    date?: string
    followUpWindow?: string
    followUpStatus?: string
    sellerId?: number
    orderType?: string
  }
  rows: FollowUpDrilldownRow[]
}

export function getBudgetFollowUpDrilldown(
  opts: KpiOpts & {
    referenceAt: string
    date?: string
    followUpWindow?: string
    followUpStatus?: string
  },
) {
  const p = kpiParams(opts)
  p.set("referenceAt", opts.referenceAt)
  if (opts.date) p.set("date", opts.date)
  if (opts.followUpWindow) p.set("followUpWindow", opts.followUpWindow)
  if (opts.followUpStatus) p.set("followUpStatus", opts.followUpStatus)
  return api<FollowUpDrilldown>(`/kpis/budgets/follow-up/drilldown?${p}`, {
    token: opts.token,
    tenantId: opts.tenantId,
  })
}

export function getSalesSummary(opts: KpiOpts) {
  return api<SalesSummary>(`/kpis/sales/summary?${kpiParams(opts)}`, {
    token: opts.token,
    tenantId: opts.tenantId,
  })
}

export function getSalesDaily(opts: KpiOpts) {
  return api<DailySeries>(`/kpis/sales/daily?${kpiParams(opts)}`, {
    token: opts.token,
    tenantId: opts.tenantId,
  })
}

export interface TicketAverage {
  period: KpiPeriod
  overall: { count: number; value: string; averageTicket: string }
  channels: {
    orderType: string
    count: number
    value: string
    averageTicket: string
  }[]
}

export function getSalesTicketAverage(opts: KpiOpts) {
  return api<TicketAverage>(`/kpis/sales/ticket-average?${kpiParams(opts)}`, {
    token: opts.token,
    tenantId: opts.tenantId,
  })
}

export interface SalesDrilldownRow {
  id: string
  sourceTable: string
  sourceRecordId: number
  saleDate: string
  saleDatetime: string
  branchId: number
  branchName: string
  sellerId: number
  sellerName: string
  statusNormalized: string
  channel: string | null
  hasLinkedBudget: boolean
  linkedBudgetSourceRecordId: number | null
  customerName: string
  cpfCnpj: string | null
  valueAmount: string
  sequential: string | null
  invoiceSerie: string | null
  invoiceNumeric: string | null
  listDavsId: string | null
}

export interface SalesDrilldown {
  period: KpiPeriod
  filters: {
    sellerId?: number
    status?: string
    orderType?: string
  }
  rows: SalesDrilldownRow[]
}

export function getSalesDrilldown(opts: KpiOpts) {
  return api<SalesDrilldown>(`/kpis/sales/drilldown?${kpiParams(opts)}`, {
    token: opts.token,
    tenantId: opts.tenantId,
  })
}

// ── Calls KPI Types ──

export interface CallsSummary {
  period: KpiPeriod
  received: { count: number }
  lost: { count: number }
  /** Inbound lost that do not resolve to a unique Employee. */
  lostWithoutEmployee: { count: number }
  totalInbound: { count: number }
  telemarketingOpenBudgets: { count: number }
  peakHour: { hour: string; totalInboundCount: number }
}

export interface CallsHourlyRow {
  hour: string
  receivedCount: number
  lostCount: number
  totalInboundCount: number
}

export interface CallsHourly {
  period: KpiPeriod
  rows: CallsHourlyRow[]
}

export interface CallsAgentRow {
  agentType: string
  agentKey: string
  agentLabel: string
  employeeName: string | null
  extensionNumber: string
  receivedCount: number
  lostCount: number
  totalInboundCount: number
}

export interface CallsAgentsRanking {
  period: KpiPeriod
  rows: CallsAgentRow[]
}

export interface CallsComparisonRow {
  hour: string
  receivedCount: number
  lostCount: number
  telemarketingBudgetCount: number
}

export interface CallsHourlyComparison {
  period: KpiPeriod
  rows: CallsComparisonRow[]
}

// ── KPI Refresh ──

export interface RefreshResult {
  clientId: string
  from: string
  to: string
  calculationRunId: string
  recordsRead: number
  snapshotsCreated: number
  breakdownsCreated: number
  availabilityEnabled: boolean
}

export function refreshBudgets(opts: KpiOpts) {
  return api<RefreshResult>(`/kpis/budgets/refresh?${kpiParams(opts)}`, {
    method: "POST",
    token: opts.token,
    tenantId: opts.tenantId,
  })
}

export function refreshSales(opts: KpiOpts) {
  return api<RefreshResult>(`/kpis/sales/refresh?${kpiParams(opts)}`, {
    method: "POST",
    token: opts.token,
    tenantId: opts.tenantId,
  })
}

export function refreshCalls(opts: Pick<KpiOpts, "token" | "tenantId" | "from" | "to">) {
  return api<RefreshResult>(`/kpis/calls/refresh?${kpiPeriodParams(opts)}`, {
    method: "POST",
    token: opts.token,
    tenantId: opts.tenantId,
  })
}

// ── Calls KPI Fetchers ──

export async function getCallsSummary(opts: KpiOpts) {
  const summary = await api<CallsSummary & { lostWithoutEmployee?: { count: number } }>(
    `/kpis/calls/summary?${kpiParams(opts)}`,
    {
      token: opts.token,
      tenantId: opts.tenantId,
    },
  )
  return {
    ...summary,
    lostWithoutEmployee: summary.lostWithoutEmployee ?? { count: 0 },
  }
}

export function getCallsHourly(opts: KpiOpts) {
  return api<CallsHourly>(`/kpis/calls/hourly?${kpiParams(opts)}`, {
    token: opts.token,
    tenantId: opts.tenantId,
  })
}

export function getCallsAgentsRanking(opts: KpiOpts) {
  const p = kpiParams(opts)
  p.set("registeredEmployeesOnly", String(opts.registeredEmployeesOnly ?? true))

  return api<CallsAgentsRanking>(`/kpis/calls/agents/ranking?${p}`, {
    token: opts.token,
    tenantId: opts.tenantId,
  })
}

export function getCallsHourlyComparison(opts: KpiOpts) {
  return api<CallsHourlyComparison>(`/kpis/calls/hourly/comparison?${kpiParams(opts)}`, {
    token: opts.token,
    tenantId: opts.tenantId,
  })
}

export type CallOutcome = "ANSWERED" | "UNANSWERED" | "UNCLASSIFIED"

export interface CallsDrilldownRow {
  id: string
  startedAt: string
  endedAt: string | null
  durationSeconds: string
  direction: string
  status: string
  outcome: CallOutcome
  callerNumber: string | null
  destinationNumber: string | null
  extensionUuid: string | null
  agentExtensionNumber: string | null
  isInboundToCompany: boolean
  isReceived: boolean
  isLost: boolean
  branchId: number | null
  branchName: string | null
  employeeId: number | null
  employeeName: string | null
}

export interface CallsDrilldown {
  period: KpiPeriod
  filters: Record<string, unknown>
  pagination: {
    page: number
    pageSize: number
    total: number
    totalPages: number
  }
  rows: CallsDrilldownRow[]
}

export interface CallsFilterOptions {
  period: KpiPeriod
  filters: { branchId?: number }
  statuses: string[]
  directions: string[]
}

export function getCallsDrilldown(opts: KpiOpts) {
  return api<CallsDrilldown>(`/kpis/calls/drilldown?${kpiParams(opts)}`, {
    token: opts.token,
    tenantId: opts.tenantId,
  })
}

export function getCallsFilterOptions(opts: KpiOpts) {
  return api<CallsFilterOptions>(
    `/kpis/calls/filter-options?${kpiParams(opts)}`,
    { token: opts.token, tenantId: opts.tenantId },
  )
}

// ── WhatsApp KPI Types ──

export interface WhatsAppSummary {
  period: KpiPeriod
  totalConversations: { count: number }
  receivedMessages: { count: number }
}

export interface WhatsAppAgentRow {
  agentKey: string
  agentLabel: string
  employeeId: string | null
  employeeName: string | null
  employeeChatId: string | null
  assignedUserName: string | null
  assignedUserEmail: string | null
  sessionsCount: number
}

export interface WhatsAppAgentsRanking {
  period: KpiPeriod
  rows: WhatsAppAgentRow[]
}

export interface WhatsAppSessionsHourlyRow {
  hour: string
  sessionsCount: number
}

export interface WhatsAppSessionsHourly {
  period: KpiPeriod
  rows: WhatsAppSessionsHourlyRow[]
}

export interface WhatsAppSessionsDailyRow {
  date: string
  sessionsCount: number
}

export interface WhatsAppSessionsDaily {
  period: KpiPeriod
  rows: WhatsAppSessionsDailyRow[]
}

export interface WhatsAppMessagesHourlyRow {
  hour: string
  receivedMessagesCount: number
}

export interface WhatsAppMessagesHourly {
  period: KpiPeriod
  rows: WhatsAppMessagesHourlyRow[]
}

export interface WhatsAppMessagesDailyRow {
  date: string
  receivedMessagesCount: number
}

export interface WhatsAppMessagesDaily {
  period: KpiPeriod
  rows: WhatsAppMessagesDailyRow[]
}

export interface WhatsAppTag {
  tagId: string
  tagName: string
  color: string
}

export interface WhatsAppTags {
  tags: WhatsAppTag[]
}

export interface WhatsAppTagsHourlyRow {
  hour: string
  sessionsCount: number
}

export interface WhatsAppTagsHourly {
  period: KpiPeriod
  tagId: string
  rows: WhatsAppTagsHourlyRow[]
}

export interface WhatsAppTagComparisonRow {
  hour: string
  tagSessionsCount: number
  openBudgetsCount: number
}

export interface WhatsAppTagComparison {
  period: KpiPeriod
  tagId: string
  rows: WhatsAppTagComparisonRow[]
}

// ── WhatsApp KPI Fetchers ──

export function getWhatsAppSummary(opts: KpiOpts) {
  return api<WhatsAppSummary>(`/kpis/whatsapp/summary?${kpiParams(opts)}`, {
    token: opts.token,
    tenantId: opts.tenantId,
  })
}

export function getWhatsAppAgentsRanking(opts: KpiOpts) {
  return api<WhatsAppAgentsRanking>(`/kpis/whatsapp/agents/ranking?${kpiParams(opts)}`, {
    token: opts.token,
    tenantId: opts.tenantId,
  })
}

export function getWhatsAppSessionsHourly(opts: KpiOpts) {
  return api<WhatsAppSessionsHourly>(`/kpis/whatsapp/sessions/hourly?${kpiParams(opts)}`, {
    token: opts.token,
    tenantId: opts.tenantId,
  })
}

export function getWhatsAppSessionsDaily(opts: KpiOpts) {
  return api<WhatsAppSessionsDaily>(`/kpis/whatsapp/sessions/daily?${kpiParams(opts)}`, {
    token: opts.token,
    tenantId: opts.tenantId,
  })
}

export function getWhatsAppMessagesHourly(opts: KpiOpts) {
  return api<WhatsAppMessagesHourly>(`/kpis/whatsapp/messages/hourly?${kpiParams(opts)}`, {
    token: opts.token,
    tenantId: opts.tenantId,
  })
}

export function getWhatsAppMessagesDaily(opts: KpiOpts) {
  return api<WhatsAppMessagesDaily>(`/kpis/whatsapp/messages/daily?${kpiParams(opts)}`, {
    token: opts.token,
    tenantId: opts.tenantId,
  })
}

export function getWhatsAppTags(opts: KpiOpts) {
  return api<WhatsAppTags>(`/kpis/whatsapp/tags?${kpiParams(opts)}`, {
    token: opts.token,
    tenantId: opts.tenantId,
  })
}

export function getWhatsAppTagsHourly(opts: KpiOpts & { tagId: string }) {
  const p = kpiParams(opts)
  p.set("tagId", opts.tagId)
  return api<WhatsAppTagsHourly>(`/kpis/whatsapp/tags/hourly?${p}`, {
    token: opts.token,
    tenantId: opts.tenantId,
  })
}

export function getWhatsAppTagComparison(opts: KpiOpts & { tagId: string }) {
  const p = kpiParams(opts)
  p.set("tagId", opts.tagId)
  return api<WhatsAppTagComparison>(`/kpis/whatsapp/tags/hourly/comparison?${p}`, {
    token: opts.token,
    tenantId: opts.tenantId,
  })
}
