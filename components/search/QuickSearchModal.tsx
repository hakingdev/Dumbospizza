"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Dialog } from '@headlessui/react';
import {
  CakeSlice,
  CupSoda,
  Pizza,
  Plus,
  Search,
  Sparkles,
  UtensilsCrossed,
  Wine,
  X,
} from 'lucide-react';
import { cachedJson } from '../../lib/client-cache';
import { useLanguage } from '../../lib/contexts/LanguageContext';
import { useKitchenBlocks } from '../../lib/contexts/KitchenBlocksContext';
import { WORKSHOP_BLOCK_HEADLINE } from '../../lib/kitchen/workshops';
import { availabilityBadge } from '../../lib/categories/availability';
import { loadTranslation } from '../../lib/i18n';
import { formatEuro } from '../../lib/format-euro';
import { fillTemplate } from '../../lib/fill-template';
import {
  getProductDisplayPrice,
  hasConfiguredRegularSizes,
} from '../../lib/product-pricing';
import { prefetchProduct } from '../../lib/products/prefetch';
import {
  QUICK_SEARCH_CATALOG_URL,
  buildQuickSearchIndex,
  extractProductCategoryId,
  getProductCategoryLabel,
  getProductSubcategoryLabel,
  getSuggestedProducts,
  isOrderableInCatalog,
  searchIndexedProducts,
  tokenizeSearchQuery,
  type QuickSearchIndexedItem,
  type QuickSearchProduct,
} from '../../lib/products/quick-search';
import { MINI_BOX_CATEGORY_SLUG } from '../../lib/mini-pizza-box';
import { SafeImage } from '../SafeImage';
import { NoTranslate } from '../NoTranslate';

export { QUICK_SEARCH_CATALOG_URL, extractProductCategoryId };

interface CategoryTab {
  slug: string;
  name: string;
  order: number;
  count: number;
}

function readCategoryMeta(cat: QuickSearchProduct['category']): {
  slug: string;
  name: string;
  order: number;
} | null {
  if (!cat) return null;
  if (typeof cat === 'string') {
    return { slug: cat, name: cat, order: 9999 };
  }
  const slug = cat.slug || cat._id || cat.id || '';
  const name = cat.name || slug;
  if (!slug || !name) return null;
  return {
    slug,
    name,
    order: typeof cat.order === 'number' ? cat.order : 9999,
  };
}

type CategoryVisualKind = 'wine' | 'drink' | 'dessert' | 'pizza' | 'food';

function detectCategoryVisualKind(cat: QuickSearchProduct['category']): CategoryVisualKind {
  const meta = readCategoryMeta(cat);
  if (!meta) return 'food';
  const key = `${meta.slug} ${meta.name}`.toLowerCase();
  if (/\b(wein|wine|sekt|prosecco)\b/.test(key)) return 'wine';
  if (/(getränk|getraenk|drink|bier|cola|wasser|saft|limo)/.test(key)) return 'drink';
  if (/(dessert|nachtisch|tiramisu|eis|sweet|kuchen)/.test(key)) return 'dessert';
  if (/pizza/.test(key)) return 'pizza';
  return 'food';
}

function CategoryFallbackIcon({ kind }: { kind: CategoryVisualKind }) {
  const cls = 'h-7 w-7 text-primary-500/80';
  switch (kind) {
    case 'wine':
      return <Wine className={cls} aria-hidden="true" />;
    case 'drink':
      return <CupSoda className={cls} aria-hidden="true" />;
    case 'dessert':
      return <CakeSlice className={cls} aria-hidden="true" />;
    case 'pizza':
      return <Pizza className={cls} aria-hidden="true" />;
    default:
      return <UtensilsCrossed className={cls} aria-hidden="true" />;
  }
}

/**
 * Мгновенная подсветка совпадения в названии блюда начиная уже с 1-й буквы или цифры.
 * Для одиночного символа подсвечиваем начало слова (чтобы не мигать случайной буквой в середине).
 */
