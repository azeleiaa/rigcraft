import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { UNAUTHORIZED_EVENT, authApi, cartApi, voucherApi } from '../lib/api'
import { useStoreSettings } from '../lib/useStoreSettings'
import type { StoreProduct } from './data'
import './storefront.css'

export type CartProduct = StoreProduct & { type?: string; stock?: number }

export interface CartItem {
  product: CartProduct
  quantity: number
}

export interface AppliedVoucher {
  code: string
  discount: number
}

interface StoreContextValue {
  items: CartItem[]
  count: number
  subtotal: number
  voucher: AppliedVoucher | null
  addToCart: (product: StoreProduct, quantity?: number) => void
  setQuantity: (slug: string, quantity: number) => void
  removeFromCart: (slug: string) => void
  clearCart: () => void
  applyVoucher: (code: string) => Promise<string>
  removeVoucher: () => void
}

const StoreContext = createContext<StoreContextValue | null>(null)

// Kunci baru: membuang keranjang lama yang belum menyimpan stok produk
const CART_KEY = 'rigcraft-store-cart-v4'

function stockLimit(product: StoreProduct): number | null {
  const rawStock = (product as CartProduct).stock
  if (rawStock === undefined || rawStock === null) return null
  const stock = Number(rawStock)
  return Number.isFinite(stock) ? Math.max(0, stock) : null
}

// Hanya produk dari database yang bisa dipesan lewat API. Produk dari API
// ditandai `orderable`; ID bisa ObjectId 24 hex maupun slug stabil (prebuilt).
export function isOrderable(product: StoreProduct) {
  if (product.orderable === true) return true
  if (product.orderable === false) return false
  return /^[a-f\d]{24}$/i.test(product.slug)
}

function loadCart(): CartItem[] {
  try {
    window.localStorage.removeItem('rigcraft-store-cart')
    window.localStorage.removeItem('rigcraft-store-cart-v2')
    const saved = window.localStorage.getItem(CART_KEY)
    const parsed = saved ? JSON.parse(saved) : []
    if (!Array.isArray(parsed)) return []
    return (parsed as CartItem[])
      .filter((item) => item?.product?.slug && item.quantity > 0)
      .map((item) => {
        const limit = stockLimit(item.product)
        return { ...item, quantity: limit === null ? item.quantity : Math.min(item.quantity, limit) }
      })
      .filter((item) => item.quantity > 0)
  } catch {
    return []
  }
}

// Simpan field yang dibutuhkan saja agar localStorage tidak membengkak
function toCartProduct(product: StoreProduct): CartProduct {
  return {
    slug: product.slug,
    name: product.name,
    category: product.category,
    price: product.price,
    description: product.description,
    image: product.image,
    status: product.status,
    type: (product as { type?: string }).type,
    stock: (product as { stock?: number }).stock,
    orderable: product.orderable,
  }
}

// Ubah item dari GET /cart (backend) menjadi bentuk CartItem frontend.
function fromServerCartItem(item: any): CartItem | null {
  const slug = String(item?.productId ?? item?._id ?? '')
  if (!slug) return null
  const product: CartProduct = {
    slug,
    name: String(item?.name ?? ''),
    category: String(item?.category ?? ''),
    price: Number(item?.price ?? 0),
    description: '',
    image: String(item?.image_url ?? item?.image ?? ''),
    status: 'Tersedia',
    type: item?.type ? String(item.type) : undefined,
    stock: item?.stock !== undefined && item?.stock !== null ? Number(item.stock) : undefined,
    orderable: true,
  }
  return { product, quantity: Number(item?.quantity ?? 1) }
}

function discountFrom(data: { discountPercentage?: number; discountAmount?: number }, subtotal: number) {
  const amount = Number(data.discountAmount ?? 0)
  if (amount > 0) return Math.min(amount, subtotal)
  const percentage = Number(data.discountPercentage ?? 0)
  return Math.min(Math.round((subtotal * percentage) / 100), subtotal)
}

