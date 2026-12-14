"use client";

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { FeaturedProducts } from '../../components/featured-products'
import { CategoryProducts } from '../../components/category-products'
import { Hero } from '../../components/hero'
import { HomeBannerSlider } from '../../components/home-banner-slider'
import { Ps5HomeBanner } from '../../components/ps5-promo/Ps5HomeBanner'
import { CategoryHoursBadge } from '../../components/CategoryHoursBadge'
import { ProductCard } from '../../components/product-card'
import { useDeliveryFacts } from '../../lib/delivery/use-delivery-facts'
import { formatEuro } from '../../lib/format-euro'
import { fillTemplate } from '../../lib/fill-template'
import {
  PromotionBadgesProvider,
  toBadgeItems,
} from '../../components/promotions/PromotionBadgesContext'
import { Truck, Award, Clock, Shield, Heart } from 'lucide-react'
import { useLanguage } from '../../lib/contexts/LanguageContext'
import { loadTranslation } from '../../lib/i18n'
import PreOrderModal from '../../components/PreOrderModal'
import { SafeImage } from '../../components/SafeImage'
import { formatOrderHoursTemplate } from '../../lib/order-acceptance-hours'
import { resolveWeeklySchedule, uniformDailyRange, weeklyHoursLines } from '../../lib/opening-schedule'
import { storageGet, storageSet } from '../../lib/safe-storage'
import { cachedJson } from '../../lib/client-cache'
import { getProductDisplayPrice } from '../../lib/product-pricing'

const categoryColors = [
  'from-red-500 to-orange-500',
  'from-blue-500 to-cyan-500',
  'from-yellow-500 to-amber-500',
  'from-pink-500 to-rose-500',
  'from-green-500 to-emerald-500',
  'from-purple-500 to-violet-500'
];

const PRE_ORDER_MODAL_END_DATE = new Date('2025-02-13T00:00:00');
const OPENING_DATE = new Date('2026-02-12T00:00:00');

const categoryIcons: Record<string, string> = {
  pizza: '🍕',
  'mini-pizza-box': '🍕',
  drinks: '🥤',
  beverages: '🥤',
  appetizers: '🍟',
  desserts: '🍰',
  salads: '🥗'
};

function CategorySectionWrapper({
  category,
  products,
  productsLoading,
  t
}: {
  category: { id?: string; name: string; slug: string; href: string; color: string };
  products: any[];
  productsLoading: boolean;
  t: (key: string, defaultValue?: string) => string;
}) {
  const title = category.name;

  if (!productsLoading && products.length === 0) {
    return null;
  }

  return (
    <section className={`py-12 bg-white`}>
      <div className="container mx-auto px-4">
        <div className="mb-8 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-3xl font-bold text-gray-900 md:text-4xl">
            {title}
            <CategoryHoursBadge categoryId={category.id} />
          </h2>
          <Link href={category.href} className="inline-flex max-w-full shrink-0 items-center gap-1 self-start text-sm font-medium leading-tight text-primary-600 hover:text-primary-700 sm:text-base">
            <span className="truncate">{t('home.view_all', 'Alle')} {title.toLowerCase()}</span>
            <svg className="h-5 w-5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
            </svg>
          </Link>
        </div>
        <CategoryProducts 
          categorySlug={category.slug} 
          categoryTitle={title}
          limit={4}
          preloadedProducts={products}
          preloadedLoading={productsLoading}
          skipBadgesProvider
        />
      </div>
    </section>
  );
}

