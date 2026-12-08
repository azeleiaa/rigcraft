import { Link } from 'react-router-dom'
import { StoreIcon } from '../../storefront/StorefrontUI'

export default function NotFound() {
  return (
    <div className="sf-container sf-not-found">
      <span className="sf-eyebrow">ERROR 404</span>
      <h1>Halaman tidak ditemukan</h1>
      <p>Alamat yang kamu buka mungkin sudah dipindahkan atau tidak pernah ada.</p>
      <div className="sf-hero-actions">
        <Link className="sf-button" to="/">Kembali ke beranda <StoreIcon name="arrow" /></Link>
        <Link className="sf-button sf-button-outline" to="/katalog">Lihat katalog</Link>
      </div>
    </div>
  )
}
