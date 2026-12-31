"use client";

import { useState, useEffect, useCallback, useRef } from 'react';
import { Dialog } from '@headlessui/react';
import { AnimatePresence, motion } from 'motion/react';
import { AddedDeltaChip, PizzaStage, SelectionPop } from './product-modal-motion';
import CountingAmount from './CountingAmount';
import { X, Plus, Minus, ShoppingCart, Check } from 'lucide-react';
import { useCart } from '../lib/contexts/CartContext';
import { useKitchenBlocks } from '../lib/contexts/KitchenBlocksContext';
import { WORKSHOP_BLOCK_HEADLINE } from '../lib/kitchen/workshops';
import { availabilityBadge } from '../lib/categories/availability';
import { useLanguage } from '../lib/contexts/LanguageContext';
import { loadTranslation } from '../lib/i18n';
import { normalizeObjectId } from '../lib/normalize-id';
import {
  getOrderableSizes,
  getSizePrice,
  hasNoActiveRegularSizes,
} from '../lib/product-pricing';
import { ProductPromotionsBanner } from './promotions/PromotionBadges';
import { readCategoryId } from './promotions/PromotionBadgesContext';
import { SafeImage } from './SafeImage';
import { NoTranslate } from './NoTranslate';
import { formatEuro } from '../lib/format-euro';
import { emitHalloweenDrip, HW_DRIP_HOLD_MS } from './halloween/bus';
import { loadProduct } from '../lib/products/prefetch';

interface Extra {
  name: string;
  price: number;
}

interface Size {
  id: string;
  variationId?: string;
  name: string;
  label?: string;
  price?: number;
  // legacy
  size?: string;
  priceModifier?: number;
}

interface OptionItem {
  _id: string;
  name: string;
  price: number;
}

interface OptionGroup {
  _id: string;
  name: string;
  required: boolean;
  minSelect: number;
  maxSelect: number;
  optionIds: OptionItem[];
}

interface Product {
  _id: string;
  name: string;
  description: string;
  basePrice: number;
  image: string;
  available: boolean;
  category?: string;
  subcategoryId?: string | null;
  extras?: {
    toppings?: Extra[];
    sauces?: Extra[];
    sides?: Extra[];
  };
  optionGroupIds?: OptionGroup[];
  sizes?: Size[];
}

interface ProductModalProps {
  isOpen: boolean;
  onClose: () => void;
  productId: string;
  /** Центр карточки, по которой нажали (координаты окна): окно раскрывается из неё. */
  origin?: { x: number; y: number } | null;
  /** То, что уже известно с карточки, — показываем сразу, пока грузятся опции. */
  preview?: { name: string; image?: string } | null;
}

