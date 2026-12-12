"use client";

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Dialog } from '@headlessui/react';
import { X, ShoppingCart, Minus, Plus, Trash2 } from 'lucide-react';
import { useCart } from '../../lib/contexts/CartContext';
import { useKitchenBlocks } from '../../lib/contexts/KitchenBlocksContext';
import { WORKSHOP_BLOCK_HEADLINE } from '../../lib/kitchen/workshops';
import { SCHEDULE_CLOSED_HEADLINE } from '../../lib/categories/availability';
import { ScheduleClosedItemNote, ScheduleClosedSummary } from './ScheduleClosedNotice';
import { SoldOutItemNote, SoldOutSummary } from './SoldOutNotice';
import { useLanguage } from '../../lib/contexts/LanguageContext';
import { loadTranslation } from '../../lib/i18n';
import OrderSummaryBreakdown from './OrderSummaryBreakdown';
import BogoRewardLines from '../promotions/BogoRewardLines';
import { CartStickerBanner } from '../ps5-promo/CartStickerBanner';
import { getAppliedPromotionDiscount } from '../../lib/promotions/discount-total';
import { SafeImage } from '../SafeImage';
import { NoTranslate } from '../NoTranslate';
import { formatEuro } from '../../lib/format-euro';

interface CartModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function CartModal({ isOpen, onClose }: CartModalProps) {
  const { state, updateItem, removeItem } = useCart();
  const {
    items,
    subtotal,
    deliveryFee,
    total,
    promotionCalculation,
    selectedFreeGifts,
    declinedFreeGifts,
    couponCode,
    couponDiscount,
    loyaltyPointsDiscount,
  } = state;
  const { language } = useLanguage();
  const [t, setT] = useState<any>(() => (k: string, fallback?: string) => fallback ?? k);
  // Цех мог встать уже ПОСЛЕ наполнения корзины — помечаем такие позиции и
  // не пускаем дальше, иначе гость узнает об этом только на оплате.
  const { blockedWorkshopFor, blockedWorkshopsForItems, messageFor, scheduleClosureFor, scheduleClosuresForItems, soldOutReasonFor, soldOutLinesIn } = useKitchenBlocks();
  const blockedInCart = blockedWorkshopsForItems(items);
  // То же для времени продажи категорий: окно могло закрыться, пока товар лежал в корзине.
  const closedInCart = scheduleClosuresForItems(items);
  // И для стоп-листа: товар сняли / размер выключили (стоп-бот, админка, POS).
  const soldOutInCart = soldOutLinesIn(items);
  const removeSoldOutLines = () => soldOutInCart.forEach((line) => removeItem(line.item.id));

  useEffect(() => {
    const loadTranslations = async () => {
      const { t: translation } = await loadTranslation(language);
      setT(() => translation);
    };

    loadTranslations();
  }, [language]);

  if (!isOpen) return null;

  const itemLabel = items.length === 1 ? t('cart.item_singular', 'Artikel') : t('cart.item_plural', 'Artikel');

  const handleUpdateQuantity = (itemId: string, newQuantity: number) => {
    if (newQuantity < 1) {
      removeItem(itemId);
    } else {
      updateItem(itemId, { quantity: newQuantity });
    }
  };

