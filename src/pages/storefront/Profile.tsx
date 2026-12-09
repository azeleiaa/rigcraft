import { Link, useNavigate } from 'react-router-dom'
import { authApi } from '../../lib/api'
import { StoreBreadcrumb, StoreIcon } from '../../storefront/StorefrontUI'

// Halaman ini sengaja read-only (brief butir 11):
// edit profil & lupa password butuh endpoint backend yang belum ada:
//   PUT /auth/profile, POST /auth/forgot-password, POST /auth/reset-password.
// Jangan implementasikan reset password di frontend (mis. ubah localStorage) —
// itu pura-pura aman padahal tidak.

export default function Profile() {
  const navigate = useNavigate()
  const token = authApi.getToken()
  const user: any = token ? authApi.getUser() : null

  function logout() {
    authApi.logout()
    navigate('/')
  }

  if (!user) {
    return (
      <div className="sf-container sf-flow-page">
        <StoreBreadcrumb items={[{ label: 'Beranda', to: '/' }, { label: 'Profil Saya' }]} />
        <div className="sf-empty-cart">
          <h2>Kamu belum masuk</h2>
          <p>Masuk dulu untuk melihat profil akunmu.</p>
          <Link className="sf-button" to="/masuk">Masuk</Link>
        </div>
      </div>
    )
  }

  return (
    <div className="sf-container sf-flow-page">
      <StoreBreadcrumb items={[{ label: 'Beranda', to: '/' }, { label: 'Profil Saya' }]} />
      <div className="sf-flow-heading">
        <div><span className="sf-eyebrow">AKUN SAYA</span><h1>Profil Saya</h1></div>
      </div>

      <div className="sf-checkout-layout">
        <div className="sf-checkout-forms">
          <section className="sf-form-panel">
            <div className="sf-form-panel-heading"><h2>Informasi akun</h2><span>01</span></div>
            <div className="sf-checkout-fields">
              <label>Nama<input value={String(user.name ?? '')} readOnly /></label>
              <label>Email<input type="email" value={String(user.email ?? '')} readOnly /></label>
            </div>
          </section>

          <section className="sf-form-panel">
            <div className="sf-form-panel-heading"><h2>Edit profil</h2><span>02</span></div>
            <div className="sf-checkout-fields">
              <label>Nama<input disabled placeholder="Segera hadir" /></label>
              <label>Nomor telepon<input disabled placeholder="Segera hadir" /></label>
            </div>
            <p className="sf-cart-note">Form edit segera hadir — menunggu endpoint backend.</p>
          </section>
        </div>

        <aside className="sf-order-summary">
          <h2>Pintasan</h2>
          <p>
            <span>Riwayat pesanan</span>
            <Link className="sf-text-link" to="/pesanan-saya">Pesanan Saya <StoreIcon name="arrow" /></Link>
          </p>
          <div className="sf-summary-divider" />
          <button className="sf-button sf-summary-button" type="button" onClick={logout}>Keluar</button>
        </aside>
      </div>
    </div>
  )
}