export function useStoreCart() {
  const context = useContext(StoreContext)
  if (!context) throw new Error('useStoreCart must be used inside StorefrontLayout')
  return context
}

function BrandMark() {
  return <span className="sf-brand-mark">R</span>
}

function StoreHeader() {
  const [menuOpen, setMenuOpen] = useState(false)
  const [, setTick] = useState(0)
  const location = useLocation()
  const navigate = useNavigate()
  const { count, clearCart } = useStoreCart()
  useEffect(() => setMenuOpen(false), [location.pathname])

  // Dibaca setiap render; header ikut render ulang saat rute berubah
  const user: any = authApi.getToken() ? authApi.getUser() : null

  function logout() {
    // Logout dulu supaya token hilang, lalu bersihkan tampilan lokal saja.
    // Cart di backend tetap disimpan agar muncul lagi saat login berikutnya.
    authApi.logout()
    clearCart()
    window.localStorage.removeItem('rigcraft-auth')
    try { window.localStorage.removeItem(CART_KEY) } catch { /* abaikan */ }
    setMenuOpen(false)
    setTick((value) => value + 1)
    navigate('/')
  }

  const links = [
    { to: '/', label: 'Beranda', end: true },
    { to: '/katalog', label: 'Katalog' },
    { to: '/rakit-pc', label: 'Rakit PC' },
    { to: '/prebuilt-pc', label: 'Prebuilt PC' },
    { to: '/pesanan-saya', label: 'Pesanan Saya' },
    { to: '/tentang', label: 'Tentang Kami' },
  ]

  return (
    <header className="sf-header">
      <div className="sf-header-inner">
        <Link className="sf-brand" to="/" aria-label="RigCraft beranda"><BrandMark /><span>Rig<span>Craft</span></span></Link>
        <button className={`sf-menu-toggle ${menuOpen ? 'is-open' : ''}`} type="button" aria-label={menuOpen ? 'Tutup navigasi' : 'Buka navigasi'} aria-expanded={menuOpen} onClick={() => setMenuOpen((open) => !open)}><span /><span /></button>
        <nav className={`sf-nav ${menuOpen ? 'is-open' : ''}`} aria-label="Navigasi utama">
          {links.map((link) => <NavLink key={link.to} to={link.to} end={link.end} className={({ isActive }) => `sf-nav-link ${isActive ? 'is-active' : ''}`}>{link.label}</NavLink>)}
        </nav>
        <div className="sf-header-actions">
          {user ? (
            <>
              {user.role === 'admin' && <Link className="sf-sign-in" to="/dashboard">Dashboard</Link>}
              <Link className="sf-sign-in" to="/profil" title={user.email}>Halo, {String(user.name ?? 'Pengguna').split(' ')[0]}</Link>
              <button className="sf-sign-in" type="button" onClick={logout}>Keluar</button>
            </>
          ) : (
            <>
              <Link className="sf-sign-in" to="/masuk">Masuk</Link>
              <Link className="sf-button sf-button-small" to="/daftar">Daftar</Link>
            </>
          )}
          <Link className="sf-cart-link" to={user ? '/keranjang' : '/masuk'} state={user ? undefined : { from: '/keranjang' }} aria-label="Keranjang belanja"><svg viewBox="0 0 24 24"><path d="M3 4h2l2.2 11.2a2 2 0 0 0 2 1.6h8.3a2 2 0 0 0 2-1.6L21 8H6" /><circle cx="10" cy="21" r="1" /><circle cx="18" cy="21" r="1" /></svg><span>Keranjang</span>{user && count > 0 && <span className="sf-cart-badge" aria-label={`${count} item`}>{count > 99 ? '99+' : count}</span>}</Link>
        </div>
      </div>
    </header>
  )
}

