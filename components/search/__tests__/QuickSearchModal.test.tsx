import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import de from '../../../public/locales/de/common.json';
import { invalidateClientCache } from '../../../lib/client-cache';

const tDe = (k: string, fb?: string) =>
  (k.split('.').reduce<any>((o, p) => (o == null ? o : o[p]), de) as string) ?? fb ?? k;

vi.mock('../../../lib/contexts/LanguageContext', () => ({
  useLanguage: () => ({ language: 'de' }),
}));

vi.mock('../../../lib/i18n', () => ({
  loadTranslation: async () => ({ t: tDe }),
}));

vi.mock('../../../lib/products/prefetch', () => ({
  prefetchProduct: vi.fn(),
}));

const openedProductIds: string[] = [];
vi.mock('../../ProductModal', () => ({
  default: ({ isOpen, productId }: { isOpen: boolean; productId: string }) =>
    isOpen ? <div data-testid="mock-product-modal">ProductModal:{productId}</div> : null,
}));

vi.mock('../../mini-pizza-box/MiniPizzaBoxBuilder', () => ({
  MiniPizzaBoxBuilder: ({ isOpen, product }: any) =>
    isOpen ? <div data-testid="mock-minibox-modal">MiniBox:{product.id}</div> : null,
}));

vi.mock('next/link', () => ({
  default: ({ children, href }: any) => <a href={href}>{children}</a>,
}));
vi.mock('next/navigation', () => ({
  usePathname: () => '/',
}));
vi.mock('../../../lib/contexts/CartContext', () => ({
  useCart: () => ({ cartItemsCount: 0, state: { items: [] } }),
}));
vi.mock('../../cart/CartModal', () => ({ CartModal: () => null }));

import { QuickSearchModal } from '../QuickSearchModal';
import { QuickSearchProvider, useQuickSearch } from '../../../lib/contexts/QuickSearchContext';
import { Header } from '../../header';

const MOCK_PRODUCTS = [
  {
    _id: 'prod_1',
    name: 'Pizza Vier Käse',
    description: 'Mozzarella, Gorgonzola, Gouda, Parmesan',
    basePrice: 10.5,
    sizes: [
      { name: '28 cm', price: 10.5, active: true },
      { name: '33 cm', price: 12.9, active: true },
    ],
    image: '',
    category: { _id: 'cat_1', name: 'Pizza', slug: 'pizza', order: 1 },
    featured: true,
    available: true,
  },
  {
    _id: 'prod_2',
    name: 'Alaska Roll',
    description: 'Frischer Lachs und Avocado',
    basePrice: 9.9,
    image: '',
    category: { _id: 'cat_2', name: 'MakiLove Sushi', slug: 'makilove-sushi', order: 2 },
    featured: false,
    available: true,
  },
  {
    _id: 'prod_3',
    name: 'Spritz Rosa 0,33l',
    description: 'Spritz Rosa 0,33l',
    basePrice: 5.0,
    image: '',
    category: { _id: 'cat_3', name: 'Wein', slug: 'wein', order: 8 },
    featured: false,
    available: true,
  },
];

beforeEach(() => {
  openedProductIds.length = 0;
  invalidateClientCache();
  global.fetch = vi.fn(() =>
    Promise.resolve({
      ok: true,
      json: () => Promise.resolve({ success: true, products: MOCK_PRODUCTS }),
    })
  ) as any;
});