  // Headless UI Dialog: фокус уходит в панель и не выпадает за неё, Esc и клик
  // по затемнению закрывают, по закрытию фокус возвращается на кнопку корзины.
  return (
    <Dialog open onClose={onClose} className="relative z-50">
      <div className="modal-backdrop animate-fadeIn" aria-hidden="true" />

      <Dialog.Panel className="fixed top-0 right-0 h-full w-full md:w-[450px] bg-white shadow-2xl z-50 flex flex-col animate-slideInRight">
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b">
          <div className="flex items-center space-x-3">
            <div className="bg-primary-100 rounded-full p-2">
              <ShoppingCart className="h-6 w-6 text-primary-600" />
            </div>
            <div>
              <Dialog.Title as="h2" className="text-2xl font-bold text-gray-900">{t('cart.title', 'Warenkorb')}</Dialog.Title>
              <p className="text-sm text-gray-500">{items.length} {itemLabel}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.close', 'Schließen')}
            className="-mr-2 flex h-11 w-11 items-center justify-center rounded-full text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-700"
          >
            <X className="h-6 w-6" aria-hidden="true" />
          </button>
        </div>

        {/* Items */}
        <div className="flex-1 overflow-y-auto p-6">
          {items.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-center py-12">
              <div className="text-6xl mb-4">🛒</div>
              <h3 className="text-xl font-bold text-gray-900 mb-2">{t('cart.empty', 'Ihr Warenkorb ist leer')}</h3>
              <p className="text-gray-600 mb-6">{t('cart.empty_hint', 'Fügen Sie Produkte hinzu, um Ihre Bestellung abzuschließen.')}</p>
              <button 
                onClick={onClose}
                className="btn-primary"
              >
                {t('cart.go_to_menu', 'Zur Speisekarte')}
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {blockedInCart.length > 0 && (
                <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
                  <span className="text-xl leading-none" aria-hidden="true">
                    ⏸️
                  </span>
                  <p className="text-sm leading-6 text-amber-900">{messageFor(blockedInCart)}</p>
                </div>
              )}
              {items.map((item) => {
                const soldOutReason = soldOutReasonFor(item);
                return (
                <div
                  key={item.id}
                  data-testid="cart-line"
                  data-sold-out={soldOutReason || undefined}
                  className={`rounded-xl p-4 ${
                    soldOutReason
                      ? 'bg-red-50 ring-1 ring-red-200'
                      : blockedWorkshopFor(item) || scheduleClosureFor(item)
                        ? 'bg-amber-50 ring-1 ring-amber-200'
                        : 'bg-gray-50'
                  }`}
                >
                  {soldOutReason ? (
                    <SoldOutItemNote reason={soldOutReason} onRemove={() => removeItem(item.id)} t={t} />
                  ) : blockedWorkshopFor(item) ? (
                    <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-amber-700">
                      ⏸️ {WORKSHOP_BLOCK_HEADLINE}
                    </p>
                  ) : scheduleClosureFor(item) && (
                    <ScheduleClosedItemNote window={scheduleClosureFor(item)!} onRemove={() => removeItem(item.id)} />
                  )}
                  <div className="flex items-start space-x-4">
                    {/* Produktbild (Fallback: Emoji-Platzhalter) */}
                    <div className="w-20 h-20 bg-gray-200 rounded-lg flex-shrink-0 flex items-center justify-center overflow-hidden">
                      {item.image ? (
                        <SafeImage
                          src={item.image}
                          alt={item.name}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <span className="text-2xl">🍕</span>
                      )}
                    </div>

                    {/* Details */}
                    <div className="flex-1 min-w-0">
                      <div className="flex justify-between items-start mb-2">
                        <h3 className="font-bold text-gray-900">
                          <NoTranslate>{item.name}</NoTranslate>
                        </h3>
                        <button
                          type="button"
                          onClick={() => removeItem(item.id)}
                          aria-label={`${t('cart.remove', 'Entfernen')}: ${item.name}`}
                          className="-mr-2 -mt-2 ml-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-gray-500 transition-colors hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>

                      {item.size && (
                        <p className="text-sm text-gray-600 mb-1">
                          <NoTranslate>{item.size.name}{(item.size.label || item.size.size) ? ` (${item.size.label || item.size.size})` : ''}</NoTranslate>
                        </p>
                      )}

                      {item.options && item.options.length > 0 && (
                        <p className="text-sm text-gray-600 mb-1">
                          + <NoTranslate>{item.options.map(o => o.name).join(', ')}</NoTranslate>
                        </p>
                      )}

                      {item.extras?.toppings && item.extras.toppings.length > 0 && (
                        <p className="text-sm text-gray-600 mb-2">
                          + <NoTranslate>{item.extras.toppings.map(t => t.name).join(', ')}</NoTranslate>
                        </p>
                      )}

                      <div className="flex items-center justify-between mt-3">
                        <div className="flex items-center border border-gray-300 rounded-lg">
                          <button
                            type="button"
                            onClick={() => handleUpdateQuantity(item.id, item.quantity - 1)}
                            aria-label={t('cart.decrease', 'Menge verringern')}
                            className="flex h-10 w-10 items-center justify-center rounded-l-lg transition-colors hover:bg-gray-100"
                          >
                            <Minus className="h-4 w-4 text-gray-600" aria-hidden="true" />
                          </button>
                          <span className="min-w-[2rem] px-2 text-center font-medium tabular-nums" aria-live="polite">{item.quantity}</span>
                          <button
                            type="button"
                            onClick={() => handleUpdateQuantity(item.id, item.quantity + 1)}
                            aria-label={t('cart.increase', 'Menge erhöhen')}
                            className="flex h-10 w-10 items-center justify-center rounded-r-lg transition-colors hover:bg-gray-100"
                          >
                            <Plus className="h-4 w-4 text-gray-600" aria-hidden="true" />
                          </button>
                        </div>
                        <span className="font-bold text-lg text-primary-600">
                          <NoTranslate>{formatEuro(item.price * item.quantity)}</NoTranslate>
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
                );
              })}
              {/* Награды акции (2-й товар со скидкой) — строками рядом с товарами */}
              <BogoRewardLines calculation={promotionCalculation} selectedFreeGifts={selectedFreeGifts} variant="card" />
            </div>
          )}
        </div>