function StoreFooter() {
  const settings = useStoreSettings()
  const brandName = settings.name.trim() || 'RigCraft'
  const email = settings.email.trim()
  const phone = settings.phone.trim()
  const address = settings.address.trim()
  const socialLinks = [
    { label: 'Instagram', short: 'ig', href: settings.instagram.trim() },
    { label: 'YouTube', short: 'yt', href: settings.youtube.trim() },
    { label: 'X', short: 'x', href: settings.x.trim() },
  ].filter((link) => link.href)

  return (
    <footer className="sf-footer">
      <div className="sf-footer-main">
        <div className="sf-footer-brand"><Link className="sf-brand" to="/"><BrandMark /><span>{brandName.endsWith('Craft') ? <>{brandName.slice(0, -5)}<span>Craft</span></> : brandName}</span></Link><p>{settings.tagline}</p>{socialLinks.length > 0 && <div className="sf-social-links">{socialLinks.map((link) => <a href={link.href} target="_blank" rel="noreferrer" aria-label={link.label} key={link.label}>{link.short}</a>)}</div>}</div>
        <div className="sf-footer-column"><h2>Hubungi Kami</h2><p>{address}</p>{phone && <a href={`tel:${phone.replace(/[^\d+]/g, '')}`}>{phone}</a>}{email && <a href={`mailto:${email}`}>{email}</a>}</div>
        <div className="sf-footer-column"><h2>Metode Pembayaran</h2><div className="sf-payment-tags">{settings.paymentMethods.map((item) => <span key={item}>{item}</span>)}</div><h2 className="sf-footer-subheading">Pengiriman</h2><div className="sf-payment-tags">{settings.shippingCouriers.map((item) => <span key={item}>{item}</span>)}</div></div>
      </div>
      <div className="sf-footer-bottom"><span>© {new Date().getFullYear()} {brandName} Indonesia. Hak Cipta Dilindungi.</span><div><Link to="/tentang">Terms of Service</Link><Link to="/tentang">Privacy Policy</Link><Link to="/tentang">Warranty Guide</Link></div></div>
    </footer>
  )
}

