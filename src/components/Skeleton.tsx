import type { CSSProperties } from 'react'

export function Skeleton({ className = '', style }: { className?: string; style?: CSSProperties }) {
  return <span className={`skeleton ${className}`.trim()} style={style} aria-hidden="true" />
}

export function ProductGridSkeleton({ count = 8, className = '' }: { count?: number; className?: string }) {
  return (
    <div className={`sf-product-grid ${className}`.trim()} aria-label="Memuat produk" aria-busy="true">
      {Array.from({ length: count }, (_, index) => (
        <article className="sf-product-card sf-skeleton-card" key={index}>
          <div className="sf-product-image"><Skeleton className="skeleton-block" /></div>
          <div className="sf-product-body">
            <Skeleton className="skeleton-line is-short" />
            <Skeleton className="skeleton-line" style={{ width: '88%', height: 18 }} />
            <Skeleton className="skeleton-line" />
            <Skeleton className="skeleton-line is-medium" />
            <div className="sf-product-bottom">
              <div style={{ width: '55%' }}>
                <Skeleton className="skeleton-line is-short" />
                <Skeleton className="skeleton-line" style={{ marginTop: 6, width: '80%', height: 16 }} />
              </div>
              <Skeleton style={{ width: 30, height: 30 }} />
            </div>
          </div>
        </article>
      ))}
    </div>
  )
}

export function BuilderSkeleton({ count = 8 }: { count?: number }) {
  return (
    <>
      {Array.from({ length: count }, (_, index) => (
        <div className="sf-builder-part sf-skeleton-part" key={index} aria-hidden="true">
          <Skeleton style={{ width: 18, height: 12 }} />
          <Skeleton style={{ width: 32, height: 32 }} />
          <div className="sf-builder-part-info">
            <Skeleton className="skeleton-line is-short" style={{ height: 9 }} />
            <Skeleton className="skeleton-line" style={{ width: '72%', height: 14 }} />
            <Skeleton className="skeleton-line is-medium" style={{ height: 10 }} />
          </div>
          <div className="sf-builder-part-price">
            <Skeleton className="skeleton-line is-short" style={{ marginLeft: 'auto', height: 9 }} />
            <Skeleton className="skeleton-line" style={{ marginLeft: 'auto', width: 70, height: 14 }} />
          </div>
          <Skeleton style={{ height: 36 }} />
        </div>
      ))}
    </>
  )
}

export function AdminProductsSkeleton({ count = 8 }: { count?: number }) {
  return (
    <div className="products-grid" aria-label="Memuat produk" aria-busy="true">
      {Array.from({ length: count }, (_, index) => (
        <article className="product-card product-card-skeleton" key={index}>
          <div className="product-card-image" style={{ height: 150 }}><Skeleton className="skeleton-block" /></div>
          <div className="product-card-body">
            <Skeleton className="skeleton-line is-short" />
            <Skeleton className="skeleton-line" style={{ height: 18 }} />
            <Skeleton className="skeleton-line is-medium" />
            <Skeleton className="skeleton-line is-short" />
          </div>
        </article>
      ))}
    </div>
  )
}

export function ProductDetailSkeleton() {
  return (
    <div className="sf-container" aria-label="Memuat detail produk" aria-busy="true">
      <div style={{ padding: '28px 0 10px' }}>
        <Skeleton className="skeleton-line is-medium" />
      </div>
      <div className="sf-detail-grid">
        <div className="sf-gallery">
          <Skeleton style={{ width: '100%', aspectRatio: '1.2' }} />
          <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
            {Array.from({ length: 3 }, (_, index) => <Skeleton key={index} style={{ width: 72, height: 54 }} />)}
          </div>
        </div>
        <div className="sf-detail-copy" style={{ display: 'grid', gap: 12 }}>
          <Skeleton className="skeleton-line is-short" />
          <Skeleton style={{ height: 34, width: '85%' }} />
          <Skeleton className="skeleton-line" />
          <Skeleton className="skeleton-line is-medium" />
          <Skeleton style={{ height: 42, width: '45%', marginTop: 8 }} />
          <Skeleton style={{ height: 48, marginTop: 8 }} />
        </div>
      </div>
    </div>
  )
}

export function TableRowsSkeleton({ columns = 6, rows = 5 }: { columns?: number; rows?: number }) {
  return (
    <>
      {Array.from({ length: rows }, (_, rowIndex) => (
        <tr key={rowIndex}>
          {Array.from({ length: columns }, (_, columnIndex) => (
            <td key={columnIndex}><Skeleton className="skeleton-line" style={{ width: columnIndex === 0 ? '45%' : '70%' }} /></td>
          ))}
        </tr>
      ))}
    </>
  )
}
