import AddToCartButton from '@/components/AddToCartButton'
import Link from 'next/link'
import { supabase } from '@/lib/supabase'
import AuthStatus from '@/components/AuthStatus'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase-server'
import Image from 'next/image'

export const instant = false

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ category?: string; search?: string; exclude?: string }>
}) {
  const authClient = await createClient()
  const { data: { user } } = await authClient.auth.getUser()

  if (!user) redirect('/login')

  const { category, search, exclude } = await searchParams
  const categoryId = Number(category)
  const hasFilter = Number.isInteger(categoryId) && categoryId > 0
  const excludingFruits = exclude === 'fruits'
  const searchTerm = search?.trim() || ''

  const { data: categories } = await supabase
    .from('category')
    .select('category_id, name')
    .order('name')

  const categoryNames: Record<number, string> = {}
  categories?.forEach((c) => {
    categoryNames[c.category_id] = c.name
  })
  const fruitCategory = categories?.find(
    (category) => category.name.toLowerCase() === 'fruits'
  )

  let query = supabase
    .from('product')
    .select('product_id, name, unit, selling_price, stock_qty, category_id')
    .order('name')

  if (hasFilter) query = query.eq('category_id', categoryId)
  else if (excludingFruits && fruitCategory) {
    query = query.neq('category_id', fruitCategory.category_id)
  }
  if (searchTerm) query = query.ilike('name', `%${searchTerm}%`)

  const { data: products, error } = await query
  const { data: lowStock } = await supabase
    .from('v_low_stock')
    .select('product_id, name, stock_qty, reorder_level')
    .limit(5)

  if (error) return <p>Error: {error.message}</p>

  const categoryIcon = (name: string) => {
    const value = name.toLowerCase()
    if (value.includes('fruit')) return '🍎'
    if (value.includes('vegetable')) return '🥬'
    if (value.includes('egg')) return '🥚'
    if (value.includes('dairy') || value.includes('milk')) return '🥛'
    if (value.includes('meat')) return '🥩'
    if (value.includes('bakery') || value.includes('bread')) return '🥐'
    if (value.includes('snack')) return '🍪'
    if (value.includes('drink') || value.includes('beverage')) return '🥤'
    return '🛍️'
  }

  return (
    <div className="storefront">
      <div className="utility-bar">
        <span>📞 &nbsp;0917 654 3210</span>
        <span className="utility-center">CLICK, COLLECT, CARRY</span>
      </div>

      <header className="store-header">
        <div className="header-main">
          <Link href="/" className="brand" aria-label="Gelai POS home">
            <span className="brand-mark">G</span>
            <span>Gelai POS</span>
          </Link>

          <form className="search-box" action="/">
            {hasFilter && <input type="hidden" name="category" value={categoryId} />}
            {excludingFruits && <input type="hidden" name="exclude" value="fruits" />}
            <input
              name="search"
              type="search"
              placeholder="Search products..."
              defaultValue={searchTerm}
              aria-label="Search products"
            />
            <button type="submit" aria-label="Search">⌕</button>
          </form>

          <AuthStatus />
        </div>

        <nav className="main-nav" aria-label="Main navigation">
          <Link className={!hasFilter && !searchTerm && !excludingFruits ? 'nav-link active' : 'nav-link'} href="/">Home</Link>
          <Link className="nav-link" href="#categories">Categories <span>⌄</span></Link>
          <Link className="nav-link" href="#products">Products <span>⌄</span></Link>
          <span className="nav-spacer" />
          <Link className="nav-link" href="#offers">Special Offers</Link>
          <Link className="nav-link" href="/reports">Reports</Link>
        </nav>
      </header>

      <main className="store-main">
        {(lowStock?.length ?? 0) > 0 && (
          <section className="low-stock-alert" aria-label="Low stock alerts">
            <div>
              <strong>Low-stock alert</strong>
              <span>
                {lowStock?.slice(0, 3).map((item) => item.name).join(', ')}
                {(lowStock?.length ?? 0) > 3 ? ' and more' : ''}
              </span>
            </div>
            <Link href="/reports#stock">View stock</Link>
          </section>
        )}
        <section className="hero-grid" id="offers">
          <div className="hero-card">
            <div className="hero-copy">
              <p>Fresh &amp; Healthy</p>
              <h1>Fruits &amp; Vegetables</h1>
              <span>Starting at ₱29.99</span>
              <Link href="/?exclude=fruits#products" className="dark-button">Shop Now <b>›</b></Link>
            </div>
            <div className="hero-art" aria-hidden="true">
              <span className="basket">🧺</span>
              <span className="produce produce-one">🥦</span>
              <span className="produce produce-two">🌽</span>
              <span className="produce produce-three">🍊</span>
            </div>
          </div>

          <div className="promo-stack">
            <Link href={categories?.[0] ? `/?category=${categories[0].category_id}` : '/'} className="promo-card promo-fresh">
              <div>
                <small>Fresh</small>
                <h2>Fruits</h2>
                <span>Shop Now ›</span>
              </div>
              <b aria-hidden="true">🍊</b>
            </Link>
            <Link href={categories?.[1] ? `/?category=${categories[1].category_id}` : '/'} className="promo-card promo-organic">
              <div>
                <small>Organic</small>
                <h2>Vegetables</h2>
                <span>Shop Now ›</span>
              </div>
              <b aria-hidden="true">🥗</b>
            </Link>
          </div>
        </section>

        <section className="category-strip" id="categories" aria-label="Product categories">
          <Link className={!hasFilter ? 'category-card selected' : 'category-card'} href="/">
            <span className="category-icon">
              <Image
                className="all-category-logo"
                src="/cart-logo.png"
                alt=""
                width={72}
                height={72}
              />
            </span>
            <strong>All</strong>
            <small>{products?.length ?? 0} items</small>
          </Link>
          {categories?.map((category) => (
            <Link
              key={category.category_id}
              className={hasFilter && category.category_id === categoryId ? 'category-card selected' : 'category-card'}
              href={`/?category=${category.category_id}`}
            >
              <span className="category-icon">
                {category.name.toLowerCase() === 'chips' ? (
                  <Image
                    className="chips-category-logo"
                    src="/chips-snack-icon.png"
                    alt=""
                    width={257}
                    height={334}
                  />
                ) : (
                  categoryIcon(category.name)
                )}
              </span>
              <strong>{category.name}</strong>
              <small>{categoryNames[category.category_id] ? 'Browse items' : ''}</small>
            </Link>
          ))}
        </section>

        <section className="products-section" id="products">
          <div className="section-heading">
            <div>
              <p>Shop our selection</p>
              <h2>{searchTerm ? `Results for "${searchTerm}"` : hasFilter ? categoryNames[categoryId] : excludingFruits ? 'All Products (Except Fruits)' : 'Popular Products'}</h2>
            </div>
            {(hasFilter || searchTerm || excludingFruits) && <Link href="/">Clear filters</Link>}
          </div>

          {products?.length === 0 && <p className="empty-state">No products found.</p>}

          <div className="product-grid">
            {products?.map((product) => (
              <article className="product-card" key={product.product_id}>
                <div className="product-image" aria-hidden="true">
                  {categoryNames[product.category_id]?.toLowerCase() === 'chips' ? (
                    <Image
                      className="chips-product-logo"
                      src="/chips-snack.png"
                      alt=""
                      width={500}
                      height={500}
                    />
                  ) : (
                    <span>{categoryIcon(categoryNames[product.category_id])}</span>
                  )}
                </div>
                <div className="product-content">
                  <small>{categoryNames[product.category_id]}</small>
                  <h3>{product.name}</h3>
                  <div className="product-bottom">
                    <p>
                      ₱{Number(product.selling_price).toFixed(2)}
                      <span> / {product.unit}</span>
                    </p>
                    <AddToCartButton
                      product={{
                        product_id: product.product_id,
                        name: product.name,
                        unit: product.unit,
                        price: Number(product.selling_price),
                        stock: Number(product.stock_qty),
                      }}
                    />
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>
      </main>
    </div>
  )
}