        {/* Footer */}
        {items.length > 0 && (
          <div className="border-t bg-white p-6 space-y-4">
            {/* Единый разбор суммы: subtotal → скидки (купон/Treuepunkte/акции) → Gesamtsumme */}
            <OrderSummaryBreakdown
              subtotal={subtotal}
              deliveryFee={deliveryFee}
              total={total}
              couponCode={couponCode}
              couponDiscount={couponDiscount}
              loyaltyPointsDiscount={loyaltyPointsDiscount}
              promotionCalculation={promotionCalculation}
              selectedFreeGifts={selectedFreeGifts}
              declinedFreeGifts={declinedFreeGifts}
              t={t}
              showDelivery={false}
            />

            <CartStickerBanner
              merchandiseSubtotal={subtotal}
              couponDiscount={couponDiscount}
              promotionDiscount={getAppliedPromotionDiscount(promotionCalculation)}
              loyaltyPointsDiscount={loyaltyPointsDiscount}
            />

            <ScheduleClosedSummary windows={closedInCart} />

            <SoldOutSummary lines={soldOutInCart} onRemoveAll={removeSoldOutLines} t={t} />

            {/* Actions */}
            {blockedInCart.length > 0 || closedInCart.length > 0 || soldOutInCart.length > 0 ? (
              <button
                type="button"
                disabled
                title={
                  soldOutInCart.length > 0 && blockedInCart.length === 0
                    ? t('cart.sold_out_hint', 'Bitte entfernen Sie die nicht verfügbaren Artikel, um fortzufahren.')
                    : undefined
                }
                data-testid="cart-checkout"
                className="flex w-full cursor-not-allowed items-center justify-center rounded-lg bg-gray-200 px-4 py-3 font-medium text-gray-600"
              >
                {blockedInCart.length > 0
                  ? WORKSHOP_BLOCK_HEADLINE
                  : closedInCart.length > 0
                    ? SCHEDULE_CLOSED_HEADLINE
                    : t('cart.sold_out_cta', 'Artikel nicht verfügbar')}
              </button>
            ) : (
              <Link
                href="/checkout"
                className="btn-primary w-full flex items-center justify-center"
                onClick={onClose}
              >
                {t('cart.proceed_to_checkout', 'Zur Kasse')}
              </Link>
            )}
            
            <button 
              onClick={onClose}
              className="w-full text-center text-gray-600 hover:text-gray-900 font-medium"
            >
              {t('cart.continue_shopping', 'Weiter einkaufen')}
            </button>
          </div>
        )}
      </Dialog.Panel>
    </Dialog>
  );
}