export default function StorefrontLayout() {
  const [items, setItems] = useState<CartItem[]>(() => {
    // Tamu (belum login) tidak boleh membawa keranjang lama dari sesi sebelumnya.
    if (!authApi.getToken()) {
      try { window.localStorage.removeItem(CART_KEY) } catch { /* abaikan */ }
      return []
    }
    return loadCart()
  })
  const [voucher, setVoucher] = useState<AppliedVoucher | null>(null)
  const subtotal = items.reduce((total, item) => total + item.product.price * item.quantity, 0)
  const location = useLocation()
  const [authToken, setAuthToken] = useState<string | null>(() => authApi.getToken())

  async function restoreServerCart() {
    if (!authApi.getToken()) return
    try {
      const res = await cartApi.get()
      const serverItems = Array.isArray(res.data?.items) ? res.data.items : []
      const mapped = serverItems
        .map(fromServerCartItem)
        .filter((item): item is CartItem => Boolean(item))
      setItems(mapped)
    } catch {
      // Gagal ambil cart server: biarkan cache lokal tetap tampil.
    }
  }

  useEffect(() => {
    window.localStorage.setItem(CART_KEY, JSON.stringify(items))
  }, [items])

  // Saat halaman dibuka dalam keadaan sudah login, ambil cart dari backend.
  useEffect(() => {
    if (authApi.getToken()) void restoreServerCart()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Login / logout / sesi berakhir: sesuaikan cart dengan status login terbaru.
  useEffect(() => {
    const token = authApi.getToken()
    if (token === authToken) return
    setAuthToken(token)
    if (token) {
      // Kalau tamu sempat menambah barang lalu login, gabungkan dulu ke cart server.
      const guestItems = items.filter((item) => isOrderable(item.product))
      if (guestItems.length > 0) {
        void (async () => {
          await Promise.all(
            guestItems.map((item) => cartApi.add(item.product.slug, item.quantity).catch(() => {})),
          )
          await restoreServerCart()
        })()
      } else {
        void restoreServerCart()
      }
    } else {
      setItems([])
      try { window.localStorage.removeItem(CART_KEY) } catch { /* abaikan */ }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.key, authToken])

  // Sesi habis / token tidak valid: kosongkan keranjang agar tidak nyangkut sebagai tamu.
  useEffect(() => {
    function clearWhenLoggedOut() {
      if (!authApi.getToken()) {
        setItems([])
        try { window.localStorage.removeItem(CART_KEY) } catch { /* abaikan */ }
      }
    }
    window.addEventListener(UNAUTHORIZED_EVENT, clearWhenLoggedOut)
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, clearWhenLoggedOut)
  }, [])

  // Subtotal berubah: cek ulang voucher ke server (syarat minimal belanja bisa tidak terpenuhi lagi)
  useEffect(() => {
    if (!voucher) return
    if (subtotal <= 0) {
      setVoucher(null)
      return
    }
    let cancelled = false
    voucherApi
      .validate(voucher.code, subtotal)
      .then((res) => {
        if (!cancelled) setVoucher({ code: res.data.code, discount: discountFrom(res.data, subtotal) })
      })
      .catch(() => {
        if (!cancelled) setVoucher(null)
      })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subtotal])

  function addToCart(product: StoreProduct, quantity = 1) {
    const limit = stockLimit(product)
    if (limit === 0) return
    setItems((current) => {
      const existing = current.find((item) => item.product.slug === product.slug)
      if (existing) {
        return current.map((item) => {
          if (item.product.slug !== product.slug) return item
          const nextQuantity = item.quantity + Math.max(1, quantity)
          return {
            ...item,
            product: { ...item.product, stock: (product as CartProduct).stock ?? item.product.stock },
            quantity: limit === null ? nextQuantity : Math.min(nextQuantity, limit),
          }
        })
      }
      return [...current, {
        product: toCartProduct(product),
        quantity: limit === null ? Math.max(1, quantity) : Math.min(Math.max(1, quantity), limit),
      }]
    })
    // Sync ke backend kalau produk asli dari database (butuh login)
    if (isOrderable(product) && authApi.getToken()) {
      void cartApi.add(product.slug, quantity).catch(() => {})
    }
  }

  function setQuantity(slug: string, quantity: number) {
    if (quantity < 1) return
    const target = items.find((item) => item.product.slug === slug)
    setItems((current) => current.map((item) => item.product.slug === slug ? { ...item, quantity } : item))
    if (target && isOrderable(target.product) && authApi.getToken()) {
      void cartApi.update(slug, quantity).catch(() => {})
    }
  }

  function removeFromCart(slug: string) {
    const target = items.find((item) => item.product.slug === slug)
    setItems((current) => current.filter((item) => item.product.slug !== slug))
    if (target && isOrderable(target.product) && authApi.getToken()) {
      void cartApi.remove(slug).catch(() => {})
    }
  }

  async function applyVoucher(code: string) {
    if (subtotal <= 0) throw new Error('Keranjang masih kosong.')
    try {
      const res = await voucherApi.validate(code.trim().toUpperCase(), subtotal)
      setVoucher({ code: res.data.code, discount: discountFrom(res.data, subtotal) })
      return res.message || 'Voucher berhasil diterapkan.'
    } catch (error) {
      setVoucher(null)
      throw error
    }
  }

  const value: StoreContextValue = {
    items,
    count: items.reduce((total, item) => total + item.quantity, 0),
    subtotal,
    voucher,
    addToCart,
    setQuantity,
    removeFromCart,
    clearCart: () => {
      setItems([])
      setVoucher(null)
      if (authApi.getToken()) void cartApi.clear().catch(() => {})
    },
    applyVoucher,
    removeVoucher: () => setVoucher(null),
  }

  return (
    <StoreContext.Provider value={value}>
      <div className="storefront">
        <StoreHeader />
        <main className="sf-main"><Outlet /></main>
        <StoreFooter />
      </div>
    </StoreContext.Provider>
  )
}

export function StoreButton({ children, onClick, type = 'button', variant = 'primary', className = '' }: { children: ReactNode; onClick?: () => void; type?: 'button' | 'submit'; variant?: 'primary' | 'outline'; className?: string }) {
  return <button className={`sf-button sf-button-${variant} ${className}`} onClick={onClick} type={type}>{children}</button>
}