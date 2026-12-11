"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import dynamic from 'next/dynamic';
import { cachedJson } from '../client-cache';
import { MINI_BOX_CATEGORY_SLUG } from '../mini-pizza-box';
import {
  QUICK_SEARCH_CATALOG_URL,
  buildQuickSearchIndex,
  extractProductCategoryId,
  type QuickSearchIndexedItem,
  type QuickSearchProduct,
} from '../products/quick-search';
import { useKitchenBlocks } from './KitchenBlocksContext';
import { QuickSearchModal } from '../../components/search/QuickSearchModal';
import { useHalloween } from '../../components/halloween/HalloweenProvider';
import { setHalloweenProductOpen } from '../../components/halloween/bus';

// Тяжёлые конфигураторы товара подгружаем по требованию, а само окно поиска
// подключено синхронно, чтобы открываться за 0 мс с первой нажатой буквы.
const LazyProductModal = dynamic(() => import('../../components/ProductModal'), {
  ssr: false,
});
const LazyMiniPizzaBoxBuilder = dynamic(
  () =>
    import('../../components/mini-pizza-box/MiniPizzaBoxBuilder').then(
      (m) => m.MiniPizzaBoxBuilder
    ),
  { ssr: false }
);

interface QuickSearchContextValue {
  isOpen: boolean;
  openQuickSearch: (initialQuery?: string) => void;
  closeQuickSearch: () => void;
  prefetchCatalog: () => void;
}

const NOOP_QUICK_SEARCH: QuickSearchContextValue = {
  isOpen: false,
  openQuickSearch: () => {},
  closeQuickSearch: () => {},
  prefetchCatalog: () => {},
};

const QuickSearchContext = createContext<QuickSearchContextValue>(NOOP_QUICK_SEARCH);

export function useQuickSearch(): QuickSearchContextValue {
  return useContext(QuickSearchContext);
}

interface SelectedProductState {
  product: QuickSearchProduct;
  origin: { x: number; y: number } | null;
}

export function QuickSearchProvider({ children }: { children: ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  const [initialQuery, setInitialQuery] = useState('');
  const [selected, setSelected] = useState<SelectedProductState | null>(null);

  const [catalog, setCatalog] = useState<QuickSearchProduct[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogError, setCatalogError] = useState(false);

  const halloween = useHalloween();
  const {
    blockedWorkshopFor,
    showNotice,
    scheduleClosureFor,
    showScheduleNotice,
    isProductSoldOut,
  } = useKitchenBlocks();

  const hasCatalogRef = useRef(false);

  const loadCatalog = useCallback(() => {
    if (!hasCatalogRef.current) {
      setCatalogLoading(true);
    }
    setCatalogError(false);

    return cachedJson<{ success?: boolean; products?: QuickSearchProduct[] }>(
      QUICK_SEARCH_CATALOG_URL
    )
      .then((data) => {
        if (data?.success && Array.isArray(data.products)) {
          hasCatalogRef.current = data.products.length > 0;
          setCatalog(data.products);
        } else {
          setCatalogError(true);
        }
      })
      .catch(() => {
        setCatalogError(true);
      })
      .finally(() => {
        setCatalogLoading(false);
      });
  }, []);

  const prefetchCatalog = useCallback(() => {
    if (!hasCatalogRef.current) {
      loadCatalog();
    }
  }, [loadCatalog]);

  // Фоновый прогрев каталога сразу после отрисовки страницы: когда гость кликнет
  // в поиск и введёт первую букву/цифру, список и индекс УЖЕ лежат в памяти (0 мс).
  useEffect(() => {
    const timer = window.setTimeout(() => {
      loadCatalog();
    }, 350);
    return () => window.clearTimeout(timer);
  }, [loadCatalog]);

  // Подхватываем свежие данные при открытии (если кэш старше минуты — обновится).
  useEffect(() => {
    if (isOpen) {
      loadCatalog();
    }
  }, [isOpen, loadCatalog]);

  const liveCatalog = useMemo(
    () => catalog.filter((p) => !isProductSoldOut(p._id)),
    [catalog, isProductSoldOut]
  );

  // Поисковый индекс строится заранее один раз при изменении каталога.
  const prebuiltIndex = useMemo<QuickSearchIndexedItem[]>(
    () => buildQuickSearchIndex(liveCatalog),
    [liveCatalog]
  );

  const openQuickSearch = useCallback((query = '') => {
    setInitialQuery(query);
    setIsOpen(true);
  }, []);

  const closeQuickSearch = useCallback(() => {
    setIsOpen(false);
  }, []);

  // Пауза ночных Halloween-эффектов, пока открыто окно поиска или карточка товара из него.
  useEffect(() => {
    if (!halloween.night || (!isOpen && !selected)) return;
    setHalloweenProductOpen(true);
    return () => setHalloweenProductOpen(false);
  }, [halloween.night, isOpen, selected]);

  const handleSelectProduct = useCallback(
    (product: QuickSearchProduct, origin: { x: number; y: number } | null) => {
      const categoryId = extractProductCategoryId(product.category);
      const blockedWorkshop = blockedWorkshopFor({
        categoryId,
        name: product.name,
      });
      if (blockedWorkshop) {
        setIsOpen(false);
        showNotice([blockedWorkshop]);
        return;
      }

      const closedWindow = scheduleClosureFor({
        categoryId,
        subcategoryId: product.subcategoryId,
      });
      if (closedWindow) {
        setIsOpen(false);
        showScheduleNotice(closedWindow);
        return;
      }

      setIsOpen(false);
      setSelected({ product, origin });
    },
    [blockedWorkshopFor, showNotice, scheduleClosureFor, showScheduleNotice]
  );

  const value = useMemo<QuickSearchContextValue>(
    () => ({
      isOpen,
      openQuickSearch,
      closeQuickSearch,
      prefetchCatalog,
    }),
    [isOpen, openQuickSearch, closeQuickSearch, prefetchCatalog]
  );

  const selectedProduct = selected?.product ?? null;
  const isMiniBox =
    selectedProduct != null &&
    typeof selectedProduct.category === 'object' &&
    selectedProduct.category?.slug === MINI_BOX_CATEGORY_SLUG;

  return (
    <QuickSearchContext.Provider value={value}>
      {children}

      <QuickSearchModal
        isOpen={isOpen}
        initialQuery={initialQuery}
        preloadedProducts={liveCatalog}
        prebuiltIndex={prebuiltIndex}
        externalLoading={catalogLoading}
        externalError={catalogError}
        onClose={closeQuickSearch}
        onSelectProduct={handleSelectProduct}
      />

      {selectedProduct &&
        (isMiniBox ? (
          <LazyMiniPizzaBoxBuilder
            isOpen
            onClose={() => setSelected(null)}
            product={{
              id: selectedProduct._id,
              name: selectedProduct.name,
              image: selectedProduct.image || '',
              categoryId: extractProductCategoryId(selectedProduct.category),
            }}
          />
        ) : (
          <LazyProductModal
            isOpen
            onClose={() => setSelected(null)}
            productId={selectedProduct._id}
            origin={selected?.origin ?? null}
            preview={{
              name: selectedProduct.name,
              image: selectedProduct.image,
            }}
          />
        ))}
    </QuickSearchContext.Provider>
  );
}
