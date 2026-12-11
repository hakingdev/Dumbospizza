import { readSubcategories, type Subcategory } from '../categories/subcategories';
import {
  getOrderableSizes,
  hasNoActiveRegularSizes,
  type ProductSizeLike,
} from '../product-pricing';

export const QUICK_SEARCH_CATALOG_URL = '/api/products?available=true';

export interface QuickSearchCategoryRef {
  _id?: string;
  id?: string;
  name?: string;
  slug?: string;
  order?: number;
  subcategories?: Subcategory[];
}

export interface QuickSearchProduct {
  _id: string;
  name: string;
  description?: string;
  basePrice: number;
  sizes?: ProductSizeLike[];
  image?: string;
  category?: QuickSearchCategoryRef | string | null;
  subcategoryId?: string | null;
  featured?: boolean;
  available?: boolean;
  valentinePromo?: boolean;
}

/**
 * Предварительно проиндексированный товар.
 * Нормализация строк (NFD, умлауты, регулярки, разбиение на слова) выполняется
 * ОДИН раз при загрузке каталога, чтобы поиск при вводе каждой буквы/цифры
 * работал за доли миллисекунды (< 0.2 мс) без debounce.
 */
export interface QuickSearchIndexedItem {
  product: QuickSearchProduct;
  categoryOrder: number;
  nameFolded: string;
  nameStripped: string;
  nameWordsFolded: string[];
  nameWordsStripped: string[];
  catFolded: string;
  catStripped: string;
  catWordsFolded: string[];
  catWordsStripped: string[];
  sizesFolded: string;
  sizesWordsFolded: string[];
  descFolded: string;
  descStripped: string;
  descWordsFolded: string[];
  descWordsStripped: string[];
}

export function extractProductCategoryId(
  category: QuickSearchProduct['category']
): string | undefined {
  if (category && typeof category === 'object') {
    return category._id || category.id;
  }
  return undefined;
}

/**
 * Транслитерация немецких умлаутов (ä -> ae, ö -> oe, ü -> ue, ß -> ss)
 * + очистка акцентов (é -> e) и знаков препинания.
 */
export function foldGermanSearchText(input: string): string {
  return String(input || '')
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9а-яё]+/gi, ' ')
    .trim();
}

/**
 * Снятие диакритики без вставки "e" (ä -> a, ö -> o, ü -> u, ß -> ss),
 * чтобы запрос "kase" тоже находил "Käse".
 */
export function stripSearchDiacritics(input: string): string {
  return String(input || '')
    .toLowerCase()
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9а-яё]+/gi, ' ')
    .trim();
}

/** Разбивает запрос на токены по пробелам и разделителям (включая дефис и запятую в "0,33" / "süß-sauer"). */
export function tokenizeSearchQuery(query: string): string[] {
  const cleaned = String(query || '').trim();
  if (!cleaned) return [];
  return cleaned
    .split(/[\s,;/+|\\-]+/)
    .map((part) => part.trim())
    .filter(Boolean);
}

/** Возвращает название подкатегории блюда, если она задана. */
export function getProductSubcategoryLabel(product: QuickSearchProduct): string {
  const cat = product.category;
  if (!cat || typeof cat === 'string' || !product.subcategoryId) return '';
  const sub = readSubcategories(cat).find((s) => s.id === product.subcategoryId);
  return sub?.name || '';
}

/** Читаемая подпись категории («Pizza» или «MakiLove · Philadelphia»). */
export function getProductCategoryLabel(product: QuickSearchProduct): string {
  const cat = product.category;
  if (!cat) return '';
  if (typeof cat === 'string') return cat;

  const categoryName = cat.name || cat.slug || '';
  const subName = getProductSubcategoryLabel(product);
  if (!subName) return categoryName;
  return categoryName ? `${categoryName} · ${subName}` : subName;
}

export function isOrderableInCatalog(product: QuickSearchProduct): boolean {
  if (product.available === false) return false;
  if (hasNoActiveRegularSizes(product)) return false;
  return true;
}

function categoryOrderOf(product: QuickSearchProduct): number {
  const cat = product.category;
  if (cat && typeof cat === 'object' && typeof cat.order === 'number') {
    return cat.order;
  }
  return 9999;
}

function splitWords(normalizedText: string): string[] {
  return normalizedText ? normalizedText.split(' ') : [];
}

/** Строит быстрый поисковый индекс по массиву товаров (вызывать в useMemo один раз). */
export function buildQuickSearchIndex(
  products: QuickSearchProduct[]
): QuickSearchIndexedItem[] {
  const index: QuickSearchIndexedItem[] = [];

  for (const product of products) {
    if (!isOrderableInCatalog(product)) continue;

    const nameFolded = foldGermanSearchText(product.name);
    const nameStripped = stripSearchDiacritics(product.name);

    const catLabel = getProductCategoryLabel(product);
    const catFolded = foldGermanSearchText(catLabel);
    const catStripped = stripSearchDiacritics(catLabel);

    const sizesRaw = getOrderableSizes(product)
      .map((s) => `${s.name || ''} ${s.label || ''}`)
      .join(' ');
    const sizesFolded = foldGermanSearchText(sizesRaw);

    const descFolded = foldGermanSearchText(product.description || '');
    const descStripped = stripSearchDiacritics(product.description || '');

    index.push({
      product,
      categoryOrder: categoryOrderOf(product),
      nameFolded,
      nameStripped,
      nameWordsFolded: splitWords(nameFolded),
      nameWordsStripped: splitWords(nameStripped),
      catFolded,
      catStripped,
      catWordsFolded: splitWords(catFolded),
      catWordsStripped: splitWords(catStripped),
      sizesFolded,
      sizesWordsFolded: splitWords(sizesFolded),
      descFolded,
      descStripped,
      descWordsFolded: splitWords(descFolded),
      descWordsStripped: splitWords(descStripped),
    });
  }

  return index;
}