describe('QuickSearchModal', () => {
  it('показывает популярные блюда при открытии и мгновенно фильтрует по запросу', async () => {
    const onSelect = vi.fn();
    render(
      <QuickSearchModal
        isOpen
        onClose={() => {}}
        onSelectProduct={onSelect}
      />
    );

    await screen.findByText('Pizza Vier Käse');
    expect(screen.getByText('Beliebte Gerichte')).toBeTruthy();

    const input = screen.getByRole('combobox');
    fireEvent.change(input, { target: { value: 'lachs' } });

    await waitFor(() => {
      expect(screen.queryByText('Pizza Vier Käse')).toBeNull();
      expect(screen.getByText('Alaska Roll')).toBeTruthy();
    });
  });

  it('поддерживает навигацию стрелками ↑/↓ и выбор по Enter', async () => {
    const onSelect = vi.fn();
    render(
      <QuickSearchModal
        isOpen
        onClose={() => {}}
        onSelectProduct={onSelect}
      />
    );

    await screen.findByText('Pizza Vier Käse');
    const input = screen.getByRole('combobox');

    // Стрелка вниз переключает фокус со строки 0 (Pizza Vier Käse) на строку 1 (Alaska Roll)
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect.mock.calls[0][0]._id).toBe('prod_2');
  });

  it('фильтрует блюда в один тап по пилюлям категорий без ввода текста', async () => {
    render(
      <QuickSearchModal
        isOpen
        onClose={() => {}}
        onSelectProduct={() => {}}
      />
    );

    await screen.findByText('Pizza Vier Käse');

    // Кликаем по пилюле категории «MakiLove Sushi»
    fireEvent.click(screen.getByRole('button', { name: 'MakiLove Sushi' }));

    await waitFor(() => {
      expect(screen.queryByText('Pizza Vier Käse')).toBeNull();
      expect(screen.getByText('Alaska Roll')).toBeTruthy();
    });
  });

  it('показывает пустое состояние и кнопку сброса, если ничего не найдено', async () => {
    render(
      <QuickSearchModal
        isOpen
        onClose={() => {}}
        onSelectProduct={() => {}}
      />
    );

    await screen.findByText('Pizza Vier Käse');
    const input = screen.getByRole('combobox');
    fireEvent.change(input, { target: { value: 'ananasxyz' } });

    await screen.findByText(/Keine Gerichte für „ananasxyz“ gefunden/);
    fireEvent.click(screen.getByRole('button', { name: /Beliebte Gerichte anzeigen/i }));
    expect(await screen.findByText('Pizza Vier Käse')).toBeTruthy();
  });

  it('не дублирует название в описании, скрывает избыточный бейдж категории внутри выбранного таба и не ставит 🍕 на вино', async () => {
    render(
      <QuickSearchModal
        isOpen
        onClose={() => {}}
        onSelectProduct={() => {}}
      />
    );

    await screen.findByText('Pizza Vier Käse');

    // По умолчанию первая карточка не подсвечена жирной клавиатурной рамкой ring-2
    const firstOption = screen.getAllByRole('option')[0];
    expect(firstOption.className).not.toContain('ring-2 ring-primary-500');

    // Переключаемся на таб «Wein»
    fireEvent.click(screen.getByRole('button', { name: 'Wein' }));

    const wineOption = await screen.findByRole('option', { name: /Spritz Rosa 0,33l/i });
    // Название встречается ровно один раз (дублирующее описание скрыто)
    expect(screen.getAllByText('Spritz Rosa 0,33l')).toHaveLength(1);
    // Нет эмодзи пиццы на карточке вина без фото
    expect(wineOption.textContent).not.toContain('🍕');
  });
});

function TriggerProbe() {
  const { openQuickSearch } = useQuickSearch();
  return (
    <button type="button" onClick={() => openQuickSearch()}>
      OpenSearchProbe
    </button>
  );
}

describe('QuickSearchProvider — открытие поиска и переход в ProductModal', () => {
  it('открывается по кнопке, не перехватывает Ctrl+K и при выборе блюда открывает ProductModal', async () => {
    render(
      <QuickSearchProvider>
        <TriggerProbe />
      </QuickSearchProvider>
    );

    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    expect(screen.queryByRole('combobox')).toBeNull();

    fireEvent.click(screen.getByText('OpenSearchProbe'));

    const dish = await screen.findByText('Pizza Vier Käse');
    fireEvent.click(dish);

    await waitFor(() => {
      expect(screen.getByTestId('mock-product-modal').textContent).toBe('ProductModal:prod_1');
    });
  });

  it('открывается по клику или вводу первой буквы прямо в поле поиска Header', async () => {
    render(
      <QuickSearchProvider>
        <Header />
      </QuickSearchProvider>
    );

    const headerInput = await screen.findByPlaceholderText('Pizza, Sushi suchen…');
    fireEvent.change(headerInput, { target: { value: 'a' } });

    const modalInput = (await screen.findByRole('combobox')) as HTMLInputElement;
    expect(modalInput.value).toBe('a');

    const option = await screen.findByRole('option', { name: /Alaska Roll/i });
    expect(option.querySelector('mark')?.textContent).toBe('A');
  });
});