export default function Home() {
  const { language } = useLanguage()
  const [t, setT] = useState<any>(() => (k: string, fallback?: string) => fallback ?? k)
  // Время и условия доставки — из настройки магазина и зон, не из текстов.
  const delivery = useDeliveryFacts()
  const [categories, setCategories] = useState<any[]>([])
  const [showPreOrderModal, setShowPreOrderModal] = useState(false)
  const [allProducts, setAllProducts] = useState<any[]>([])
  const [productsLoading, setProductsLoading] = useState(true)
  const [schedule, setSchedule] = useState(() => resolveWeeklySchedule(null))
  const uniformHours = uniformDailyRange(schedule)

  const valentineProducts = useMemo(
    () => allProducts.filter((p) => Boolean(p?.valentinePromo)).slice(0, 8),
    [allProducts]
  )
  const featuredProducts = useMemo(
    () => allProducts.filter((p) => Boolean(p?.featured)).slice(0, 8),
    [allProducts]
  )
  const productsByCategorySlug = useMemo(() => {
    const map = new Map<string, any[]>()
    for (const p of allProducts) {
      const cat = p?.category
      const slug = typeof cat === 'object' && cat ? cat.slug : undefined
      const catId = typeof cat === 'object' && cat ? cat._id || cat.id : typeof cat === 'string' ? cat : undefined
      if (slug) {
        const list = map.get(slug) || []
        if (list.length < 4) list.push(p)
        map.set(slug, list)
      }
      if (catId) {
        const key = `id:${catId}`
        const list = map.get(key) || []
        if (list.length < 4) list.push(p)
        map.set(key, list)
      }
    }
    return map
  }, [allProducts])

  // Единый список видимых карточек главной → ОДИН POST /api/promotions/badges вместо 16 параллельных
  const homeBadgeItems = useMemo(() => {
    const seen = new Set<string>()
    const visible: any[] = []
    const add = (list: any[]) => {
      for (const p of list) {
        const id = String(p?._id || p?.id || '')
        if (id && !seen.has(id)) {
          seen.add(id)
          visible.push(p)
        }
      }
    }
    add(valentineProducts)
    add(featuredProducts)
    for (const cat of categories) {
      const list =
        productsByCategorySlug.get(cat.slug) ||
        productsByCategorySlug.get(`id:${cat._id || cat.id}`) ||
        []
      add(list)
    }
    return toBadgeItems(visible)
  }, [valentineProducts, featuredProducts, categories, productsByCategorySlug])

  useEffect(() => {
    const loadTranslations = async () => {
      const { t: translation } = await loadTranslation(language)
      setT(() => translation)
    }

    loadTranslations()
  }, [language])

  useEffect(() => {
    const loadCategories = async () => {
      try {
        const data = await cachedJson('/api/categories?source=local&active=true')
        if (data.success) {
          setCategories(data.categories || [])
        }
      } catch (error) {
        console.error('Error loading categories:', error)
      }
    }

    loadCategories()
  }, [])

  // Единая загрузка всех доступных товаров главной (делит общий кэш с QuickSearchProvider:
  // 1 запрос /api/products?available=true вместо 17 отдельных запросов по категориям).
  useEffect(() => {
    let cancelled = false
    const loadAllProducts = async () => {
      try {
        let data: any
        try {
          data = await cachedJson('/api/products?available=true')
        } catch {
          await new Promise((r) => setTimeout(r, 600))
          data = await cachedJson('/api/products?available=true')
        }
        if (!cancelled && data?.success && Array.isArray(data.products)) {
          setAllProducts(data.products)
        }
      } catch (e) {
        console.error('Error loading homepage products:', e)
      } finally {
        if (!cancelled) setProductsLoading(false)
      }
    }
    loadAllProducts()
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    const loadOrderHours = async () => {
      try {
        const response = await fetch('/api/settings/store', { cache: 'no-store' })
        const data = await response.json()
        if (data.success && data.settings) {
          setSchedule(resolveWeeklySchedule(data.settings))
        }
      } catch (error) {
        console.error('Error loading store settings:', error)
      }
    }

    loadOrderHours()
  }, [])

  // Check if we should show pre-order modal (before opening date)
  useEffect(() => {
    const now = new Date()
    if (now >= PRE_ORDER_MODAL_END_DATE) return

    // Show modal if we're before opening date and user hasn't closed it
    if (now < OPENING_DATE) {
      const hasSeenModal = storageGet('pre-order-modal-seen')
      if (!hasSeenModal) {
        // Show modal after a short delay
        const timer = setTimeout(() => {
          setShowPreOrderModal(true)
        }, 2000)
        return () => clearTimeout(timer)
      }
    }
  }, [])

  return (
    <main className="min-h-screen bg-gray-50">
      <PreOrderModal 
        isOpen={showPreOrderModal} 
        onClose={() => {
          setShowPreOrderModal(false)
          storageSet('pre-order-modal-seen', 'true')
        }} 
      />
      <Hero />
      <HomeBannerSlider />
      <Ps5HomeBanner />

      {/* Categories Section — как на скрине: слева Kategorien, справа Valentinstag Specials */}
      <section id="menu" className="py-12 bg-white">
        <div className="container mx-auto px-4">
          <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="min-w-0 text-2xl font-bold text-black md:text-3xl">{t('home.categories', 'Kategorien')}</h2>
            {!productsLoading && valentineProducts.length > 0 && (
              <Link
                href="/menu"
                className="inline-flex min-h-[48px] max-w-full items-center justify-center gap-2 self-start rounded-xl bg-rose-500 px-5 py-3 text-center font-bold leading-tight text-white shadow-md transition-all hover:bg-rose-600"
              >
                <Heart className="h-5 w-5 shrink-0 fill-current" />
                <span className="truncate">{t('home.valentinstag_specials', 'Valentinstag Specials')}</span>
              </Link>
            )}
          </div>
          <div className="flex overflow-x-auto space-x-4 py-4 px-2 -mx-2 -my-4 scrollbar-hide">
            {categories.map((category, index) => {
              const title = category.name;
              const color = categoryColors[index % categoryColors.length];
              const hasCustomIcon = category.icon && (category.icon.startsWith('/') || category.icon.startsWith('http'));
              const icon = hasCustomIcon ? category.icon : (categoryIcons[category.slug] || '🍽️');
              return (
                <Link
                  key={index}
                  href={`/category/${category.slug}`}
                  className="flex-shrink-0 group"
                >
                  <div className={`w-32 h-32 rounded-2xl bg-gradient-to-br ${color} p-1 shadow-lg hover:shadow-xl transition-all duration-300 hover:scale-105`}>
                    <div className="w-full h-full bg-white rounded-xl flex flex-col items-center justify-center">
                      {hasCustomIcon ? (
                        <SafeImage src={icon} alt={title} className="w-12 h-12 object-contain mb-2" />
                      ) : (
                        <div className="text-4xl mb-2">{icon}</div>
                      )}
                      <span className="max-w-full px-2 text-center text-sm font-bold leading-tight text-gray-900 line-clamp-2">{title}</span>
                      <CategoryHoursBadge categoryId={category._id} className="mt-1 px-2 py-0.5 text-xs leading-4" />
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      <PromotionBadgesProvider items={homeBadgeItems}>
        {/* Valentinstag Specials — показываем только если есть товары с акцией */}
        {!productsLoading && valentineProducts.length > 0 && (
          <section className="py-12 bg-rose-50/50">
            <div className="container mx-auto px-4">
              <div className="mb-8 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <h2 className="min-w-0 text-2xl font-bold text-gray-900 md:text-4xl">
                  <span className="inline-flex max-w-full items-center gap-2 rounded-xl bg-rose-500 px-4 py-2 text-white">
                    <Heart className="h-6 w-6 shrink-0 fill-current" />
                    <span className="truncate">{t('home.valentinstag_specials', 'Valentinstag Specials')}</span>
                  </span>
                </h2>
                <Link href="/menu" className="inline-flex shrink-0 items-center gap-1 self-start text-sm font-medium leading-tight text-rose-600 hover:text-rose-700 sm:text-base">
                  <span>{t('home.all_menu', 'Alle Speisen')}</span>
                  <svg className="h-5 w-5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                  </svg>
                </Link>
              </div>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 md:gap-6 lg:grid-cols-3 xl:grid-cols-4">
                {valentineProducts.map((product: any) => (
                  <ProductCard key={product._id} product={{
                    id: product._id,
                    name: product.name,
                    description: product.description,
                    // «ab»-Preis aus den aktiven Größen — basePrice ist bei Größen-Produkten veraltet
                    price: getProductDisplayPrice(product),
                    image: product.image,
                    category: product.category,
                    subcategoryId: product.subcategoryId,
                    valentinePromo: true
                  }} />
                ))}
              </div>
            </div>
          </section>
        )}

        {/* Featured Products */}
        <section className="py-12">
          <div className="container mx-auto px-4">
            <div className="mb-8 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <h2 className="min-w-0 text-3xl font-bold text-gray-900 md:text-4xl">{t('home.popular', 'Beliebte Gerichte')}</h2>
              <Link href="/menu" className="inline-flex shrink-0 items-center gap-1 self-start text-sm font-medium leading-tight text-primary-600 hover:text-primary-700 sm:text-base">
                <span>{t('home.all_menu', 'Alle Speisen')}</span>
                <svg className="h-5 w-5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                </svg>
              </Link>
            </div>
            <FeaturedProducts
              preloadedProducts={featuredProducts}
              preloadedLoading={productsLoading}
              skipBadgesProvider
            />
          </div>
        </section>

        {/* Category Products Sections */}
        {categories.map((category, index) => {
          const catProducts =
            productsByCategorySlug.get(category.slug) ||
            productsByCategorySlug.get(`id:${category._id || category.id}`) ||
            []
          return (
            <CategorySectionWrapper
              key={category.slug}
              category={{
                id: category._id,
                name: category.name,
                slug: category.slug,
                href: `/category/${category.slug}`,
                color: categoryColors[index % categoryColors.length]
              }}
              products={catProducts}
              productsLoading={productsLoading}
              t={t}
            />
          )
        })}
      </PromotionBadgesProvider>

      {/* Benefits Section */}
      <section className="py-12 bg-white">
        <div className="container mx-auto px-4">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            <div className="text-center p-6 rounded-2xl bg-gradient-to-br from-primary-50 to-white border border-primary-100">
              <div className="inline-flex items-center justify-center w-16 h-16 bg-primary-100 rounded-full mb-4">
                <Truck className="h-8 w-8 text-primary-600" />
              </div>
              <h3 className="text-lg font-bold mb-2">{t('home.benefits.fast_title', 'Schnelle Lieferung')}</h3>
              <p className="text-gray-600 text-sm">
                {delivery.timeRange
                  ? fillTemplate(t('home.benefits.fast_text', 'In der Regel {time} Minuten'), { time: delivery.timeRange })
                  : t('home.benefits.fast_text_generic', 'Frisch zubereitet und direkt zu Ihnen geliefert')}
              </p>
            </div>
            
            <div className="text-center p-6 rounded-2xl bg-gradient-to-br from-secondary-50 to-white border border-secondary-100">
              <div className="inline-flex items-center justify-center w-16 h-16 bg-secondary-100 rounded-full mb-4">
                <Award className="h-8 w-8 text-secondary-600" />
              </div>
              <h3 className="text-lg font-bold mb-2">{t('home.benefits.quality_title', 'Beste Qualität')}</h3>
              <p className="text-gray-600 text-sm">{t('home.benefits.quality_text', 'Nur frische Zutaten')}</p>
            </div>
            
            <div className="text-center p-6 rounded-2xl bg-gradient-to-br from-orange-50 to-white border border-orange-100">
              <div className="inline-flex items-center justify-center w-16 h-16 bg-orange-100 rounded-full mb-4">
                <Clock className="h-8 w-8 text-orange-600" />
              </div>
              {uniformHours ? (
                <>
                  <h3 className="text-lg font-bold mb-2">{formatOrderHoursTemplate(t('home.benefits.hours_title', 'Täglich geöffnet'), uniformHours)}</h3>
                  <p className="text-gray-600 text-sm">{formatOrderHoursTemplate(t('home.benefits.hours_text', 'Täglich von {start} bis {end}'), uniformHours)}</p>
                </>
              ) : (
                <>
                  <h3 className="text-lg font-bold mb-2">{t('home.benefits.hours_title_weekly', 'Öffnungszeiten')}</h3>
                  {weeklyHoursLines(schedule, { t, locale: language }).map((line) => (
                    <p key={line} className="text-gray-600 text-sm">{line}</p>
                  ))}
                </>
              )}
            </div>
            
            <div className="text-center p-6 rounded-2xl bg-gradient-to-br from-blue-50 to-white border border-blue-100">
              <div className="inline-flex items-center justify-center w-16 h-16 bg-blue-100 rounded-full mb-4">
                <Shield className="h-8 w-8 text-blue-600" />
              </div>
              <h3 className="text-lg font-bold mb-2">{t('home.benefits.safe_title', 'Sicherheit')}</h3>
              <p className="text-gray-600 text-sm">{t('home.benefits.safe_text', 'Qualität und Frische garantiert')}</p>
            </div>
          </div>
        </div>
      </section>

      {/* Loyalty Program Banner */}
      <section className="py-16 bg-gradient-to-br from-primary-600 to-primary-800">
        <div className="container mx-auto px-4">
          <div className="max-w-4xl mx-auto text-center text-white">
            <div className="text-6xl mb-6">🎁</div>
            <h2 className="text-3xl md:text-4xl font-bold mb-4">{t('home.loyalty.title', 'Treueprogramm')}</h2>
            <p className="text-lg md:text-xl mb-8 text-white/90">
              {t('home.loyalty.text', 'Sammeln Sie Punkte bei jeder Bestellung und erhalten Sie Rabatte auf zukünftige Einkäufe. Geben Sie einfach Ihre Telefonnummer beim Checkout an.')}
            </p>
            <Link href="/profile" className="inline-flex min-h-[56px] items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-white px-8 py-4 text-center text-lg font-bold leading-tight text-primary-700 shadow-xl transition-all hover:bg-gray-100 hover:shadow-2xl">
              <span>{t('home.loyalty.cta', 'Mehr erfahren')}</span>
              <svg className="h-5 w-5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
              </svg>
            </Link>
          </div>
        </div>
      </section>
      
      {/* Info Cards */}
      <section className="py-12">
        <div className="container mx-auto px-4">
          <div className="grid md:grid-cols-2 gap-8">
            <div className="bg-white rounded-2xl p-8 shadow-lg border border-gray-100 hover:shadow-xl transition-all">
              <div className="text-5xl mb-4">🚚</div>
              <h3 className="text-2xl font-bold mb-4 text-gray-900">{t('home.info.delivery_title', 'Liefergebiete')}</h3>
              <p className="text-gray-600 mb-6">
                {delivery.freeUpToKm && delivery.minOrderFrom
                  ? fillTemplate(
                      t('home.info.delivery_text', 'Wir liefern Pizza in jeden Stadtteil. Bis {km} km liefern wir kostenlos, der Mindestbestellwert beginnt bei {min} und hängt vom Liefergebiet ab.'),
                      { km: delivery.freeUpToKm, min: formatEuro(delivery.minOrderFrom) }
                    )
                  : t('home.info.delivery_text_generic', 'Wir liefern Pizza in jeden Stadtteil. Liefergebühr und Mindestbestellwert hängen vom Liefergebiet ab.')}
              </p>
              <Link href="/delivery" className="inline-flex max-w-full items-center gap-1 font-bold leading-tight text-primary-600 hover:text-primary-700">
                <span className="truncate">{t('home.info.delivery_cta', 'Liefergebiete ansehen')}</span>
                <svg className="h-5 w-5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                </svg>
              </Link>
            </div>
            
            <div className="bg-gradient-to-br from-primary-600 to-primary-800 text-white rounded-2xl p-8 shadow-lg hover:shadow-xl transition-all">
              <div className="text-5xl mb-4">📱</div>
              <h3 className="text-2xl font-bold mb-4">{t('home.info.track_title', 'Bestellung verfolgen')}</h3>
              <p className="text-white/90 mb-6">
                {t('home.info.track_text', 'Verfolgen Sie den Status Ihrer Bestellung in Echtzeit und bleiben Sie über Zubereitung und Lieferung informiert.')}
              </p>
              <Link href="/track" className="inline-flex min-h-[48px] items-center justify-center gap-1 whitespace-nowrap rounded-lg bg-white px-6 py-3 text-center font-bold leading-tight text-primary-700 transition-all hover:bg-gray-100">
                <span>{t('home.info.track_cta', 'Verfolgen')}</span>
                <svg className="h-5 w-5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                </svg>
              </Link>
            </div>
          </div>
        </div>
      </section>
    </main>
  )
}
