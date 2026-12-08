// ============================================================
// RigCraft — REST API Client (Laravel + MongoDB Decoupled Backend)
// Based on SRS §3.3 Spesifikasi Endpoint RESTful API
// ============================================================

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000/api/v1'
const TOKEN_KEY = 'rigcraft_token'
const USER_KEY = 'rigcraft_user'
const AUTH_FLAG_KEY = 'rigcraft-auth'

export const UNAUTHORIZED_EVENT = 'rigcraft:unauthorized'

export class ApiError extends Error {
  status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

function writeStorage(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value)
  } catch {
    // Storage can be unavailable in restricted browser modes.
  }
}

function removeStorage(key: string) {
  try {
    window.localStorage.removeItem(key)
  } catch {
    // Ignore storage failures.
  }
}

export function clearSession() {
  removeStorage(TOKEN_KEY)
  removeStorage(USER_KEY)
  removeStorage(AUTH_FLAG_KEY)
}

function decodeTokenPayload(token: string): Record<string, any> | null {
  try {
    const part = token.split('.')[1]
    if (!part) return null
    const normalized = part.replace(/-/g, '+').replace(/_/g, '/')
    const padded = normalized.padEnd(normalized.length + (4 - (normalized.length % 4)) % 4, '=')
    return JSON.parse(atob(padded))
  } catch {
    return null
  }
}

function isTokenExpired(token: string) {
  const payload = decodeTokenPayload(token)
  if (!payload || typeof payload.exp !== 'number') return false
  return payload.exp * 1000 <= Date.now()
}

function getAuthHeader(): Record<string, string> {
  const token = authApi.getToken()
  return token ? { Authorization: `Bearer ${token}` } : {}
}

async function request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const url = `${API_BASE_URL}${endpoint}`
  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    ...getAuthHeader(),
    ...(options.headers || {}),
  }

  const response = await fetch(url, { ...options, headers })
  const data = await response.json().catch(() => ({}))

  if (!response.ok) {
    if (response.status === 401) {
      const isAuthCall = endpoint.startsWith('/auth/login') || endpoint.startsWith('/auth/register') || endpoint.startsWith('/auth/logout')
      if (!isAuthCall) {
        clearSession()
        window.dispatchEvent(new Event(UNAUTHORIZED_EVENT))
      }
    }
    throw new ApiError(data.message || `Request failed with status ${response.status}`, response.status)
  }

  return data
}

// -------------------------------------------------------------
// Authentication (FR-001)
// -------------------------------------------------------------
export const authApi = {
  async register(name: string, email: string, password: string) {
    const res = await request<{ success: boolean; data: { token: string; user: any } }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ name, email, password }),
    })
    if (res.data?.token) {
      writeStorage(TOKEN_KEY, res.data.token)
      writeStorage(USER_KEY, JSON.stringify(res.data.user))
    }
    return res.data
  },

  async login(email: string, password: string) {
    const res = await request<{ success: boolean; data: { token: string; user: any } }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    })
    if (res.data?.token) {
      writeStorage(TOKEN_KEY, res.data.token)
      writeStorage(USER_KEY, JSON.stringify(res.data.user))
    }
    return res.data
  },

  async me() {
    return request<{ success: boolean; data: any }>('/auth/me')
  },

  logout() {
    request('/auth/logout', { method: 'POST' }).catch(() => {})
    clearSession()
  },

  getToken(): string | null {
    const token = readStorage(TOKEN_KEY)
    if (!token) return null
    if (isTokenExpired(token)) {
      clearSession()
      return null
    }
    return token
  },

  getUser(): any | null {
    const raw = readStorage(USER_KEY)
    if (!raw) return null
    try {
      const parsed = JSON.parse(raw)
      return parsed && typeof parsed === 'object' ? parsed : null
    } catch {
      removeStorage(USER_KEY)
      return null
    }
  },
}

// -------------------------------------------------------------
// Products Catalog & Details (FR-002, FR-003, FR-005)
// -------------------------------------------------------------
export interface ProductQuery {
  q?: string
  search?: string
  category?: string
  type?: string
  brand?: string
  min_price?: number
  max_price?: number
  socket?: string
  ramType?: string
  sort?: string
  page?: number
  per_page?: number
  limit?: number
}