function highlightDishName(name: string, query: string): ReactNode {
  const tokens = tokenizeSearchQuery(query).filter((tok) => tok.length >= 1);
  if (tokens.length === 0) return name;

  const lowerName = name.toLowerCase();
  for (const token of tokens) {
    const lowerTok = token.toLowerCase();
    let idx = -1;

    if (lowerTok.length === 1) {
      for (let i = 0; i < lowerName.length; i++) {
        if (lowerName[i] === lowerTok && (i === 0 || /[\s\-/(]/.test(lowerName[i - 1]))) {
          idx = i;
          break;
        }
      }
    } else {
      idx = lowerName.indexOf(lowerTok);
    }

    if (idx !== -1) {
      const before = name.slice(0, idx);
      const match = name.slice(idx, idx + token.length);
      const after = name.slice(idx + token.length);
      return (
        <>
          {before}
          <mark className="rounded bg-primary-200/75 px-0.5 text-inherit">
            {match}
          </mark>
          {after}
        </>
      );
    }
  }
  return name;
}

export interface QuickSearchModalProps {
  isOpen: boolean;
  initialQuery?: string;
  /** Предзагруженный каталог из QuickSearchProvider (0 мс ожидания при открытии). */
  preloadedProducts?: QuickSearchProduct[];
  /** Готовый поисковый индекс из QuickSearchProvider. */
  prebuiltIndex?: QuickSearchIndexedItem[];
  externalLoading?: boolean;
  externalError?: boolean;
  onClose: () => void;
  onSelectProduct: (
    product: QuickSearchProduct,
    origin: { x: number; y: number } | null
  ) => void;
}

export function QuickSearchModal({
  isOpen,
  initialQuery = '',
  preloadedProducts,
  prebuiltIndex,
  externalLoading = false,
  externalError = false,
  onClose,
  onSelectProduct,
}: QuickSearchModalProps) {
  const { language } = useLanguage();
  const [t, setT] = useState<any>(() => (k: string, fallback?: string) => fallback ?? k);
  const {
    blockedWorkshopFor,
    badgeFor,
    scheduleClosureFor,
    isProductSoldOut,
  } = useKitchenBlocks();

  const [query, setQuery] = useState(initialQuery);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [fallbackProducts, setFallbackProducts] = useState<QuickSearchProduct[]>([]);
  const [fallbackLoading, setFallbackLoading] = useState(false);
  const [fallbackError, setFallbackError] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [keyboardNav, setKeyboardNav] = useState(false);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const tabRefs = useRef<Map<string, HTMLButtonElement>>(new Map());

  const hasExternalCatalog = preloadedProducts !== undefined;

  useEffect(() => {
    let active = true;
    loadTranslation(language).then(({ t: translation }) => {
      if (active) setT(() => translation);
    });
    return () => {
      active = false;
    };
  }, [language]);

  useEffect(() => {
    if (!isOpen) return;
    setQuery(initialQuery);
    setSelectedCategory('all');
    setActiveIndex(0);
    setKeyboardNav(false);

    if (initialQuery) {
      requestAnimationFrame(() => {
        const el = inputRef.current;
        if (el) {
          const end = el.value.length;
          el.setSelectionRange(end, end);
        }
      });
    }
  }, [isOpen, initialQuery]);

  // Фолбэк-загрузка используется только если модалка отрендерена изолированно без провайдера (например, в тестах).
  useEffect(() => {
    if (!isOpen || hasExternalCatalog) return;
    let active = true;
    setFallbackLoading(true);
    setFallbackError(false);

    cachedJson<{ success?: boolean; products?: QuickSearchProduct[] }>(
      QUICK_SEARCH_CATALOG_URL
    )
      .then((data) => {
        if (!active) return;
        if (data?.success && Array.isArray(data.products)) {
          setFallbackProducts(data.products);
        } else {
          setFallbackError(true);
        }
      })
      .catch(() => {
        if (active) setFallbackError(true);
      })
      .finally(() => {
        if (active) setFallbackLoading(false);
      });

    return () => {
      active = false;
    };
  }, [isOpen, hasExternalCatalog]);

  const liveCatalog = useMemo(() => {
    if (hasExternalCatalog) return preloadedProducts || [];
    return fallbackProducts.filter((p) => !isProductSoldOut(p._id));
  }, [hasExternalCatalog, preloadedProducts, fallbackProducts, isProductSoldOut]);

  const searchIndex = useMemo(() => {
    if (prebuiltIndex) return prebuiltIndex;
    return buildQuickSearchIndex(liveCatalog);
  }, [prebuiltIndex, liveCatalog]);

  const loading = hasExternalCatalog ? externalLoading : fallbackLoading;
  const loadError = hasExternalCatalog ? externalError : fallbackError;

  const trimmedQuery = query.trim();

  // Синхронный мгновенный поиск по индексу прямо в рендере (0 мс, без debounce).
  const matchedByQuery = useMemo(() => {
    if (!trimmedQuery) return liveCatalog.filter(isOrderableInCatalog);
    return searchIndexedProducts(searchIndex, trimmedQuery, 48);
  }, [liveCatalog, searchIndex, trimmedQuery]);

  const categoryTabs = useMemo<CategoryTab[]>(() => {
    const map = new Map<string, CategoryTab>();
    for (const item of matchedByQuery) {
      if (!isOrderableInCatalog(item)) continue;
      const meta = readCategoryMeta(item.category);
      if (!meta) continue;
      const existing = map.get(meta.slug);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(meta.slug, { ...meta, count: 1 });
      }
    }
    return Array.from(map.values()).sort(
      (a, b) => a.order - b.order || a.name.localeCompare(b.name)
    );
  }, [matchedByQuery]);

  useEffect(() => {
    if (
      selectedCategory !== 'all' &&
      !categoryTabs.some((tab) => tab.slug === selectedCategory)
    ) {
      setSelectedCategory('all');
    }
  }, [selectedCategory, categoryTabs]);

  const visibleItems = useMemo(() => {
    if (!trimmedQuery && selectedCategory === 'all') {
      return getSuggestedProducts(liveCatalog, 8);
    }

    const pool =
      selectedCategory === 'all'
        ? matchedByQuery
        : matchedByQuery.filter(
            (p) => readCategoryMeta(p.category)?.slug === selectedCategory
          );

    if (!trimmedQuery) {
      return getSuggestedProducts(pool, 20);
    }
    return pool.slice(0, 24);
  }, [liveCatalog, matchedByQuery, selectedCategory, trimmedQuery]);

  useEffect(() => {
    setActiveIndex(0);
    setKeyboardNav(false);
  }, [trimmedQuery, selectedCategory]);

  useEffect(() => {
    if (!isOpen) return;
    const item = visibleItems[activeIndex];
    if (!item) return;

    if (keyboardNav) {
      const el = itemRefs.current[activeIndex];
      el?.scrollIntoView?.({ block: 'nearest' });
    }

    const isMiniBox =
      typeof item.category === 'object' &&
      item.category?.slug === MINI_BOX_CATEGORY_SLUG;
    if (!isMiniBox) {
      prefetchProduct(item._id);
    }
  }, [isOpen, activeIndex, visibleItems, keyboardNav]);

  if (!isOpen) return null;

  const handleSelectCategory = (nextSlug: string) => {
    setSelectedCategory(nextSlug);
    requestAnimationFrame(() => {
      const btn = tabRefs.current.get(nextSlug);
      btn?.scrollIntoView?.({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    });
  };

  const triggerSelect = (product: QuickSearchProduct, buttonEl?: HTMLElement | null) => {
    let origin: { x: number; y: number } | null = null;
    if (buttonEl) {
      const thumb = buttonEl.querySelector('[data-search-thumb]') as HTMLElement | null;
      const target = thumb || buttonEl;
      const rect = target.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        origin = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
      }
    }
    onSelectProduct(product, origin);
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      if (visibleItems.length === 0) return;
      e.preventDefault();
      setKeyboardNav(true);
      setActiveIndex((prev) => (prev + 1) % visibleItems.length);
      return;
    }
    if (e.key === 'ArrowUp') {
      if (visibleItems.length === 0) return;
      e.preventDefault();
      setKeyboardNav(true);
      setActiveIndex((prev) => (prev - 1 + visibleItems.length) % visibleItems.length);
      return;
    }
    if (e.key === 'Enter') {
      const current = visibleItems[activeIndex];
      if (!current) return;
      e.preventDefault();
      triggerSelect(current, itemRefs.current[activeIndex]);
    }
  };

  const activeCategoryName =
    selectedCategory === 'all'
      ? null
      : categoryTabs.find((c) => c.slug === selectedCategory)?.name ?? null;

  const pillFocusClass =
    'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-1';

  return (
    <Dialog
      open
      onClose={onClose}
      initialFocus={inputRef}
      className="relative z-50"
    >
      <div
        className="fixed inset-0 z-40 bg-[#1f1710]/55 backdrop-blur-[3px] animate-fadeIn"
        aria-hidden="true"
      />

      <div className="fixed inset-0 z-50 flex items-start justify-center overflow-hidden p-2.5 sm:p-6 md:pt-10">
        <Dialog.Panel className="mx-auto flex max-h-[calc(100dvh-1.25rem)] w-full max-w-3xl flex-col overflow-hidden rounded-3xl bg-[#faf7f2] shadow-[0_28px_80px_-16px_rgba(38,26,15,0.45)] ring-1 ring-primary-900/10 sm:max-h-[86dvh]">
          {/* Верхняя шапка с полем ввода и быстрыми категориями */}
          <div className="shrink-0 border-b border-primary-200/70 bg-white px-4 pt-4 pb-3.5 sm:px-6 sm:pt-5 sm:pb-4">
            <div className="flex items-center gap-2.5">
              <div className="flex min-w-0 flex-1 items-center gap-3 rounded-2xl bg-[#faf7f2] px-4 py-3 ring-1 ring-primary-200/90 transition-all focus-within:bg-white focus-within:ring-2 focus-within:ring-primary-600 focus-within:shadow-sm">
                <Search className="h-5 w-5 shrink-0 text-primary-600" aria-hidden="true" />
                <input
                  ref={inputRef}
                  type="text"
                  inputMode="search"
                  enterKeyHint="search"
                  autoComplete="off"
                  autoFocus
                  role="combobox"
                  aria-expanded={visibleItems.length > 0}
                  aria-controls="quick-search-results"
                  aria-activedescendant={
                    keyboardNav && visibleItems[activeIndex]
                      ? `quick-search-option-${visibleItems[activeIndex]._id}`
                      : undefined
                  }
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={handleInputKeyDown}
                  placeholder={t(
                    'search.placeholder',
                    'Worauf haben Sie Lust? Pizza, Sushi, Zutaten…'
                  )}
                  aria-label={t('search.label', 'Gerichte durchsuchen')}
                  className="min-w-0 flex-1 bg-transparent text-base font-medium text-gray-900 placeholder:font-normal placeholder:text-gray-400 focus:outline-none"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery('');
                      inputRef.current?.focus();
                    }}
                    aria-label={t('search.clear', 'Suchfeld leeren')}
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gray-200/80 text-gray-600 transition-colors hover:bg-gray-300 hover:text-gray-900 ${pillFocusClass}`}
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label={t('search.close', 'Suche schließen')}
                title={t('search.close', 'Suche schließen')}
                className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#faf7f2] text-gray-600 ring-1 ring-primary-200/80 transition-colors hover:bg-primary-100/70 hover:text-gray-900 ${pillFocusClass}`}
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            {/* Быстрые пилюли категорий: на мобильных — плавная лента во всю ширину шапки,
                на планшетах/десктопе — аккуратный перенос по строкам без обрезки у края блока */}
            {categoryTabs.length > 0 && (
              <div className="scrollbar-hide -mx-4 mt-3 flex items-center gap-1.5 overflow-x-auto px-4 py-1 sm:mx-0 sm:mt-3.5 sm:flex-wrap sm:overflow-visible sm:px-0 sm:py-0">
                <button
                  ref={(el) => {
                    if (el) tabRefs.current.set('all', el);
                  }}
                  type="button"
                  onClick={() => handleSelectCategory('all')}
                  className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all sm:text-[13px] ${pillFocusClass} ${
                    selectedCategory === 'all'
                      ? 'bg-primary-600 text-white shadow-sm'
                      : 'bg-[#faf7f2] text-gray-700 ring-1 ring-inset ring-primary-200/80 hover:bg-primary-100/60'
                  }`}
                >
                  {!trimmedQuery && <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                  <span>
                    {trimmedQuery
                      ? t('category.all', 'Alle')
                      : t('search.popular_tab', 'Beliebt')}
                  </span>
                  {trimmedQuery && (
                    <span
                      className={`tabular-nums ${
                        selectedCategory === 'all' ? 'text-white/85' : 'text-gray-400'
                      }`}
                    >
                      {matchedByQuery.length}
                    </span>
                  )}
                </button>

                {categoryTabs.map((tab) => {
                  const active = selectedCategory === tab.slug;
                  return (
                    <button
                      key={tab.slug}
                      ref={(el) => {
                        if (el) tabRefs.current.set(tab.slug, el);
                      }}
                      type="button"
                      onClick={() =>
                        handleSelectCategory(selectedCategory === tab.slug ? 'all' : tab.slug)
                      }
                      className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all sm:text-[13px] ${pillFocusClass} ${
                        active
                          ? 'bg-primary-600 text-white shadow-sm'
                          : 'bg-[#faf7f2] text-gray-700 ring-1 ring-inset ring-primary-200/80 hover:bg-primary-100/60'
                      }`}
                    >
                      <span>{tab.name}</span>
                      {trimmedQuery && (
                        <span
                          className={`tabular-nums ${
                            active ? 'text-white/85' : 'text-gray-400'
                          }`}
                        >
                          {tab.count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Сетка карточек блюд */}
          <div
            id="quick-search-results"
            role="listbox"
            onMouseMove={() => {
              if (keyboardNav) setKeyboardNav(false);
            }}
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6 sm:py-5"
          >
            {loading && liveCatalog.length === 0 ? (
              <div className="py-16 text-center text-sm text-gray-500">
                <div className="mx-auto mb-3 h-8 w-8 animate-spin rounded-full border-2 border-primary-200 border-t-primary-600" />
                {t('search.loading', 'Speisekarte wird geladen…')}
              </div>
            ) : loadError && liveCatalog.length === 0 ? (
              <div className="py-16 text-center text-sm text-red-600">
                {t('search.error', 'Gerichte konnten nicht geladen werden.')}
              </div>
            ) : visibleItems.length === 0 ? (
              <div className="mx-auto max-w-md rounded-2xl bg-white px-6 py-12 text-center shadow-sm ring-1 ring-primary-900/5">
                <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-primary-50 text-primary-600">
                  <Search className="h-5 w-5" aria-hidden="true" />
                </div>
                <p className="break-words text-base font-bold text-gray-900">
                  {fillTemplate(
                    t('search.no_results', 'Keine Gerichte für „{query}“ gefunden'),
                    { query: trimmedQuery }
                  )}
                </p>
                <p className="mt-1.5 text-sm text-gray-500">
                  {t(
                    'search.no_results_hint',
                    'Probieren Sie einen anderen Namen oder eine Zutat wie Salami, Mozzarella oder Lachs.'
                  )}
                </p>
                {trimmedQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery('');
                      setSelectedCategory('all');
                      inputRef.current?.focus();
                    }}
                    className={`mt-5 inline-flex items-center rounded-full bg-primary-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-primary-700 ${pillFocusClass}`}
                  >
                    {t('search.reset', 'Beliebte Gerichte anzeigen')}
                  </button>
                )}
              </div>
            ) : (
              <>
                <div className="mb-3 flex items-center justify-between gap-2 px-0.5">
                  <h2 className="truncate text-xs font-bold uppercase tracking-wider text-primary-800/75">
                    {trimmedQuery
                      ? t('search.results_heading', 'Gefundene Gerichte')
                      : activeCategoryName || t('search.popular_heading', 'Beliebte Gerichte')}
                  </h2>
                  {trimmedQuery && (
                    <span className="shrink-0 text-xs font-medium tabular-nums text-gray-500">
                      {visibleItems.length}{' '}
                      {visibleItems.length === 1
                        ? t('cart.item_singular', 'Artikel')
                        : t('cart.item_plural', 'Artikel')}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 sm:gap-3">
                  {visibleItems.map((item, idx) => {
                    const isActive = idx === activeIndex;
                    const showKeyboardRing = keyboardNav && isActive;
                    const categoryId = extractProductCategoryId(item.category);
                    const visualKind = detectCategoryVisualKind(item.category);
                    const isBottleThumb = visualKind === 'wine' || visualKind === 'drink';
                    const cardBadgeLabel =
                      selectedCategory === 'all'
                        ? getProductCategoryLabel(item)
                        : getProductSubcategoryLabel(item);

                    const rawDesc = (item.description || '').trim();
                    const cleanDesc =
                      rawDesc && rawDesc.toLowerCase() !== (item.name || '').trim().toLowerCase()
                        ? rawDesc
                        : '';

                    const displayPrice = getProductDisplayPrice(item);
                    const hasSizes = hasConfiguredRegularSizes(item);

                    const blockedWorkshop = blockedWorkshopFor({
                      categoryId,
                      name: item.name,
                    });
                    const closedWindow = blockedWorkshop
                      ? null
                      : scheduleClosureFor({
                          categoryId,
                          subcategoryId: item.subcategoryId,
                        });
                    const unavailable = Boolean(blockedWorkshop || closedWindow);
                    const statusBadge = blockedWorkshop
                      ? badgeFor([blockedWorkshop]) || WORKSHOP_BLOCK_HEADLINE
                      : closedWindow
                      ? availabilityBadge(closedWindow)
                      : null;

                    return (
                      <button
                        key={item._id}
                        id={`quick-search-option-${item._id}`}
                        ref={(el) => {
                          itemRefs.current[idx] = el;
                        }}
                        type="button"
                        role="option"
                        aria-selected={isActive}
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={(e) => triggerSelect(item, e.currentTarget)}
                        className={`group flex min-w-0 w-full items-stretch gap-3.5 overflow-hidden rounded-2xl bg-white p-3 text-left transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 ${
                          showKeyboardRing
                            ? 'shadow-md ring-2 ring-primary-500'
                            : 'shadow-sm ring-1 ring-primary-900/[0.08] hover:shadow-md hover:ring-primary-300'
                        } ${unavailable ? 'opacity-65' : ''}`}
                      >
                        <div
                          data-search-thumb
                          className={`relative flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl ring-1 ring-inset ring-primary-900/[0.07] ${
                            item.image
                              ? isBottleThumb
                                ? 'bg-white p-1'
                                : 'bg-[#faf7f2]'
                              : 'bg-gradient-to-br from-primary-50 to-primary-100/80'
                          }`}
                        >
                          {item.image ? (
                            <SafeImage
                              src={item.image}
                              alt={item.name}
                              className={`h-full w-full transition-transform duration-300 group-hover:scale-105 ${
                                isBottleThumb ? 'object-contain' : 'object-cover'
                              }`}
                            />
                          ) : (
                            <CategoryFallbackIcon kind={visualKind} />
                          )}
                        </div>

                        <div className="flex min-w-0 flex-1 flex-col justify-between">
                          <div className="min-w-0">
                            {cardBadgeLabel && (
                              <span className="mb-0.5 block truncate text-[11px] font-semibold uppercase tracking-wide text-primary-600">
                                {cardBadgeLabel}
                              </span>
                            )}
                            <NoTranslate className="block line-clamp-2 break-words text-[14.5px] font-bold leading-snug text-gray-900">
                              {highlightDishName(item.name, trimmedQuery)}
                            </NoTranslate>
                            {cleanDesc && (
                              <p className="mt-0.5 line-clamp-1 break-words text-xs leading-relaxed text-gray-500">
                                {cleanDesc}
                              </p>
                            )}
                          </div>

                          <div className="mt-2 flex min-w-0 items-center justify-between gap-2">
                            {statusBadge ? (
                              <span className="min-w-0 truncate rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                                {statusBadge}
                              </span>
                            ) : (
                              <div className="flex min-w-0 items-baseline gap-1">
                                {hasSizes && (
                                  <span className="shrink-0 text-[11px] font-medium text-gray-400">
                                    {t('product_card.from', 'ab')}
                                  </span>
                                )}
                                <span className="truncate text-sm font-extrabold text-gray-900">
                                  {formatEuro(displayPrice)}
                                </span>
                              </div>
                            )}

                            <span
                              aria-hidden="true"
                              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-all ${
                                unavailable
                                  ? 'bg-gray-200 text-gray-500'
                                  : 'bg-primary-600 text-white shadow-sm group-hover:scale-105 group-hover:bg-primary-700'
                              }`}
                            >
                              <Plus className="h-4 w-4 stroke-[2.5]" />
                            </span>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </Dialog.Panel>
      </div>
    </Dialog>
  );
}