/** Подборка популярных блюд, пока пользователь ещё ничего не ввёл. */
export function getSuggestedProducts(
  products: QuickSearchProduct[],
  limit = 8
): QuickSearchProduct[] {
  return products
    .filter(isOrderableInCatalog)
    .slice()
    .sort((a, b) => {
      const featDiff = Number(Boolean(b.featured)) - Number(Boolean(a.featured));
      if (featDiff !== 0) return featDiff;
      const orderDiff = categoryOrderOf(a) - categoryOrderOf(b);
      if (orderDiff !== 0) return orderDiff;
      return (a.name || '').localeCompare(b.name || '');
    })
    .slice(0, limit);
}

type MatchKind = 'prefix' | 'word' | 'substring' | null;

function scorePreindexedField(
  fieldText: string,
  fieldWords: string[],
  tokenVariant: string
): MatchKind {
  if (!fieldText || !tokenVariant) return null;
  if (fieldText.startsWith(tokenVariant)) return 'prefix';
  for (const word of fieldWords) {
    if (word.startsWith(tokenVariant)) return 'word';
  }
  // Для одиночной буквы/цифры ("p", "4") ищем по началу названия или слова,
  // чтобы по первой букве не всплывали случайные блюда, где эта буква в середине описания.
  if (tokenVariant.length === 1) return null;
  if (fieldText.includes(tokenVariant)) return 'substring';
  return null;
}

function bestIndexedMatch(
  foldedField: string,
  foldedWords: string[],
  strippedField: string,
  strippedWords: string[],
  foldedToken: string,
  strippedToken: string
): MatchKind {
  const m1 = scorePreindexedField(foldedField, foldedWords, foldedToken);
  const m2 = scorePreindexedField(strippedField, strippedWords, strippedToken);

  if (m1 === 'prefix' || m2 === 'prefix') return 'prefix';
  if (m1 === 'word' || m2 === 'word') return 'word';
  if (m1 === 'substring' || m2 === 'substring') return 'substring';
  return null;
}

/** Мгновенный поиск по уже построенному индексу — работает с 1-й буквы или цифры. */
export function searchIndexedProducts(
  index: QuickSearchIndexedItem[],
  query: string,
  limit = 24
): QuickSearchProduct[] {
  const rawTokens = tokenizeSearchQuery(query);
  if (rawTokens.length === 0) return [];

  const preparedTokens = rawTokens.map((raw) => ({
    folded: foldGermanSearchText(raw),
    stripped: stripSearchDiacritics(raw),
  }));

  if (preparedTokens.some((t) => !t.folded && !t.stripped)) {
    return [];
  }

  const scored: Array<{ entry: QuickSearchIndexedItem; score: number }> = [];

  for (const entry of index) {
    let totalScore = 0;
    let allMatched = true;

    for (const token of preparedTokens) {
      const nameMatch = bestIndexedMatch(
        entry.nameFolded,
        entry.nameWordsFolded,
        entry.nameStripped,
        entry.nameWordsStripped,
        token.folded,
        token.stripped
      );
      if (nameMatch === 'prefix') {
        totalScore += 120;
        continue;
      }
      if (nameMatch === 'word') {
        totalScore += 80;
        continue;
      }
      if (nameMatch === 'substring') {
        totalScore += 50;
        continue;
      }

      const catMatch = bestIndexedMatch(
        entry.catFolded,
        entry.catWordsFolded,
        entry.catStripped,
        entry.catWordsStripped,
        token.folded,
        token.stripped
      );
      if (catMatch) {
        totalScore += 35;
        continue;
      }

      const sizeMatch = scorePreindexedField(
        entry.sizesFolded,
        entry.sizesWordsFolded,
        token.folded
      );
      if (sizeMatch) {
        totalScore += 25;
        continue;
      }

      const descMatch = bestIndexedMatch(
        entry.descFolded,
        entry.descWordsFolded,
        entry.descStripped,
        entry.descWordsStripped,
        token.folded,
        token.stripped
      );
      if (descMatch) {
        totalScore += 20;
        continue;
      }

      allMatched = false;
      break;
    }

    if (allMatched) {
      if (entry.product.featured) totalScore += 5;
      scored.push({ entry, score: totalScore });
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const orderDiff = a.entry.categoryOrder - b.entry.categoryOrder;
    if (orderDiff !== 0) return orderDiff;
    return (a.entry.product.name || '').localeCompare(b.entry.product.name || '');
  });

  return scored.slice(0, limit).map((item) => item.entry.product);
}

/** Быстрый поиск по массиву товаров (обёртка над индексом). */
export function quickSearchProducts(
  products: QuickSearchProduct[],
  query: string,
  limit = 24
): QuickSearchProduct[] {
  return searchIndexedProducts(buildQuickSearchIndex(products), query, limit);
}