export interface ProductListMeta {
  total: number
  page: number
  per_page: number
  total_pages: number
}

export const productsApi = {
  async getAll(params: ProductQuery = {}) {
    const query = new URLSearchParams()
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== '') query.append(k, String(v))
    })
    const qs = query.toString() ? `?${query.toString()}` : ''
    return request<{
      success: boolean
      count: number
      data: any[]
      meta?: ProductListMeta
    }>(`/products${qs}`)
  },

  async getAllProducts(params: Omit<ProductQuery, 'page' | 'per_page' | 'limit'> = {}) {
    const perPage = 100
    const sort = params.sort || 'price_asc'
    const collected: any[] = []
    const query = { ...params, sort, per_page: perPage }

    const first = await productsApi.getAll({ ...query, page: 1 })
    collected.push(...(Array.isArray(first.data) ? first.data : []))

    if (first.meta && Number.isFinite(Number(first.meta.total_pages))) {
      const totalPages = Math.min(100, Math.max(0, Number(first.meta.total_pages)))
      if (totalPages > 1) {
        const rest = await Promise.all(
          Array.from({ length: totalPages - 1 }, (_, index) =>
            productsApi.getAll({ ...query, page: index + 2 }),
          ),
        )
        rest.forEach((res) => collected.push(...(Array.isArray(res.data) ? res.data : [])))
      }
    } else if (collected.length >= perPage) {
      let page = 2
      while (page <= 100) {
        const res = await productsApi.getAll({ ...query, page })
        const batch = Array.isArray(res.data) ? res.data : []
        collected.push(...batch)
        if (batch.length < perPage) break
        page += 1
      }
    }

    const seen = new Set<string>()
    return collected.filter((item) => {
      const id = String(item?._id ?? item?.id ?? '')
      if (!id) return true
      if (seen.has(id)) return false
      seen.add(id)
      return true
    })
  },

  async getById(id: string) {
    return request<{ success: boolean; data: any }>(`/products/${id}`)
  },
}

// -------------------------------------------------------------
// PC Builder Simulation & Rule-Based Validation (FR-004)
// -------------------------------------------------------------
export interface BuilderIssue {
  rule: string
  message: string
}

export interface BuilderResult {
  compatible: boolean
  issues: BuilderIssue[]
  warnings: string[]
  estimatedWattage: number
  recommendedPsuWattage: number
  checks: Record<string, boolean>
}

export const builderApi = {
  async validate(selection: Partial<Record<'processor' | 'motherboard' | 'ram' | 'gpu' | 'psu', string>>): Promise<BuilderResult> {
    const res = await request<any>('/builder/validate', {
      method: 'POST',
      body: JSON.stringify(selection),
    })
    const d = res?.data ?? res
    return {
      compatible: Boolean(d.compatible ?? d.is_compatible),
      issues: Array.isArray(d.issues)
        ? d.issues.map((issue: any) =>
            typeof issue === 'string'
              ? { rule: '', message: issue }
              : { rule: String(issue.rule ?? ''), message: String(issue.message ?? '') },
          )
        : [],
      warnings: Array.isArray(d.warnings) ? d.warnings.map(String) : [],
      estimatedWattage: Number(d.estimatedWattage ?? d.estimated_wattage ?? 0),
      recommendedPsuWattage: Number(d.recommendedPsuWattage ?? d.recommended_psu_wattage ?? 0),
      checks: d.checks ?? {},
    }
  },
}

// -------------------------------------------------------------
// Vouchers & Discounts
// -------------------------------------------------------------
export const voucherApi = {
  async validate(code: string, subtotal: number) {
    return request<{
      success: boolean
      message: string
      data: {
        code: string
        discountPercentage: number
        discountAmount: number
      }
    }>('/vouchers/validate', {
      method: 'POST',
      body: JSON.stringify({ code, subtotal }),
    })
  },
}

