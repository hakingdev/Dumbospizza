"use client";

import Link from 'next/link'
import { useState, useEffect } from 'react'
import { usePathname } from 'next/navigation'
import { ShoppingCart, Menu, X, User, Phone, Search } from 'lucide-react'
import dynamic from 'next/dynamic'
import { useHalloween } from './halloween/HalloweenProvider'
import { useWeihnachts } from './weihnachts/WeihnachtsProvider'
import { HeaderBottomSnowdrifts, HeaderTopBarSnow } from './weihnachts/Snowdrifts'
import { useLanguage } from '../lib/contexts/LanguageContext'
import { loadTranslation } from '../lib/i18n'
import { useCart } from '../lib/contexts/CartContext'
import { useQuickSearch } from '../lib/contexts/QuickSearchContext'
import { CartModal } from './cart/CartModal'
import { DEFAULT_STORE_PHONE, phoneToTelHref } from '../lib/store-phone'
import { trackGoogleAdsPhoneCall } from '../lib/analytics/google-ads'
import { headerHoursText, resolveWeeklySchedule } from '../lib/opening-schedule'

const HalloweenSoundButton = dynamic(() => import('./halloween/SoundButton'), { ssr: false })

export function Header() {
  const halloween = useHalloween();
  const weihnachts = useWeihnachts();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isCartModalOpen, setIsCartModalOpen] = useState(false);
  const [storeInfo, setStoreInfo] = useState({
    phone: DEFAULT_STORE_PHONE,
  });
  const [orderHours, setOrderHours] = useState(() => ({
    schedule: resolveWeeklySchedule(null),
    timeZone: 'Europe/Berlin',
  }));
  const { language } = useLanguage();
  const [t, setT] = useState<any>(() => (k: string, fallback?: string) => fallback ?? k);
  const { cartItemsCount } = useCart();
  const { openQuickSearch, prefetchCatalog } = useQuickSearch();
  const pathname = usePathname();

  // Menü bei Seitenwechsel schließen (z. B. Klick auf einen Punkt oder Zurück-Taste).
  useEffect(() => {
    setIsMenuOpen(false);
  }, [pathname]);

  // Esc schließt das mobile Menü.
  useEffect(() => {
    if (!isMenuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsMenuOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isMenuOpen]);

  useEffect(() => {
    // Инициализация перевода
    const loadTranslations = async () => {
      const { t: translation } = await loadTranslation(language);
      setT(() => translation);
    };
    
    loadTranslations();
  }, [language]);

  useEffect(() => {
    const loadStoreSettings = async () => {
      try {
        const response = await fetch('/api/settings/store', { cache: 'no-store' });
        const data = await response.json();
        if (data.success && data.settings) {
          const phone = data.settings.phone || data.settings.supportPhone || DEFAULT_STORE_PHONE;
          setStoreInfo({ phone });
          setOrderHours({
            schedule: resolveWeeklySchedule(data.settings),
            timeZone: data.settings.ordersTimeZone || 'Europe/Berlin',
          });
        }
      } catch (error) {
        console.error('Error loading store settings:', error);
      }
    };

    loadStoreSettings();
  }, []);

  return (
    <>
      <header
        data-hw-header={halloween.enabled ? '' : undefined}
        data-xm-header={weihnachts.enabled ? '' : undefined}
        className="bg-white shadow-md sticky top-0 z-50"
      >
        {/* Top bar */}
        <div className="bg-primary-600 text-white py-2">
          <div className="container mx-auto px-4">
            <div className="flex items-center justify-center text-center text-sm sm:justify-end sm:text-left">
              <div className="flex min-w-0 items-center justify-center gap-4 sm:justify-end">
                <a href={phoneToTelHref(storeInfo.phone)} onClick={trackGoogleAdsPhoneCall} className="hidden items-center whitespace-nowrap transition-colors hover:text-primary-100 sm:flex">
                  <Phone className="mr-1 h-4 w-4 shrink-0" />
                  <span className="font-medium" translate="no">{storeInfo.phone}</span>
                </a>
                <span className="min-w-0 leading-tight">{headerHoursText(orderHours.schedule, { t, timeZone: orderHours.timeZone, now: new Date() })}</span>
              </div>
            </div>
          </div>
        </div>
        
        {weihnachts.enabled && <HeaderTopBarSnow />}

        {/* Main header */}
        <div className="container mx-auto px-4">
          <div className="flex h-16 items-center justify-between gap-3">
            {/* Logo */}
            <Link href="/" className="flex min-w-0 items-center">
              <div className="truncate text-xl font-bold text-primary-600 sm:text-2xl" translate="no">
                {halloween.enabled ? '🎃' : weihnachts.enabled ? '🎄' : '🍕'} <span className="text-gray-900">Dumbos</span>
                <span className="text-primary-600">Pizza</span>
              </div>
            </Link>
            
            {/* Desktop Navigation */}
            <nav className="hidden items-center whitespace-nowrap lg:flex lg:space-x-6 xl:space-x-7">
              <Link href="/menu" className="text-gray-700 hover:text-primary-600 font-medium transition-colors">
                {t('nav.menu', 'Speisekarte')}
              </Link>
              <Link href="/delivery" className="text-gray-700 hover:text-primary-600 font-medium transition-colors">
                {t('nav.delivery', 'Liefergebiete')}
              </Link>
              <Link href="/about" className="text-gray-700 hover:text-primary-600 font-medium transition-colors">
                {t('nav.about', 'Über uns')}
              </Link>
              <Link href="/track" className="text-gray-700 hover:text-primary-600 font-medium transition-colors">
                {t('nav.track', 'Bestellung verfolgen')}
              </Link>
            </nav>
            
            {/* Action Buttons */}
            <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
              {halloween.night && <HalloweenSoundButton />}
              {/* Мобильная иконка поиска */}
              <button
                type="button"
                onClick={() => openQuickSearch()}
                onMouseEnter={prefetchCatalog}
                onFocus={prefetchCatalog}
                className="flex h-12 w-12 items-center justify-center rounded-full text-gray-700 transition-all hover:bg-primary-50 hover:text-primary-600 xl:hidden"
                title={t('search.open', 'Gerichte suchen')}
                aria-label={t('search.open', 'Gerichte suchen')}
              >
                <Search className="h-[22px] w-[22px] shrink-0" aria-hidden="true" />
              </button>

              {/* Десктопное живое поле поиска: можно кликнуть или сразу начать печатать букву/цифру */}
              <div
                data-xm-search
                className="hidden h-11 w-52 items-center gap-2.5 rounded-full border border-primary-200/80 bg-primary-50/70 px-3.5 transition-all focus-within:border-primary-400 focus-within:bg-white hover:border-primary-300 hover:bg-primary-50 xl:flex 2xl:w-60 2xl:px-4"
              >
                <Search className="h-4 w-4 shrink-0 text-primary-600" aria-hidden="true" />
                <input
                  type="text"
                  inputMode="search"
                  value=""
                  onClick={() => openQuickSearch()}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val) openQuickSearch(val);
                  }}
                  placeholder={t('search.header_placeholder', 'Pizza, Sushi suchen…')}
                  aria-label={t('search.header_placeholder', 'Pizza, Sushi suchen…')}
                  className="min-w-0 flex-1 cursor-pointer bg-transparent text-sm text-gray-800 placeholder:text-gray-500 focus:cursor-text focus:outline-none"
                />
              </div>
              <Link
                href="/account"
                className="hidden h-12 w-12 items-center justify-center rounded-full text-gray-700 transition-colors hover:bg-primary-50 hover:text-primary-600 md:flex"
                title={t('nav.account', 'Mein Konto')}
                aria-label={t('nav.account', 'Mein Konto')}
              >
                <User className="h-6 w-6" aria-hidden="true" />
              </Link>
              
              <button
                type="button"
                onClick={() => setIsCartModalOpen(true)}
                className="relative flex items-center justify-center bg-primary-600 text-white rounded-full w-12 h-12 hover:bg-primary-700 transition-colors shadow-md"
                title={t('nav.cart', 'Warenkorb')}
                // Без явного имени кнопка читалась как «1» — цифрой бейджа.
                aria-label={
                  cartItemsCount > 0
                    ? `${t('nav.cart', 'Warenkorb')}: ${cartItemsCount}`
                    : t('nav.cart', 'Warenkorb')
                }
              >
                <ShoppingCart className="h-6 w-6" aria-hidden="true" />
                {cartItemsCount > 0 && (
                  <span aria-hidden="true" className="absolute -top-1 -right-1 bg-secondary-600 text-white text-xs font-bold rounded-full h-5 w-5 flex items-center justify-center">
                    {cartItemsCount}
                  </span>
                )}
              </button>
              
              {/* Mobile menu button */}
              <button
                type="button"
                className="flex h-12 w-12 items-center justify-center rounded-full text-gray-700 transition-colors hover:bg-primary-50 hover:text-primary-600 lg:hidden"
                onClick={() => setIsMenuOpen((prev) => !prev)}
                aria-label={t('nav.menu_toggle', 'Menü')}
                aria-expanded={isMenuOpen}
                aria-controls="mobile-menu"
              >
                {isMenuOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
              </button>
            </div>
          </div>
        </div>
        
        {/* Mobile Navigation */}
        {isMenuOpen && (
          <div id="mobile-menu" className="lg:hidden border-t bg-white">
            <nav className="container mx-auto px-4 py-4 flex flex-col space-y-3">
              <Link href="/menu" className="text-gray-700 hover:text-primary-600 py-2 font-medium" onClick={() => setIsMenuOpen(false)}>
                {t('nav.menu', 'Speisekarte')}
              </Link>
              <Link href="/delivery" className="text-gray-700 hover:text-primary-600 py-2 font-medium" onClick={() => setIsMenuOpen(false)}>
                {t('nav.delivery', 'Liefergebiete')}
              </Link>
              <Link href="/about" className="text-gray-700 hover:text-primary-600 py-2 font-medium" onClick={() => setIsMenuOpen(false)}>
                {t('nav.about', 'Über uns')}
              </Link>
              <Link href="/track" className="text-gray-700 hover:text-primary-600 py-2 font-medium" onClick={() => setIsMenuOpen(false)}>
                {t('nav.track', 'Bestellung verfolgen')}
              </Link>
              <Link
                href="/account"
                onClick={() => setIsMenuOpen(false)}
                className="text-gray-700 hover:text-primary-600 py-2 font-medium text-left flex items-center"
              >
                <User className="h-5 w-5 mr-2" />
                {t('nav.account', 'Mein Konto')}
              </Link>
              <a href={phoneToTelHref(storeInfo.phone)} onClick={trackGoogleAdsPhoneCall} className="flex items-center text-primary-600 hover:text-primary-700 py-2 font-medium">
                <Phone className="h-5 w-5 mr-2" />
                <span translate="no">{storeInfo.phone}</span>
              </a>
            </nav>
          </div>
        )}
        {weihnachts.enabled && <HeaderBottomSnowdrifts />}
      </header>
      
      {/* Cart Modal */}
      <CartModal 
        isOpen={isCartModalOpen} 
        onClose={() => setIsCartModalOpen(false)} 
      />
    </>
  )
}