export default function ProductModal({ isOpen, onClose, productId, origin, preview }: ProductModalProps) {
  const [product, setProduct] = useState<Product | null>(null);
  const [loading, setLoading] = useState(true);
  const [quantity, setQuantity] = useState(1);
  const [selectedSize, setSelectedSize] = useState<Size | null>(null);
  const [selectedToppings, setSelectedToppings] = useState<Extra[]>([]);
  const [selectedSauces, setSelectedSauces] = useState<Extra[]>([]);
  const [selectedSides, setSelectedSides] = useState<Extra[]>([]);
  // выбранные опции по группам: { [groupId]: OptionItem[] }
  const [selectedOptions, setSelectedOptions] = useState<Record<string, OptionItem[]>>({});
  const [optionError, setOptionError] = useState<string>('');

  // Окно растёт из карточки, по которой нажали, и сворачивается обратно в неё.
  // Callback-ref, а не эффект: панель живёт в портале и появляется в DOM, когда
  // захочет Headless UI. Размер — offsetWidth/Height (без transform), центр — из
  // rect: при масштабе вокруг центра он не смещается.
  const panelRef = useCallback(
    (el: HTMLDivElement | null) => {
      if (!el || !origin) return;
      const rect = el.getBoundingClientRect();
      const left = rect.left + rect.width / 2 - el.offsetWidth / 2;
      const top = rect.top + rect.height / 2 - el.offsetHeight / 2;
      el.style.transformOrigin = `${origin.x - left}px ${origin.y - top}px`;
    },
    [origin]
  );
  const { addItem } = useCart();
  const { blockedWorkshopFor, messageFor, showNotice, scheduleClosureFor, showScheduleNotice, ordersDisabled, showOrdersDisabledNotice } = useKitchenBlocks();
  const { language } = useLanguage();
  const [t, setT] = useState<any>(() => (k: string, fallback?: string) => fallback ?? k);

  useEffect(() => {
    const fetchProduct = async () => {
      try {
        setLoading(true);
        // Обычно уже в пути: карточка начинает грузить товар при касании.
        const data: any = await loadProduct(productId);
        
        if (data.success) {
          // Mini-Größe (18 cm) ist nur in der 4er Mini Pizza Box bestellbar — hier ausblenden.
          const fetched = {
            ...data.product,
            available: data.product.available && !hasNoActiveRegularSizes(data.product),
            sizes: getOrderableSizes(data.product),
          };
          setProduct(fetched);
          // Сбрасываем старый выбор при открытии другого товара.
          setSelectedSize(fetched.sizes?.[0] || null);
          // сброс выбранных опций при открытии нового товара
          setSelectedOptions({});
          setOptionError('');
        }
      } catch (error) {
        console.error('Error fetching product:', error);
      } finally {
        setLoading(false);
      }
    };

    if (isOpen && productId) {
      fetchProduct();
    }
  }, [isOpen, productId]);

  useEffect(() => {
    const loadTranslations = async () => {
      const { t: translation } = await loadTranslation(language);
      setT(() => translation);
    };

    loadTranslations();
  }, [language]);

  // Новая добавка «сыплется» на фото пиццы (PizzaStage сам решает, есть ли
  // для неё кусочки: сыр, салями, зелень… — для напитка эффекта не будет).
  const [toppingBurst, setToppingBurst] = useState<{ id: number; name: string } | null>(null);
  const sprinkle = (name: string) => setToppingBurst({ id: Date.now() + Math.random(), name });

  const toggleTopping = (topping: Extra) => {
    if (!selectedToppings.some((x) => x.name === topping.name)) sprinkle(topping.name);
    setSelectedToppings(prev => {
      const exists = prev.find(t => t.name === topping.name);
      if (exists) {
        return prev.filter(t => t.name !== topping.name);
      }
      return [...prev, topping];
    });
  };

  const toggleSauce = (sauce: Extra) => {
    if (!selectedSauces.some((x) => x.name === sauce.name)) sprinkle(sauce.name);
    setSelectedSauces(prev => {
      const exists = prev.find(s => s.name === sauce.name);
      if (exists) {
        return prev.filter(s => s.name !== sauce.name);
      }
      return [...prev, sauce];
    });
  };

  const toggleSide = (side: Extra) => {
    setSelectedSides(prev => {
      const exists = prev.find(s => s.name === side.name);
      if (exists) {
        return prev.filter(s => s.name !== side.name);
      }
      return [...prev, side];
    });
  };

  // Выбор опции в группе с учётом правил (maxSelect: 1 = переключатель, иначе чекбоксы)
  const toggleOption = (group: OptionGroup, option: OptionItem) => {
    setOptionError('');
    const current = selectedOptions[group._id] || [];
    const adding =
      !current.some((o) => o._id === option._id) &&
      !(group.maxSelect > 1 && current.length >= group.maxSelect);
    if (adding) sprinkle(option.name);
    setSelectedOptions((prev) => {
      const current = prev[group._id] || [];
      const exists = current.some((o) => o._id === option._id);
      let next: OptionItem[];
      if (exists) {
        next = current.filter((o) => o._id !== option._id);
      } else if (group.maxSelect === 1) {
        next = [option]; // одиночный выбор
      } else if (group.maxSelect > 0 && current.length >= group.maxSelect) {
        // достигнут лимит — заменяем самый старый? нет, просто игнорируем
        return prev;
      } else {
        next = [...current, option];
      }
      return { ...prev, [group._id]: next };
    });
  };

  const isOptionSelected = (groupId: string, optionId: string) =>
    (selectedOptions[groupId] || []).some((o) => o._id === optionId);

  // Проверка обязательных групп; возвращает текст ошибки или ''
  const validateOptions = (): string => {
    const groups = product?.optionGroupIds || [];
    for (const g of groups) {
      const count = (selectedOptions[g._id] || []).length;
      const min = Math.max(g.minSelect || 0, g.required ? 1 : 0);
      if (count < min) {
        return `Bitte wählen Sie ${min > 1 ? `mindestens ${min} Optionen in der Gruppe` : 'eine Option in der Gruppe'} "${g.name}"`;
      }
    }
    return '';
  };

  const calculateTotal = () => {
    if (!product) return 0;

    // Абсолютная цена выбранного размера (или базовая цена, если размеров нет)
    let basePrice = selectedSize
      ? getSizePrice(product, selectedSize)
      : product.basePrice;

    // Add toppings
    const toppingsTotal = selectedToppings.reduce((sum, t) => sum + t.price, 0);
    
    // Add sauces
    const saucesTotal = selectedSauces.reduce((sum, s) => sum + s.price, 0);
    
    // Add sides
    const sidesTotal = selectedSides.reduce((sum, s) => sum + s.price, 0);

    // Add option groups
    const optionsTotal = Object.values(selectedOptions)
      .flat()
      .reduce((sum, o) => sum + (Number(o.price) || 0), 0);

    return (basePrice + toppingsTotal + saucesTotal + sidesTotal + optionsTotal) * quantity;
  };

  // Сумма платных добавок на одну позицию: её рост — сигнал «добавили соус/
  // топпинг», над кнопкой коротко всплывает «+0,50 €».
  const extrasTotal =
    selectedToppings.reduce((sum, x) => sum + x.price, 0) +
    selectedSauces.reduce((sum, x) => sum + x.price, 0) +
    selectedSides.reduce((sum, x) => sum + x.price, 0) +
    Object.values(selectedOptions)
      .flat()
      .reduce((sum, o) => sum + (Number(o.price) || 0), 0);
  const [addedDelta, setAddedDelta] = useState<{ id: number; text: string } | null>(null);
  const lastExtrasRef = useRef(extrasTotal);
  const deltaTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    const diff = Math.round((extrasTotal - lastExtrasRef.current) * 100) / 100;
    lastExtrasRef.current = extrasTotal;
    if (diff <= 0) return;
    const id = Date.now();
    setAddedDelta({ id, text: `+${formatEuro(diff)}` });
    if (deltaTimerRef.current) clearTimeout(deltaTimerRef.current);
    deltaTimerRef.current = setTimeout(() => setAddedDelta(null), 900);
  }, [extrasTotal]);
  useEffect(() => () => {
    if (deltaTimerRef.current) clearTimeout(deltaTimerRef.current);
  }, []);

  // Плоский список выбранных опций для корзины/заказа
  const buildSelectedOptions = () => {
    const groups = product?.optionGroupIds || [];
    const result: Array<{ groupId: string; group: string; name: string; price: number }> = [];
    for (const g of groups) {
      for (const o of selectedOptions[g._id] || []) {
        result.push({ groupId: g._id, group: g.name, name: o.name, price: Number(o.price) || 0 });
      }
    }
    return result;
  };

  // Стоп цеха (стоп-бот). Пока товар не загружен — не блокируем: пустое имя
  // классифицировалось бы как цех пиццы.
  const blockedWorkshop = product
    ? blockedWorkshopFor({ categoryId: readCategoryId(product.category), name: product.name })
    : null;
  // Вне времени продажи категории/подкатегории (бургеры утром).
  const closedWindow = product && !blockedWorkshop
    ? scheduleClosureFor({ categoryId: readCategoryId(product.category), subcategoryId: product.subcategoryId })
    : null;
  const unavailable = !!blockedWorkshop || !!closedWindow;

  // Halloween: модалка закрывается после капли крови — повторный клик в эту паузу не кладёт товар дважды.
  const dripCloseRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (dripCloseRef.current) clearTimeout(dripCloseRef.current);
  }, []);

  const handleAddToCart = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (!product || dripCloseRef.current) return;
    const addButton = e.currentTarget;

    // Приём заказов выключен в админке — в корзину ничего не кладём.
    if (ordersDisabled) {
      showOrdersDisabledNotice();
      return;
    }
    // Цех остановлен — в корзину не кладём, показываем объяснение с минутами.
    if (blockedWorkshop) {
      showNotice([blockedWorkshop]);
      return;
    }
    if (closedWindow) {
      showScheduleNotice(closedWindow);
      return;
    }

    const err = validateOptions();
    if (err) {
      setOptionError(err);
      return;
    }

    const chosenOptions = buildSelectedOptions();

    addItem({
      id: product._id,
      productId: product._id,
      categoryId: normalizeObjectId(product.category),
      subcategoryId: product.subcategoryId || undefined,
      name: product.name,
      price: calculateTotal() / quantity,
      quantity: quantity,
      basePrice: product.basePrice,
      image: product.image,
      size: selectedSize ? {
        id: selectedSize.id,
        variationId: selectedSize.variationId,
        name: selectedSize.name,
        label: selectedSize.label ?? selectedSize.size ?? '',
        price: getSizePrice(product, selectedSize),
        // legacy для обратной совместимости отображения
        size: selectedSize.label ?? selectedSize.size ?? '',
        priceModifier: selectedSize.priceModifier ?? 0
      } : undefined,
      options: chosenOptions.length > 0 ? chosenOptions : undefined,
      extras: {
        toppings: selectedToppings.length > 0 ? selectedToppings : undefined,
        sauces: selectedSauces.length > 0 ? selectedSauces : undefined,
        sides: selectedSides.length > 0 ? selectedSides : undefined
      }
    });

    // Reset and close
    const resetAndClose = () => {
      dripCloseRef.current = null;
      setQuantity(1);
      setSelectedToppings([]);
      setSelectedSauces([]);
      setSelectedSides([]);
      setSelectedOptions({});
      onClose();
    };
    if (emitHalloweenDrip(addButton)) {
      dripCloseRef.current = setTimeout(resetAndClose, HW_DRIP_HOLD_MS);
    } else {
      resetAndClose();
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
      <Dialog static open as="div" className="relative z-50" onClose={onClose}>
        <motion.div
          aria-hidden="true"
          className="fixed inset-0 bg-black/50"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
        />

        <div className="fixed inset-0 overflow-y-auto">
          <div className="flex min-h-full items-stretch sm:items-center justify-center p-0 sm:p-4">
              <Dialog.Panel
                as={motion.div}
                ref={panelRef}
                initial={{ opacity: 0, scale: 0.5 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.5, transition: { duration: 0.2, ease: 'easeIn' } }}
                transition={{
                  scale: { type: 'spring', visualDuration: 0.38, bounce: 0.12 },
                  opacity: { duration: 0.18 },
                }}
                className="relative w-full sm:max-w-3xl h-[100dvh] sm:h-auto sm:max-h-[90vh] overflow-hidden rounded-none sm:rounded-2xl bg-white shadow-xl flex flex-col"
              >
                {loading ? (
                  // Пока грузятся опции, показываем то, что уже известно с
                  // карточки: окно раскрывается с фото и названием, а не пустым.
                  <div className="relative flex-1 overflow-hidden px-4 py-4 sm:px-6 sm:py-6">
                    <button
                      type="button"
                      onClick={onClose}
                      aria-label={t('common.close', 'Schließen')}
                      className="absolute top-3 right-3 z-20 flex h-11 w-11 items-center justify-center rounded-full bg-white/90 shadow-lg backdrop-blur transition-colors hover:bg-white"
                    >
                      <X className="h-5 w-5" aria-hidden="true" />
                    </button>
                    <p className="sr-only" role="status">{t('common.loading', 'Wird geladen...')}</p>
                    <div className="grid lg:grid-cols-2 gap-6 lg:gap-8 items-start">
                      <div className="order-1 lg:order-2">
                        {preview?.image ? (
                          <SafeImage
                            src={preview.image}
                            alt=""
                            className="w-full max-h-[42vh] lg:max-h-[60vh] object-contain rounded-xl bg-gray-50"
                          />
                        ) : (
                          <div className="aspect-[4/3] rounded-xl bg-gray-100" />
                        )}
                      </div>
                      <div className="order-2 lg:order-1 min-w-0">
                        {preview?.name ? (
                          <h2 className="text-2xl sm:text-3xl font-bold mb-4">
                            <NoTranslate>{preview.name}</NoTranslate>
                          </h2>
                        ) : (
                          <div className="mb-4 h-8 w-2/3 rounded bg-gray-100" />
                        )}
                        <div className="space-y-3 animate-pulse motion-reduce:animate-none" aria-hidden="true">
                          <div className="h-4 w-full rounded bg-gray-100" />
                          <div className="h-4 w-5/6 rounded bg-gray-100" />
                          <div className="mt-6 h-14 rounded-xl bg-gray-100" />
                          <div className="h-14 rounded-xl bg-gray-100" />
                          <div className="h-14 rounded-xl bg-gray-100" />
                        </div>
                      </div>
                    </div>
                  </div>
                ) : product?.available ? (
                  <>
                    <button
                      type="button"
                      onClick={onClose}
                      aria-label={t('common.close', 'Schließen')}
                      className="absolute top-3 right-3 z-20 flex h-11 w-11 items-center justify-center rounded-full bg-white/90 shadow-lg backdrop-blur transition-colors hover:bg-white"
                    >
                      <X className="h-5 w-5" aria-hidden="true" />
                    </button>

                    <motion.div
                      className="flex-1 overflow-y-auto overflow-x-hidden overscroll-contain"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={{ duration: 0.2 }}
                    >
                     <div className="px-4 py-4 sm:px-6 sm:py-6">
                      <div className="grid lg:grid-cols-2 gap-6 lg:gap-8 items-start">
                      {/* Фото — справа на десктопе, сверху на мобильном */}
                      <div className="order-1 lg:order-2 lg:sticky lg:top-0">
                        {product.image && !product.image.includes('default-product') ? (
                          <PizzaStage burst={toppingBurst} className="rounded-xl bg-gray-50">
                            <SafeImage
                              src={product.image}
                              alt={product.name}
                              className="w-full max-h-[42vh] lg:max-h-[60vh] object-contain rounded-xl bg-gray-50"
                            />
                          </PizzaStage>
                        ) : (
                          <div className="bg-gradient-to-br from-gray-100 to-gray-200 rounded-xl aspect-[4/3] flex items-center justify-center">
                            <div className="text-center">
                              <div className="text-7xl mb-2">🍕</div>
                              <NoTranslate className="text-gray-600 font-semibold">{product.name}</NoTranslate>
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Конфигурация — слева на десктопе */}
                      <div className="order-2 lg:order-1 min-w-0">
                      <h2 className="text-2xl sm:text-3xl font-bold mb-2">
                        <NoTranslate>{product.name}</NoTranslate>
                      </h2>
                      <p className="text-gray-600 mb-4">{product.description}</p>

                      <div className="mb-6">
                        <ProductPromotionsBanner
                          productId={product._id}
                          categoryId={readCategoryId(product.category)}
                        />
                      </div>

                      {/* Sizes — вертикальный список (Lieferando-стиль) */}
                      {product.sizes && product.sizes.length > 0 && (
                        <div className="mb-6">
                          <h3 className="text-lg sm:text-xl font-bold mb-3">{t('product_modal.size_title', 'Größe wählen:')}</h3>
                          <div className="space-y-2">
                            {product.sizes.map((size) => {
                              const sel = selectedSize?.id === size.id;
                              const sub = size.label ?? size.size;
                              return (
                                <motion.button
                                  whileTap={{ scale: 0.98 }}
                                  key={size.id}
                                  onClick={() => setSelectedSize(size)}
                                  type="button"
                                  aria-pressed={sel}
                                  className={`w-full p-3 sm:p-4 rounded-xl border-2 transition-colors text-left flex items-center justify-between gap-3 ${
                                    sel ? 'border-primary-600 bg-primary-50' : 'border-gray-200 hover:border-primary-300'
                                  }`}
                                >
                                  <div className="min-w-0">
                                    <NoTranslate className="block font-bold">{size.name}</NoTranslate>
                                    {sub && <NoTranslate className="block text-sm text-gray-600 truncate">{sub}</NoTranslate>}
                                  </div>
                                  <div className="flex items-center gap-3 flex-shrink-0">
                                    <span className="text-primary-600 font-semibold whitespace-nowrap">
                                      <NoTranslate>{formatEuro(getSizePrice(product, size))}</NoTranslate>
                                    </span>
                                    <span className={`h-5 w-5 rounded-full border-2 flex items-center justify-center transition-colors duration-150 ${sel ? 'border-primary-600' : 'border-gray-300'}`}>
                                      <SelectionPop show={sel} className="h-2.5 w-2.5 rounded-full bg-primary-600" />
                                    </span>
                                  </div>
                                </motion.button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Option Groups — вертикальный список с радио/чекбоксами */}
                      {(product.optionGroupIds || []).map((group) => {
                        const single = group.maxSelect === 1;
                        const min = Math.max(group.minSelect || 0, group.required ? 1 : 0);
                        return (
                          <div key={group._id} className="mb-6">
                            <div className="flex items-baseline gap-2 mb-3">
                              <h3 className="text-lg sm:text-xl font-bold">{group.name}</h3>
                              {min > 0 ? (
                                <span className="text-xs font-semibold text-red-600 uppercase">erforderlich</span>
                              ) : (
                                <span className="text-xs text-gray-400">optional</span>
                              )}
                              {group.maxSelect > 0 && !single && (
                                <span className="text-xs text-gray-400">bis {group.maxSelect}</span>
                              )}
                            </div>
                            <div className="space-y-2">
                              {(group.optionIds || []).map((option) => {
                                const isSelected = isOptionSelected(group._id, option._id);
                                return (
                                  <motion.button
                                    whileTap={{ scale: 0.98 }}
                                    key={option._id}
                                    onClick={() => toggleOption(group, option)}
                                    type="button"
                                    aria-pressed={isSelected}
                                    className={`w-full p-3 sm:p-4 rounded-xl border-2 transition-colors text-left flex justify-between items-center gap-3 ${
                                      isSelected ? 'border-primary-600 bg-primary-50' : 'border-gray-200 hover:border-primary-300'
                                    }`}
                                  >
                                    <NoTranslate className="font-medium min-w-0 truncate">{option.name}</NoTranslate>
                                    <div className="flex items-center gap-3 flex-shrink-0">
                                      {option.price > 0 && (
                                        <NoTranslate className="text-sm text-gray-600 whitespace-nowrap">+{formatEuro(option.price)}</NoTranslate>
                                      )}
                                      {single ? (
                                        <span className={`h-5 w-5 rounded-full border-2 flex items-center justify-center transition-colors duration-150 ${isSelected ? 'border-primary-600' : 'border-gray-300'}`}>
                                          <SelectionPop show={isSelected} className="h-2.5 w-2.5 rounded-full bg-primary-600" />
                                        </span>
                                      ) : (
                                        <span className={`h-5 w-5 rounded border-2 flex items-center justify-center transition-colors duration-150 ${isSelected ? 'border-primary-600 bg-primary-600' : 'border-gray-300'}`}>
                                          <SelectionPop show={isSelected} className="flex">
                                            <Check className="h-3.5 w-3.5 text-white" />
                                          </SelectionPop>
                                        </span>
                                      )}
                                    </div>
                                  </motion.button>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}

                      {/* Toppings (legacy — только если нет групп опций) */}
                      {(!product.optionGroupIds || product.optionGroupIds.length === 0) &&
                        product.extras?.toppings && product.extras.toppings.length > 0 && (
                        <div className="mb-6">
                          <h3 className="text-xl font-bold mb-3">{t('product_modal.toppings_title', 'Zusätzliche Beläge:')}</h3>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            {product.extras.toppings.map((topping, index) => {
                              const isSelected = selectedToppings.some(t => t.name === topping.name);
                              return (
                                <motion.button
                                  whileTap={{ scale: 0.98 }}
                                  key={index}
                                  onClick={() => toggleTopping(topping)}
                                  type="button"
                                  aria-pressed={isSelected}
                                  className={`p-3 rounded-xl border-2 transition-colors text-left ${
                                    isSelected
                                      ? 'border-primary-600 bg-primary-50'
                                      : 'border-gray-200 hover:border-primary-300'
                                  }`}
                                >
                                  <div className="flex justify-between items-center">
                                    <div>
                                      <NoTranslate className="block font-semibold">{topping.name}</NoTranslate>
                                      <NoTranslate className="block text-sm text-gray-600">+{formatEuro(topping.price)}</NoTranslate>
                                    </div>
                                    <SelectionPop
                                      show={isSelected}
                                      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary-600 text-white"
                                    >
                                      <Check className="h-4 w-4" aria-hidden="true" />
                                    </SelectionPop>
                                  </div>
                                </motion.button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Sauces (legacy) */}
                      {(!product.optionGroupIds || product.optionGroupIds.length === 0) &&
                        product.extras?.sauces && product.extras.sauces.length > 0 && (
                        <div className="mb-6">
                          <h3 className="text-xl font-bold mb-3">{t('product_modal.sauces_title', 'Saucen:')}</h3>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            {product.extras.sauces.map((sauce, index) => {
                              const isSelected = selectedSauces.some(s => s.name === sauce.name);
                              return (
                                <motion.button
                                  whileTap={{ scale: 0.98 }}
                                  key={index}
                                  onClick={() => toggleSauce(sauce)}
                                  type="button"
                                  aria-pressed={isSelected}
                                  className={`p-3 rounded-xl border-2 transition-colors text-left ${
                                    isSelected
                                      ? 'border-primary-600 bg-primary-50'
                                      : 'border-gray-200 hover:border-primary-300'
                                  }`}
                                >
                                  <div className="flex justify-between items-center">
                                    <div>
                                      <NoTranslate className="block font-semibold">{sauce.name}</NoTranslate>
                                      <NoTranslate className="block text-sm text-gray-600">+{formatEuro(sauce.price)}</NoTranslate>
                                    </div>
                                    <SelectionPop
                                      show={isSelected}
                                      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary-600 text-white"
                                    >
                                      <Check className="h-4 w-4" aria-hidden="true" />
                                    </SelectionPop>
                                  </div>
                                </motion.button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Sides (legacy) */}
                      {(!product.optionGroupIds || product.optionGroupIds.length === 0) &&
                        product.extras?.sides && product.extras.sides.length > 0 && (
                        <div className="mb-6">
                          <h3 className="text-xl font-bold mb-3">{t('product_modal.sides_title', 'Getränke und Beilagen:')}</h3>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            {product.extras.sides.map((side, index) => {
                              const isSelected = selectedSides.some(s => s.name === side.name);
                              return (
                                <motion.button
                                  whileTap={{ scale: 0.98 }}
                                  key={index}
                                  onClick={() => toggleSide(side)}
                                  type="button"
                                  aria-pressed={isSelected}
                                  className={`p-3 rounded-xl border-2 transition-colors text-left ${
                                    isSelected
                                      ? 'border-primary-600 bg-primary-50'
                                      : 'border-gray-200 hover:border-primary-300'
                                  }`}
                                >
                                  <div className="flex justify-between items-center">
                                    <div>
                                      <NoTranslate className="block font-semibold">{side.name}</NoTranslate>
                                      <NoTranslate className="block text-sm text-gray-600">+{formatEuro(side.price)}</NoTranslate>
                                    </div>
                                    <SelectionPop
                                      show={isSelected}
                                      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary-600 text-white"
                                    >
                                      <Check className="h-4 w-4" aria-hidden="true" />
                                    </SelectionPop>
                                  </div>
                                </motion.button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Quantity */}
                      <div className="mb-6">
                        <h3 className="text-xl font-bold mb-3">{t('product_modal.quantity', 'Menge:')}</h3>
                        <div className="flex items-center gap-4">
                          <button
                            type="button"
                            onClick={() => setQuantity(Math.max(1, quantity - 1))}
                            aria-label={t('cart.decrease', 'Menge verringern')}
                            className="w-12 h-12 rounded-full border-2 border-gray-300 flex items-center justify-center hover:border-primary-600 hover:bg-primary-50 transition-all"
                          >
                            <Minus className="h-5 w-5" aria-hidden="true" />
                          </button>
                          <span className="text-3xl font-bold w-16 text-center tabular-nums" aria-live="polite">{quantity}</span>
                          <button
                            type="button"
                            onClick={() => setQuantity(quantity + 1)}
                            aria-label={t('cart.increase', 'Menge erhöhen')}
                            className="w-12 h-12 rounded-full border-2 border-gray-300 flex items-center justify-center hover:border-primary-600 hover:bg-primary-50 transition-all"
                          >
                            <Plus className="h-5 w-5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                      </div>{/* /конфигурация */}
                      </div>{/* /grid 2 колонки */}
                     </div>
                    </motion.div>

                    {/* Fixed Bottom Button */}
                    <div className="relative flex-shrink-0 p-4 sm:p-6 border-t bg-gray-50">
                      <AddedDeltaChip id={addedDelta?.id ?? 0} text={addedDelta?.text ?? null} />
                      {optionError && (
                        <p className="text-sm text-red-600 mb-2 text-center">{optionError}</p>
                      )}
                      {blockedWorkshop && (
                        <div className="mb-3 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3">
                          <span className="text-xl leading-none" aria-hidden="true">
                            ⏸️
                          </span>
                          <p className="text-sm leading-6 text-amber-900">
                            {messageFor([blockedWorkshop])}
                          </p>
                        </div>
                      )}
                      {closedWindow && (
                        <div className="mb-3 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3">
                          <span className="text-xl leading-none" aria-hidden="true">
                            🕒
                          </span>
                          <p className="text-sm leading-6 text-amber-900">
                            <span className="font-semibold">{closedWindow.name}:</span>{' '}
                            <span className="tabular-nums">{closedWindow.lines.join(' · ')}</span>
                          </p>
                        </div>
                      )}
                      <button
                        onClick={handleAddToCart}
                        aria-disabled={unavailable}
                        className={`flex min-h-[56px] w-full items-center justify-center gap-3 rounded-xl px-6 py-4 text-center text-lg font-bold leading-tight shadow-lg transition-all ${
                          unavailable
                            ? 'cursor-not-allowed bg-gray-200 text-gray-600'
                            : 'bg-primary-600 text-white hover:bg-primary-700 hover:shadow-xl'
                        }`}
                      >
                        {blockedWorkshop ? (
                          <span className="min-w-0">{WORKSHOP_BLOCK_HEADLINE}</span>
                        ) : closedWindow ? (
                          <span className="min-w-0">🕒 {availabilityBadge(closedWindow)}</span>
                        ) : (
                          <>
                            <ShoppingCart className="h-6 w-6 shrink-0" />
                            <span className="min-w-0">
                              {t('product.add_to_cart', 'In den Warenkorb')} —{' '}
                              <NoTranslate>
                                <CountingAmount value={calculateTotal()} />
                              </NoTranslate>
                            </span>
                          </>
                        )}
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="relative p-12 text-center">
                    <button
                      type="button"
                      onClick={onClose}
                      className="absolute right-3 top-3 rounded-full bg-white p-2 shadow-lg transition-colors hover:bg-gray-50"
                      aria-label={t('common.close', 'Schließen')}
                    >
                      <X className="h-5 w-5" />
                    </button>
                    <p className="text-gray-600">{t('product.unavailable', 'Produkt nicht verfügbar')}</p>
                  </div>
                )}
              </Dialog.Panel>
          </div>
        </div>
      </Dialog>
      )}
    </AnimatePresence>
  );
}