// -------------------------------------------------------------
// Shopping Cart (FR-006)
// -------------------------------------------------------------
export const cartApi = {
  async get() {
    return request<{ success: boolean; data: { items: any[]; total: number; itemCount: number } }>('/cart')
  },

  async add(productId: string, quantity = 1, selectedSpecs = {}) {
    return request<{ success: boolean; message: string }>('/cart', {
      method: 'POST',
      body: JSON.stringify({ productId, quantity, selectedSpecs }),
    })
  },

  async remove(productId: string) {
    return request<{ success: boolean; message: string }>(`/cart/${productId}`, {
      method: 'DELETE',
    })
  },

  async update(productId: string, quantity: number) {
    return request<{ success: boolean; message: string }>(`/cart/${productId}`, {
      method: 'PUT',
      body: JSON.stringify({ quantity }),
    })
  },

  async clear() {
    return request<{ success: boolean; message: string }>('/cart', {
      method: 'DELETE',
    })
  },
}

// -------------------------------------------------------------
// Orders & Checkout (FR-006)
// -------------------------------------------------------------
export const ordersApi = {
  async checkout(orderData: {
    items: Array<{ productId: string; quantity: number; price?: number; name?: string }>
    shippingDetails: { courier: string; address: string }
    paymentMethod?: string
    voucherCode?: string
    customerName?: string
    customerEmail?: string
  }) {
    return request<{ success: boolean; message: string; data: any }>('/orders', {
      method: 'POST',
      body: JSON.stringify(orderData),
    })
  },

  async getMyOrders() {
    return request<{ success: boolean; data: any[] }>('/orders')
  },

  async cancelOrder(id: string) {
    return request<{ success: boolean; message: string; data: any }>(`/orders/${id}/cancel`, {
      method: 'PUT',
    })
  },
}

// -------------------------------------------------------------
// Reviews (FR-007)
// -------------------------------------------------------------
export const reviewsApi = {
  async list(productId?: string) {
    const qs = productId ? `?productId=${encodeURIComponent(productId)}` : ''
    return request<{ success: boolean; count: number; data: any[] }>(`/reviews${qs}`)
  },

  async submit(productId: string, rating: number, comment: string) {
    return request<{ success: boolean; message: string; data: any }>('/reviews', {
      method: 'POST',
      body: JSON.stringify({ productId, rating, comment }),
    })
  },
}

// -------------------------------------------------------------
// Admin Dashboard & Management (FR-002, FR-007)
// -------------------------------------------------------------
export const adminApi = {
  async getStats() {
    return request<{ success: boolean; data: any }>('/admin/stats')
  },

  async getProducts() {
    return request<{ success: boolean; data: any[] }>('/admin/products')
  },

  async createProduct(product: any) {
    return request<{ success: boolean; message: string; data: any }>('/admin/products', {
      method: 'POST',
      body: JSON.stringify(product),
    })
  },

  async updateProduct(id: string, product: any) {
    return request<{ success: boolean; message: string; data: any }>(`/admin/products/${id}`, {
      method: 'PUT',
      body: JSON.stringify(product),
    })
  },

  async deleteProduct(id: string) {
    return request<{ success: boolean; message: string }>(`/admin/products/${id}`, {
      method: 'DELETE',
    })
  },

  async getOrders(status?: string) {
    const qs = status ? `?status=${encodeURIComponent(status)}` : ''
    return request<{ success: boolean; count?: number; data: any[] }>(`/admin/orders${qs}`)
  },

  async updateOrderStatus(id: string, status: string) {
    return request<{ success: boolean; message: string; data: any }>(`/admin/orders/${id}`, {
      method: 'PUT',
      body: JSON.stringify({ status }),
    })
  },

  async getReviews(productId?: string) {
    const qs = productId ? `?productId=${encodeURIComponent(productId)}` : ''
    return request<{ success: boolean; count: number; data: any[] }>(`/admin/reviews${qs}`)
  },

  async getVouchers() {
    return request<{ success: boolean; count: number; data: any[] }>('/admin/vouchers')
  },

  async createVoucher(voucher: any) {
    return request<{ success: boolean; message: string; data: any }>('/admin/vouchers', {
      method: 'POST',
      body: JSON.stringify(voucher),
    })
  },

  async updateVoucher(id: string, voucher: any) {
    return request<{ success: boolean; message: string; data: any }>(`/admin/vouchers/${id}`, {
      method: 'PUT',
      body: JSON.stringify(voucher),
    })
  },

  async deleteVoucher(id: string) {
    return request<{ success: boolean; message: string }>(`/admin/vouchers/${id}`, {
      method: 'DELETE',
    })
  },
}