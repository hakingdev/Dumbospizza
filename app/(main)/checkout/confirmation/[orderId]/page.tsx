"use client";

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CheckCircle, ArrowRight, Clock } from 'lucide-react';
import Link from 'next/link';
import { useCart } from '../../../../../lib/contexts/CartContext';
import { storageGet, storageSet } from '../../../../../lib/safe-storage';
import { useLanguage } from '../../../../../lib/contexts/LanguageContext';
import { loadTranslation } from '../../../../../lib/i18n';
import OrderVatReceipt from '../../../../../components/checkout/OrderVatReceipt';
import OrderVatReceiptModal from '../../../../../components/checkout/OrderVatReceiptModal';
import { NoTranslate } from '../../../../../components/NoTranslate';
import { OrderStickerNotice } from '../../../../../components/ps5-promo/OrderStickerNotice';
import { trackMetaEvent } from '../../../../../lib/analytics/meta-pixel';
import { trackGoogleAdsPurchase } from '../../../../../lib/analytics/google-ads';
import { formatEuro } from '../../../../../lib/format-euro';
import { useDeliveryFacts } from '../../../../../lib/delivery/use-delivery-facts';
import { resolveOrderEta } from '../../../../../lib/orders/eta-display';

interface OrderConfirmationProps {
  params: {
    orderId: string;
  };
}

