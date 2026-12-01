// ============================================================
// RigCraft — REST API Client (Laravel + MongoDB Decoupled Backend)
// Based on SRS §3.3 Spesifikasi Endpoint RESTful API
// ============================================================

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000/api/v1'

function getAuthHeader(): Record<string, string> {
  const token = localStorage.getItem('rigcraft_token')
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
    throw new Error(errorMessage(data, response.status))
  }

  return data
}

function errorMessage(data: any, status: number): string {
  if (typeof data?.message === 'string' && data.message) return data.message
  // Laravel validation: { success: false, errors: { email: [...], password: [...] } }
  const errs = data?.errors
  if (errs && typeof errs === 'object') {
    const msgs = Object.values(errs).flat().map(String).filter(Boolean)
    if (msgs.length) return msgs.join(' ')
  }
  return `Request failed with status ${status}`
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
      localStorage.setItem('rigcraft_token', res.data.token)
      localStorage.setItem('rigcraft_user', JSON.stringify(res.data.user))
    }
    return res.data
  },

  async login(email: string, password: string) {
    const res = await request<{ success: boolean; data: { token: string; user: any } }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    })
    if (res.data?.token) {
      localStorage.setItem('rigcraft_token', res.data.token)
      localStorage.setItem('rigcraft_user', JSON.stringify(res.data.user))
    }
    return res.data
  },

  async me() {
    return request<{ success: boolean; data: any }>('/auth/me')
  },

  logout() {
    request('/auth/logout', { method: 'POST' }).catch(() => {})
    localStorage.removeItem('rigcraft_token')
    localStorage.removeItem('rigcraft_user')
  },

  getToken(): string | null {
    return localStorage.getItem('rigcraft_token')
  },

  getUser(): any | null {
    const raw = localStorage.getItem('rigcraft_user')
    return raw ? JSON.parse(raw) : null
  },
}

// -------------------------------------------------------------
// Products Catalog & Details (FR-002, FR-003, FR-005)
// -------------------------------------------------------------
export interface ProductQueryParams {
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

export const productsApi = {
  async getAll(params: ProductQueryParams = {}) {
    const query = new URLSearchParams()
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== '') query.append(k, String(v))
    })
    const qs = query.toString() ? `?${query.toString()}` : ''
    return request<{
      success: boolean
      count: number
      data: any[]
      meta?: { total: number; page: number; per_page: number; total_pages: number }
    }>(`/products${qs}`)
  },

  async getAllPages(params: Omit<ProductQueryParams, 'page'> = {}) {
    const perPage = params.per_page ?? 100
    const first = await productsApi.getAll({ ...params, page: 1, per_page: perPage })
    const totalPages = Math.max(1, Number(first.meta?.total_pages ?? 1))
    if (totalPages <= 1) return first

    const pages = [first]
    const concurrency = 5
    for (let start = 2; start <= totalPages; start += concurrency) {
      const end = Math.min(totalPages, start + concurrency - 1)
      const batch = await Promise.all(
        Array.from({ length: end - start + 1 }, (_, i) =>
          productsApi.getAll({ ...params, page: start + i, per_page: perPage }),
        ),
      )
      pages.push(...batch)
    }

    const seen = new Set<string>()
    const data: any[] = []
    for (const pageRes of pages) {
      for (const item of pageRes.data ?? []) {
        const id = String(item._id ?? item.id ?? '')
        if (id && seen.has(id)) continue
        if (id) seen.add(id)
        data.push(item)
      }
    }

    return { ...first, count: data.length, data }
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

  async snapToken(id: string) {
    return request<{ success: boolean; message?: string; data: any }>(`/orders/${id}/snap-token`, {
      method: 'POST',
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

  async getUsers(params: { q?: string; role?: string } = {}) {
    const query = new URLSearchParams()
    if (params.q) query.append('q', params.q)
    if (params.role) query.append('role', params.role)
    const qs = query.toString() ? `?${query.toString()}` : ''
    return request<{ success: boolean; count?: number; data: any[] }>(`/admin/users${qs}`)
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