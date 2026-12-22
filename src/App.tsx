import { useEffect } from 'react'
import { BrowserRouter, Routes, Route, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom'
import AdminLayout from './components/Layout/AdminLayout'
import Dashboard from './pages/Dashboard'
import Orders from './pages/Orders'
import Products from './pages/Products'
import Customers from './pages/Customers'
import Reports from './pages/Reports'
import Settings from './pages/Settings'
import Vouchers from './pages/Vouchers'
import Reviews from './pages/Reviews'
import MyOrders from './pages/storefront/MyOrders'
import Profile from './pages/storefront/Profile'
import StorefrontLayout from './storefront/StorefrontLayout'
import Home from './pages/storefront/Home'
import Catalog from './pages/storefront/Catalog'
import Prebuilt from './pages/storefront/Prebuilt'
import ProductDetail from './pages/storefront/ProductDetail'
import Builder from './pages/storefront/Builder'
import Cart from './pages/storefront/Cart'
import Checkout from './pages/storefront/Checkout'
import Auth from './pages/storefront/Auth'
import About from './pages/storefront/About'
import NotFound from './pages/storefront/NotFound'
import { authApi, UNAUTHORIZED_EVENT } from './lib/api'
import './styles/forms.css'

function RequireUserAuth() {
  const location = useLocation()
  if (!authApi.getToken()) {
    return <Navigate to="/masuk" state={{ from: location.pathname }} replace />
  }
  return <Outlet />
}

function RequireAdminAuth() {
  const location = useLocation()
  const token = authApi.getToken()
  const user = authApi.getUser()
  if (!token || user?.role !== 'admin') {
    return <Navigate to="/masuk" state={{ from: location.pathname }} replace />
  }
  return <Outlet />
}

function SessionWatcher() {
  const navigate = useNavigate()
  const location = useLocation()

  useEffect(() => {
    function handleUnauthorized() {
      if (location.pathname === '/masuk' || location.pathname === '/daftar') return
      const from = `${location.pathname}${location.search}`
      navigate('/masuk', { state: { from }, replace: true })
    }

    window.addEventListener(UNAUTHORIZED_EVENT, handleUnauthorized)
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, handleUnauthorized)
  }, [location.pathname, location.search, navigate])

  return null
}

function App() {
  return (
    <BrowserRouter>
      <SessionWatcher />
      <Routes>
        <Route element={<StorefrontLayout />}>
          <Route path="/" element={<Home />} />
          <Route path="/katalog" element={<Catalog />} />
          <Route path="/rakit-pc" element={<Builder />} />
          <Route path="/prebuilt-pc" element={<Prebuilt />} />
          <Route path="/prebuilt-pc/:slug" element={<ProductDetail />} />
          <Route path="/produk/:slug" element={<ProductDetail />} />
          <Route element={<RequireUserAuth />}>
            <Route path="/keranjang" element={<Cart />} />
          </Route>
          <Route path="/checkout" element={<Checkout />} />
          <Route path="/pesanan-saya" element={<MyOrders />} />
          <Route path="/profil" element={<Profile />} />
          <Route path="/masuk" element={<Auth />} />
          <Route path="/daftar" element={<Auth />} />
          <Route path="/tentang" element={<About />} />
          <Route path="*" element={<NotFound />} />
        </Route>
        <Route element={<RequireAdminAuth />}>
          <Route path="/admin" element={<Navigate to="/dashboard" replace />} />
          <Route element={<AdminLayout />}>
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/pesanan" element={<Orders />} />
            <Route path="/produk" element={<Products />} />
            <Route path="/pelanggan" element={<Customers />} />
            <Route path="/laporan" element={<Reports />} />
            <Route path="/voucher" element={<Vouchers />} />
            <Route path="/ulasan" element={<Reviews />} />
            <Route path="/pengaturan" element={<Settings />} />
          </Route>
        </Route>
      </Routes>
    </BrowserRouter>
  )
}

export default App