export default function OrderConfirmationPage({ params }: OrderConfirmationProps) {
  const { orderId } = params;
  const [order, setOrder] = useState<any>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  // 'not_found' — заказ реально не существует (404). 'unavailable' — заказ есть,
  // но детали не загрузились (429/401/500/сеть): клиент попал сюда по редиректу
  // после успешного оформления, поэтому НЕ пугаем «Fehler», а говорим, что
  // бестеллунг принят — иначе клиенты оформляют заказ второй раз.
  const [error, setError] = useState<'not_found' | 'unavailable' | null>(null);
  const [receiptModalOpen, setReceiptModalOpen] = useState(false);
  const { clearCart } = useCart();
  const router = useRouter();
  const { language } = useLanguage();
  const [t, setT] = useState<any>(() => (k: string, fallback?: string) => fallback ?? k);
  const deliveryFacts = useDeliveryFacts();

  // Fetch order details — ровно один раз на orderId.
  // ВАЖНО: clearCart не в зависимостях. Его идентичность менялась при каждом
  // рендере CartProvider, эффект зацикливался (fetch → clearCart → ре-рендер →
  // fetch …) и за секунды выбирал rate-limit GET /api/orders/[id] (30/мин):
  // 429 → «Bestellung nicht gefunden» на успешно оформленном заказе.
  useEffect(() => {
    const fetchOrder = async () => {
      try {
        // Токен доступа к заказу (выдан при оформлении). Для клиента с cookie-
        // сессией (/account) сработает и без токена — авторизация по cookie.
        const storedToken = storageGet(`order:${orderId}:token`, 'session');
        const query = storedToken ? `?token=${encodeURIComponent(storedToken)}` : '';
        const response = await fetch(`/api/orders/${orderId}${query}`, {
          credentials: 'include',
        });
        if (!response.ok) {
          setError(response.status === 404 ? 'not_found' : 'unavailable');
          return;
        }

        const data = await response.json();
        if (data.success && data.order) {
          setOrder(data.order);
          setAccessToken(storedToken);

          // Clear cart after successful order
          clearCart();
        } else {
          setError('unavailable');
        }
      } catch {
        setError('unavailable');
      } finally {
        setLoading(false);
      }
    };

    fetchOrder();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderId]);

  // Meta Pixel: Purchase с eventID = orderNumber — дедупликация с серверным CAPI
  // (lib/conversions/meta-capi-purchase.ts). Guard в sessionStorage — от повторной
  // отправки при перезагрузке страницы подтверждения.
  useEffect(() => {
    if (!order?.orderNumber) return;
    const sentKey = `meta:purchase:${order.orderNumber}`;
    // Без try/catch бросок отсюда ронял бы страницу подтверждения уже ПОСЛЕ оплаты.
    if (storageGet(sentKey, 'session')) return;
    storageSet(sentKey, '1', 'session');
    trackMetaEvent(
      'Purchase',
      {
        content_ids: (order.items || []).map((i: any) => String(i.product ?? '')),
        content_type: 'product',
        num_items: (order.items || []).reduce((n: number, i: any) => n + (i.quantity || 0), 0),
        value: order.total,
        currency: 'EUR',
      },
      order.orderNumber
    );
  }, [order]);

  // Google Ads: конверсия «покупка» — единственное место, откуда она уходит.
  // Раньше метка срабатывала на каждой загрузке любой страницы (см. шапку
  // lib/analytics/google-ads.ts). transaction_id = номер заказа: Google сам
  // отбрасывает дубли, sessionStorage-guard — как у Meta выше.
  useEffect(() => {
    if (!order?.orderNumber) return;
    const sentKey = `googleAds:purchase:${order.orderNumber}`;
    if (storageGet(sentKey, 'session')) return;
    storageSet(sentKey, '1', 'session');
    trackGoogleAdsPurchase({
      value: order.total,
      transactionId: order.orderNumber,
      // Enhanced Conversions — gtag хеширует это в браузере перед отправкой.
      email: order.email,
      phone: order.phoneNumber,
    });
  }, [order]);

  // После успешной онлайн-оплаты checkout редиректит сюда с ?paid=1 — тогда
  // автоматически показываем клиенту НДС-чек (Beleg) во всплывающей модалке.
  // Параметр снимаем из URL, чтобы при обновлении страницы чек не всплывал снова.
  useEffect(() => {
    if (!order) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('paid') === '1') {
      setReceiptModalOpen(true);
      params.delete('paid');
      const query = params.toString();
      window.history.replaceState(
        null,
        '',
        `${window.location.pathname}${query ? `?${query}` : ''}`
      );
    }
  }, [order]);

  useEffect(() => {
    const loadTranslations = async () => {
      const { t: translation } = await loadTranslation(language);
      setT(() => translation);
    };

    loadTranslations();
  }, [language]);
  
  // Redirect to homepage if no orderId
  useEffect(() => {
    if (!orderId) {
      router.push('/');
    }
  }, [orderId, router]);
  
  if (loading) {
    return (
      <div className="container mx-auto px-4 py-16 flex items-center justify-center">
        <div className="text-center">
          <div className="inline-block w-16 h-16 border-4 border-primary-600 border-t-transparent rounded-full animate-spin mb-4"></div>
          <p className="text-lg">{t('confirmation.loading', 'Bestellinformationen werden geladen...')}</p>
        </div>
      </div>
    );
  }
  
  // Детали не загрузились, но заказ оформлен (сюда попадают только по редиректу
  // после успешного POST /api/orders и — при онлайн-оплате — после подтверждения
  // оплаты). Главное — чтобы клиент НЕ бестеллил повторно.
  if (error === 'unavailable') {
    return (
      <div className="container mx-auto px-4 py-16">
        <div className="max-w-lg mx-auto bg-white rounded-lg shadow-lg p-6 text-center">
          <div className="text-green-500 mb-4">
            <CheckCircle className="w-16 h-16 mx-auto" />
          </div>
          <h2 className="text-2xl font-semibold mb-4">{t('confirmation.thank_you', 'Vielen Dank für Ihre Bestellung!')}</h2>
          <p className="mb-2">{t('confirmation.degraded_received', 'Ihre Bestellung ist bei uns eingegangen und wird bearbeitet.')}</p>
          <p className="mb-6 text-gray-600">{t('confirmation.degraded_details', 'Die Bestelldetails können gerade nicht angezeigt werden. Bitte bestellen Sie nicht erneut.')}</p>
          <div className="flex flex-col justify-center gap-3 sm:flex-row">
            <button
              onClick={() => window.location.reload()}
              className="inline-flex min-h-[48px] items-center justify-center rounded-lg bg-primary-600 px-6 py-3 text-center leading-tight text-white hover:bg-primary-700"
            >
              {t('confirmation.reload', 'Erneut laden')}
            </button>
            <Link href="/" className="inline-flex min-h-[48px] items-center justify-center rounded-lg border border-gray-300 px-6 py-3 text-center leading-tight hover:bg-gray-50">
              {t('common.back_home', 'Zur Startseite')}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (error === 'not_found') {
    return (
      <div className="container mx-auto px-4 py-16">
        <div className="max-w-lg mx-auto bg-white rounded-lg shadow-lg p-6 text-center">
          <div className="text-red-500 mb-4">
            <svg className="w-16 h-16 mx-auto" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
              <path d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"></path>
            </svg>
          </div>
          <h2 className="text-2xl font-semibold mb-4">{t('confirmation.error_title', 'Fehler')}</h2>
          <p className="mb-6">{t('confirmation.not_found', 'Bestellung nicht gefunden')}</p>
          <Link href="/" className="inline-flex min-h-[48px] items-center justify-center rounded-lg bg-primary-600 px-6 py-3 text-center leading-tight text-white hover:bg-primary-700">
            {t('common.back_home', 'Zur Startseite')}
          </Link>
        </div>
      </div>
    );
  }
  
  if (!order) {
    return null;
  }
  
  return (
    <div className="container mx-auto px-4 py-12">
      <div className="max-w-2xl mx-auto">
        {/* Success message */}
        <div className="bg-white rounded-lg shadow-lg p-8 mb-6 text-center">
          <div className="text-green-500 mb-4">
            <CheckCircle className="w-20 h-20 mx-auto" />
          </div>
          
          <h1 className="text-3xl font-bold mb-2">{t('confirmation.thank_you', 'Vielen Dank für Ihre Bestellung!')}</h1>
          <p className="text-lg mb-6">
            {t('confirmation.order_success', 'Ihre Bestellung')} <NoTranslate>#{order.orderNumber}</NoTranslate> {t('confirmation.order_success_suffix', 'wurde erfolgreich aufgegeben.')}
          </p>

          {/* Главный ответ этой страницы — «когда»: Wunschzeit, время от кухни
              или окно из настройки магазина. Для самовывоза — ещё и «где». */}
          {(() => {
            const isPickup = order.deliveryType !== 'delivery';
            const eta = resolveOrderEta(order, isPickup ? null : deliveryFacts.timeRangeMinutes);
            const label = isPickup
              ? t('confirmation.eta_pickup', 'Abholbereit')
              : t('confirmation.eta_delivery', 'Voraussichtliche Lieferung');
            const value = !eta
              ? isPickup
                ? t('confirmation.pickup_eta_default', 'in 15–20 Minuten')
                : t('confirmation.delivery_info', 'So schnell wie möglich')
              : eta.kind === 'window'
                ? `${eta.from}–${eta.to} Uhr`
                : `${eta.kind === 'kitchen' ? t('confirmation.eta_around', 'gegen') + ' ' : ''}${eta.time} Uhr`;
            return (
              <div className="mx-auto mb-6 inline-flex max-w-full items-center gap-3 rounded-xl bg-primary-50 px-5 py-3 text-left">
                <Clock className="h-6 w-6 shrink-0 text-primary-700" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="text-sm text-gray-600">{label}</p>
                  <p className="text-xl font-bold tabular-nums text-gray-900">{value}</p>
                  {isPickup && (
                    <p className="text-sm text-gray-700">
                      {deliveryFacts.storeAddress || 'Kurhausstraße 11A, 97688 Bad Kissingen'}
                    </p>
                  )}
                </div>
              </div>
            );
          })()}
          
          <div className="border-t border-b border-gray-200 py-4 my-4">
            <p className="mb-1">{t('confirmation.confirmation_sent', 'Wir haben eine Bestätigung an Ihre Telefonnummer gesendet:')}</p>
            <NoTranslate className="block font-semibold text-lg">{order.phoneNumber}</NoTranslate>
          </div>

          <OrderStickerNotice order={order} />
          
          <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
            <Link href={`/track?phoneNumber=${encodeURIComponent(order.phoneNumber)}`} 
                className="inline-flex min-h-[48px] items-center justify-center rounded-lg bg-primary-600 px-6 py-3 text-center leading-tight text-white hover:bg-primary-700">
              <Clock className="mr-2 h-5 w-5 shrink-0" />
              <span>{t('confirmation.track_order', 'Bestellung verfolgen')}</span>
            </Link>
            
            <Link href="/" className="inline-flex min-h-[48px] items-center justify-center rounded-lg border border-gray-300 px-6 py-3 text-center leading-tight hover:bg-gray-50">
              <ArrowRight className="mr-2 h-5 w-5 shrink-0" />
              <span>{t('confirmation.continue_shopping', 'Weiter einkaufen')}</span>
            </Link>
          </div>
        </div>
        
        {/* Order details */}
        <div className="bg-white rounded-lg shadow-lg overflow-hidden">
          <div className="p-6 border-b border-gray-200">
            <h2 className="text-xl font-semibold mb-2">{t('confirmation.order_details', 'Bestelldetails')} <NoTranslate>#{order.orderNumber}</NoTranslate></h2>
            <p className="text-gray-600">
              {t('confirmation.order_date', 'Bestelldatum')}: {new Date(order.createdAt).toLocaleDateString('de-DE', {
                day: 'numeric',
                month: 'long',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit'
              })}
            </p>
          </div>
          
          <div className="p-6">
            <h3 className="font-medium mb-2">{t('confirmation.order_items', 'Bestellte Artikel')}</h3>
            <ul className="divide-y divide-gray-100 mb-4">
              {order.items.map((item: any, i: number) => (
                <li key={i} className="py-3 flex justify-between">
                  <div>
                    <p className="font-medium"><NoTranslate>{item.name}</NoTranslate></p>
                    {item.size && <NoTranslate className="text-gray-500">{item.size.name}</NoTranslate>}

                    {/* Display customizations if any */}
                    {(item.extras?.toppings?.length > 0 ||
                      item.extras?.sauces?.length > 0 || 
                      item.extras?.sides?.length > 0) && (
                      <ul className="text-sm text-gray-500 mt-1 ml-4">
                        {item.extras?.toppings?.map((topping: any, i: number) => (
                          <li key={`topping-${i}`}>+ <NoTranslate>{topping.name}</NoTranslate></li>
                        ))}
                        
                        {item.extras?.sauces?.map((sauce: any, i: number) => (
                          <li key={`sauce-${i}`}>+ <NoTranslate>{sauce.name}</NoTranslate></li>
                        ))}
                        
                        {item.extras?.sides?.map((side: any, i: number) => (
                          <li key={`side-${i}`}>+ <NoTranslate>{side.name}</NoTranslate></li>
                        ))}
                      </ul>
                    )}
                  </div>
                  
                  <div className="flex items-start">
                    <span className="text-gray-600 mr-2">{item.quantity}×</span>
                    <NoTranslate>{formatEuro(item.price * item.quantity)}</NoTranslate>
                  </div>
                </li>
              ))}
            </ul>
            
            <div className="border-t pt-4">
              <div className="flex justify-between py-1">
                <span className="text-gray-600">{t('cart.subtotal', 'Zwischensumme')}:</span>
                <NoTranslate>{formatEuro(order.subtotal)}</NoTranslate>
              </div>
              
              {order.deliveryFee > 0 && (
                <div className="flex justify-between py-1">
                  <span className="text-gray-600">{t('cart.delivery_fee', 'Lieferung')}:</span>
                  <NoTranslate>{formatEuro(order.deliveryFee)}</NoTranslate>
                </div>
              )}
              
              {order.loyaltyPointsUsed > 0 && (
                <div className="flex justify-between py-1">
                  <span className="text-gray-600">{t('checkout.discount_points', 'Rabatt (Punkte)')}:</span>
                  <NoTranslate>-{formatEuro(order.loyaltyPointsUsed / 100)}</NoTranslate>
                </div>
              )}
              
              <div className="flex justify-between py-2 font-bold text-lg border-t mt-2">
                <span>{t('cart.total', 'Gesamt')}:</span>
                <NoTranslate>{formatEuro(order.total)}</NoTranslate>
              </div>
            </div>
            
            {order.loyaltyPointsEarned > 0 && (
              <div className="mt-4 p-3 bg-yellow-50 rounded-md">
                <p className="text-yellow-800">
                  {t('confirmation.points_earned', 'Sie haben')} {order.loyaltyPointsEarned} {t('confirmation.points_suffix', 'Punkte für diese Bestellung erhalten!')} 
                  {' '}{t('confirmation.points_hint', 'Nutzen Sie diese bei der nächsten Bestellung für einen Rabatt.')}
                </p>
              </div>
            )}
          </div>
          
          <div className="p-6 bg-gray-50 border-t border-gray-100">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <h3 className="font-medium mb-2">{t('confirmation.contact_info', 'Kontaktinformationen')}</h3>
                <NoTranslate className="block">{order.customerName}</NoTranslate>
                <NoTranslate className="block">{order.phoneNumber}</NoTranslate>
                {order.email && <NoTranslate className="block">{order.email}</NoTranslate>}
              </div>
              
              <div>
                <h3 className="font-medium mb-2">
                  {order.deliveryType === 'delivery' ? t('confirmation.delivery_address', 'Lieferadresse') : t('confirmation.pickup', 'Abholung')}
                </h3>
                {order.deliveryType === 'delivery' ? (
                  <>
                    <p>
                      <NoTranslate>{order.deliveryAddress.street} {order.deliveryAddress.houseNumber}</NoTranslate>
                      {order.deliveryAddress.floor && <>, {t('checkout.floor', 'Etage / Wohnung')} <NoTranslate>{order.deliveryAddress.floor}</NoTranslate></>}
                    </p>
                    <p><NoTranslate>{order.deliveryAddress.postalCode} {order.deliveryAddress.city}</NoTranslate></p>
                    {order.deliveryAddress.notes && (
                      <NoTranslate className="block text-gray-500">{order.deliveryAddress.notes}</NoTranslate>
                    )}
                  </>
                ) : (
                  <p>{deliveryFacts.storeAddress || 'Kurhausstraße 11A, 97688 Bad Kissingen'}</p>
                )}
                {order.desiredDeliveryTime && (
                  <p className="mt-2">
                    <span className="text-gray-600">
                      {order.deliveryType === 'delivery'
                        ? t('checkout.desired_delivery_time', 'Gewünschte Lieferzeit')
                        : t('checkout.desired_pickup_time', 'Gewünschte Abholzeit')}:
                    </span>{' '}
                    <NoTranslate>{order.desiredDeliveryTime}</NoTranslate>
                  </p>
                )}
              </div>
            </div>
            
            <div className="mt-6">
              <h3 className="font-medium mb-2">{t('confirmation.payment_method', 'Zahlungsmethode')}</h3>
              <p>
                {order.paymentMethod === 'cash' && t('checkout.payments.cash', 'Bar bei Lieferung')}
                {order.paymentMethod === 'card' && t('checkout.payments.card', 'Karte bei Lieferung')}
                {order.paymentMethod === 'online' && t('checkout.payments.online', 'Online-Zahlung')}
              </p>
            </div>
          </div>
        </div>

        {/* НДС-чек (Beleg) — только для онлайн-оплаты, провайдер-независимо.
            Рендерим встроенно, только когда не открыта модалка: в DOM должен быть
            единственный #vat-receipt, иначе печать в PDF сработает некорректно. */}
        {!receiptModalOpen && <OrderVatReceipt order={order} accessToken={accessToken} />}
      </div>

      <OrderVatReceiptModal
        order={order}
        accessToken={accessToken}
        open={receiptModalOpen}
        onClose={() => setReceiptModalOpen(false)}
      />
    </div>
  );
}
