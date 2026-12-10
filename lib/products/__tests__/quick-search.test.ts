import { describe, expect, it } from 'vitest';
import {
  foldGermanSearchText,
  getProductCategoryLabel,
  getSuggestedProducts,
  quickSearchProducts,
  stripSearchDiacritics,
  type QuickSearchProduct,
} from '../quick-search';

const pizzaCat = {
  _id: 'cat_pizza',
  name: 'Pizza',
  slug: 'pizza',
  order: 1,
};

const sushiCat = {
  _id: 'cat_sushi',
  name: 'MakiLove Sushi',
  slug: 'makilove-sushi',
  order: 2,
  subcategories: [
    { id: 'sub_phila', name: 'Philadelphia', order: 0 },
    { id: 'sub_cali', name: 'California', order: 1 },
  ],
};

const drinksCat = {
  _id: 'cat_drinks',
  name: 'Getränke',
  slug: 'drinks',
  order: 5,
};

const CATALOG: QuickSearchProduct[] = [
  {
    _id: 'p1',
    name: 'Pizza Vier Käse',
    description: 'Mit Mozzarella, Gorgonzola, Gouda und Parmesan',
    basePrice: 10.5,
    category: pizzaCat,
    featured: true,
  },
  {
    _id: 'p2',
    name: 'Pizza Diavolo',
    description: 'Scharfe Salami, Jalapeños und Käse',
    basePrice: 11.0,
    category: pizzaCat,
  },
  {
    _id: 'p3',
    name: 'Alaska Roll',
    description: 'Frischer Lachs, Avocado und Frischkäse',
    basePrice: 9.9,
    category: sushiCat,
    subcategoryId: 'sub_phila',
    featured: true,
  },
  {
    _id: 'p4',
    name: 'Lachs Nigiri',
    description: 'Reis mit frischem Lachs',
    basePrice: 5.5,
    category: sushiCat,
  },
  {
    _id: 'p5',
    name: 'Süß-Sauer Dip',
    description: 'Klassische Sauce',
    basePrice: 1.5,
    category: drinksCat,
  },
  {
    _id: 'p6',
    name: '4er Mini Pizza Box',
    description: 'Vier kleine Pizzen nach Wahl',
    basePrice: 16.9,
    sizes: [{ name: '33 cm', price: 16.9, active: true }],
    category: pizzaCat,
  },
  {
    _id: 'p_sold_out',
    name: 'Pizza Trüffel',
    description: 'Trüffelcreme',
    basePrice: 14,
    available: false,
    category: pizzaCat,
  },
  {
    _id: 'p_no_sizes',
    name: 'Pizza Calzone',
    description: 'Gefüllte Pizza',
    basePrice: 12,
    sizes: [{ name: '33 cm', price: 12, active: false }],
    category: pizzaCat,
  },
];

describe('quick-search — нормализация немецкого текста', () => {
  it('обрабатывает умлауты, ß и акценты', () => {
    expect(foldGermanSearchText('Vier Käse & Süß-Sauer!')).toBe('vier kaese suess sauer');
    expect(stripSearchDiacritics('Jalapeños & Käse')).toBe('jalapenos kase');
  });

  it('собирает подпись категории вместе с подкатегорией', () => {
    expect(getProductCategoryLabel(CATALOG[0])).toBe('Pizza');
    expect(getProductCategoryLabel(CATALOG[2])).toBe('MakiLove Sushi · Philadelphia');
  });
});

describe('quickSearchProducts — поиск и ранжирование', () => {
  it('находит «Käse» по всем трём вариантам ввода: käse, kaese, kase', () => {
    expect(quickSearchProducts(CATALOG, 'käse')[0]._id).toBe('p1');
    expect(quickSearchProducts(CATALOG, 'kaese')[0]._id).toBe('p1');
    expect(quickSearchProducts(CATALOG, 'kase')[0]._id).toBe('p1');
  });

  it('находит ß через ss и акценты без диакритики (jalapeno)', () => {
    expect(quickSearchProducts(CATALOG, 'suess').map((p) => p._id)).toEqual(['p5']);
    expect(quickSearchProducts(CATALOG, 'jalapeno').map((p) => p._id)).toEqual(['p2']);
  });

  it('ищет по всем словам запроса одновременно (AND) с учётом категории и состава', () => {
    // «sushi lachs»: оба товара из MakiLove Sushi и содержат Lachs, но «Lachs Nigiri»
    // содержит слово в НАЗВАНИИ, поэтому обязан стоять выше «Alaska Roll» (где Lachs в описании).
    const res = quickSearchProducts(CATALOG, 'sushi lachs');
    expect(res.map((p) => p._id)).toEqual(['p4', 'p3']);
  });

  it('находит блюда по названию подкатегории', () => {
    const res = quickSearchProducts(CATALOG, 'philadelphia');
    expect(res.map((p) => p._id)).toEqual(['p3']);
  });

  it('исключает товары с available=false и товары, у которых выключены все размеры', () => {
    expect(quickSearchProducts(CATALOG, 'trüffel')).toEqual([]);
    expect(quickSearchProducts(CATALOG, 'calzone')).toEqual([]);
  });

  it('моментально ищет уже с первой введённой буквы или цифры (и по размерам)', () => {
    // Одиночная буква «l» находит «Lachs Nigiri» (начало названия) и «Alaska Roll» (слово Lachs в составе)
    const byLetter = quickSearchProducts(CATALOG, 'l');
    expect(byLetter[0]._id).toBe('p4');

    // Одиночная цифра «4» сразу находит «4er Mini Pizza Box»
    const byDigit = quickSearchProducts(CATALOG, '4');
    expect(byDigit.map((p) => p._id)).toEqual(['p6']);

    // Цифры размера «33» находят блюдо с активным размером 33 cm
    const bySize = quickSearchProducts(CATALOG, '33');
    expect(bySize.map((p) => p._id)).toEqual(['p6']);
  });

  it('возвращает пустой массив на пустой или пунктуационный запрос', () => {
    expect(quickSearchProducts(CATALOG, '   ')).toEqual([]);
    expect(quickSearchProducts(CATALOG, '---')).toEqual([]);
  });
});

describe('getSuggestedProducts — рекомендации при пустом вводе', () => {
  it('ставит featured-позиции первыми, соблюдает порядок категорий и скрывает недоступные', () => {
    const suggested = getSuggestedProducts(CATALOG, 10);
    expect(suggested.map((p) => p._id)).toEqual(['p1', 'p3', 'p6', 'p2', 'p4', 'p5']);
  });
});
