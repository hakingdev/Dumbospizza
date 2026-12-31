"use client";

import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ChevronLeft, Clock, CreditCard, Truck, Check, Landmark, Loader2, MapPin, Minus, Percent, Plus, Trash2, User, Wallet } from 'lucide-react'
import { useCart, loyaltyRedeemBaseAmount, type CartItem } from '../../../lib/contexts/CartContext'
import { storageSet } from '../../../lib/safe-storage'
import CouponInput from '../../../components/cart/CouponInput'
import { getConflictingPromotions } from '../../../lib/promotions/coupon-conflict'
import PromotionCartSummary from '../../../components/promotions/PromotionCartSummary'
import BogoRewardLines from '../../../components/promotions/BogoRewardLines'
import BogoHalfPricePickerModal from '../../../components/promotions/BogoHalfPricePickerModal'
import GratisGiftPickerModal from '../../../components/promotions/GratisGiftPickerModal'
import type { PromotionCalculationResult } from '../../../lib/promotions/types'
import LoyaltyRedeem from '../../../components/checkout/LoyaltyRedeem'
import MinOrderTopUpModal from '../../../components/checkout/MinOrderTopUpModal'
import CountingAmount from '../../../components/CountingAmount'
import { CartStickerBanner } from '../../../components/ps5-promo/CartStickerBanner'
import { getAppliedPromotionDiscount, getBogoPickerMerchandise, getVisibleBogoSecondItems } from '../../../lib/promotions/discount-total'
import { useLanguage } from '../../../lib/contexts/LanguageContext'
import { loadTranslation } from '../../../lib/i18n'
import { evaluateOrderHours } from '../../../lib/opening-schedule'
import { useKitchenBlocks } from '../../../lib/contexts/KitchenBlocksContext'
import { ORDERS_DISABLED_CODE, ORDERS_DISABLED_MESSAGE } from '../../../lib/orders/intake'
import { scheduleClosedCartMessage } from '../../../lib/categories/availability'
import { ScheduleClosedItemNote } from '../../../components/cart/ScheduleClosedNotice'
import { SoldOutItemNote, SoldOutSummary } from '../../../components/cart/SoldOutNotice'
import {
  linesFromOrderRejection,
  soldOutCartMessage,
  type SoldOutLine,
  type SoldOutReason,
} from '../../../lib/menu-stop/sold-out'
import {
  WORKSHOP_BLOCK_HEADLINE,
  formatBlockTemplate,
  type WorkshopId,
} from '../../../lib/kitchen/workshops'
import { evaluateDeliveryGate } from '../../../lib/delivery/checkout-gate'
import { useDeliveryFacts } from '../../../lib/delivery/use-delivery-facts'
import { fillTemplate } from '../../../lib/fill-template'
import { normalizeFreeDeliveryThreshold } from '../../../lib/delivery/delivery-fee'
import { NoTranslate } from '../../../components/NoTranslate'
import { trackMetaEvent } from '../../../lib/analytics/meta-pixel'
import {
  DEFAULT_PAYMENT_METHOD,
  PAYMENT_METHODS_ENABLED,
  isOnlineCheckoutMethod,
  isPaymentMethodEnabled,
  resolveVisibleGroups,
  type CheckoutPaymentMethod,
  type OnlineMethodId,
} from '../../../lib/payments/method-groups'
import { formatEuro } from '../../../lib/format-euro'

// Панель онлайн-оплаты — только на клиенте (SumUp/PayPal SDK используют window).
const OnlinePaymentPanel = dynamic(
  () => import('../../../components/checkout/OnlinePaymentPanel'),
  { ssr: false }
)

type DeliveryZone = {
  _id: string;
  name: string;
  minOrderAmount: number;
  deliveryFee?: number;
  active?: boolean;
  sortOrder?: number;
};

function getDeliveryTimeSlots(startHHmm: string, endHHmm: string, stepMinutes: number): string[] {
  const [sh, sm] = startHHmm.split(':').map(Number);
  const [eh, em] = endHHmm.split(':').map(Number);
  const startM = sh * 60 + (sm || 0);
  let endM = eh * 60 + (em || 0);
  if (endM <= startM) endM += 24 * 60;
  const slots: string[] = [];
  for (let m = startM; m <= endM; m += stepMinutes) {
    const h = Math.floor(m / 60) % 24;
    const min = m % 60;
    slots.push(`${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`);
  }
  return slots;
}

function filterSlotsByCurrentTime(slots: string[], timeZone: string, minLeadMinutes: number): string[] {
  if (!timeZone || typeof timeZone !== 'string') return slots;
  try {
    const now = new Date();
    const hm = new Intl.DateTimeFormat('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone
    }).formatToParts(now);
    const hour = parseInt(hm.find(p => p.type === 'hour')?.value ?? '0', 10);
    const minute = parseInt(hm.find(p => p.type === 'minute')?.value ?? '0', 10);
    const earliestMinutes = hour * 60 + minute + minLeadMinutes;
    return slots.filter((slot) => {
      const [h, m] = slot.split(':').map(Number);
      const slotMinutes = h * 60 + (m || 0);
      return slotMinutes >= earliestMinutes;
    });
  } catch {
    return slots;
  }
}

// Кухне нужен запас до желаемого времени: минимум 60 минут от «сейчас»,
// при большом заказе (больше 6 единиц товара) — 90.
function minLeadMinutesForCart(items: Array<{ quantity?: number }>): number {
  const units = items.reduce((n, item) => n + (item.quantity || 1), 0);
  return units > 6 ? 90 : 60;
}

/** Фирменный знак PayPal — в списке методов у PayPal свой логотип, не общая иконка кошелька. */
function PayPalMark() {
  return (
    <svg viewBox="0 0 384 512" className="h-6 w-6 mr-3 shrink-0" aria-hidden="true" focusable="false">
      <path
        fill="#003087"
        d="M111.4 295.9c-3.5 19.2-17.4 108.7-21.5 134-.3 1.8-1 2.5-3 2.5H12.3c-7.6 0-13.1-6.6-12.1-13.9L58.8 46.6c1.5-9.6 10.1-16.9 20-16.9 152.3 0 165.1-3.7 204 11.4 60.1 23.3 65.6 79.5 44 140.3-21.5 62.6-72.5 89.5-140.1 90.3-43.4.7-69.5-7-75.3 24.2z"
      />
      <path
        fill="#009cde"
        d="M357.1 152c-1.8-1.3-2.5-1.8-3 1.3-2 11.4-5.1 22.5-8.8 33.6-39.9 113.8-150.5 103.9-204.5 103.9-6.1 0-10.1 3.3-10.9 9.4-22.6 140.4-27.1 169.7-27.1 169.7-1 7.1 3.5 12.9 10.6 12.9h63.5c8.6 0 15.7-6.3 17.4-14.9.7-5.4-1.1 6.1 14.4-91.3 4.6-22 14.3-19.7 29.3-19.7 71 0 126.4-28.8 142.9-112.3 6.5-34.8 4.6-71.4-23.8-92.6z"
      />
    </svg>
  )
}

export default function CheckoutPage() {
  const router = useRouter()
  const { state, setDeliveryType: setCartDeliveryType, setDeliveryZone: setCartDeliveryZone, setDeliveryFee, setFreeDeliveryThreshold, setContactInfo, setDeliveryAddress, setPaymentMethod: setCartPaymentMethod, clearCart, applyCoupon, removeCoupon, setPromotionPromoCode, setLoyaltyPoints, setSelectedFreeGift, declineFreeGift, setSelectedBogoSecond, updateItem, removeItem } = useCart()
  const { language } = useLanguage()
  const [t, setT] = useState<any>(() => (k: string, fallback?: string) => fallback ?? k)
  const [step, setStep] = useState(1)
  const [deliveryType, setDeliveryType] = useState(state.deliveryType || 'delivery')
  const [deliveryZones, setDeliveryZones] = useState<DeliveryZone[]>([])
  const [deliveryZone, setDeliveryZone] = useState(state.deliveryZone || '')
  const [paymentMethod, setPaymentMethod] = useState<CheckoutPaymentMethod>(() => {
    const saved = state.paymentMethod as CheckoutPaymentMethod | undefined
    // Сохранённый в корзине метод мог быть выключен рубильником — не тащим его.
    return saved && isPaymentMethodEnabled(saved) ? saved : DEFAULT_PAYMENT_METHOD
  })
  const [termsAccepted, setTermsAccepted] = useState(false)
  // SMS-Marketing-Einwilligung — отдельная, необязательная, по умолчанию НЕ отмечена.
  const [smsConsent, setSmsConsent] = useState(false)
  // Выбор Gratis-Artikel прямо в оформлении: подарок можно потерять (отказ в
  // попапе на меню, сброс выбора при пересчёте), а корзину со страницы checkout
  // уже не поправить — поэтому здесь тот же пикер, что и на /cart.
  const [showGiftModal, setShowGiftModal] = useState(false)
  const [giftSlot, setGiftSlot] = useState<Record<string, string>>({})
  // Выбор награды BOGO (2+1) прямо в оформлении: глобальный авто-попап
  // (PromotionOfferManager) на /checkout отключён, а добрать пиццу можно и
  // отсюда (мини-корзина) — без своего пикера гость молча терял акцию:
  // сообщение о ней есть, окна выбора нет (баг-репорт тестирования).
  const [showBogoModal, setShowBogoModal] = useState(false)
  const [bogoSlot, setBogoSlot] = useState<Record<string, string[]>>({})
  // Не хватает до Mindestbestellwert зоны: гость добирает товар прямо здесь
  // (MinOrderTopUpModal) или соглашается доплатить разницу (Mindermengenzuschlag).
  const [acceptMinOrderSurcharge, setAcceptMinOrderSurcharge] = useState(false)
  // Окно подбора: 'min_order' — добрать до минимума (прогресс + доплата),
  // 'browse' — просто взять другой товар (гость убрал позицию в оформлении).
  const [topUpMode, setTopUpMode] = useState<'min_order' | 'browse' | null>(null)
  const bogoDismissed = useRef<Set<string>>(new Set())
  const lastBogoCartSig = useRef('')
  // Расчёт, по которому пользователь уже сделал выбор/отказ, — до прихода
  // СВЕЖЕГО пересчёта попап не переоткрываем (иначе stale-оффер мигает).
  const handledBogoCalc = useRef<PromotionCalculationResult | null>(null)
  // Онлайн-оплата: после создания draft-заказа шаг 2 показывает инлайн-панель
  // с РОВНО ОДНИМ виджетом метода, выбранного в списке, — SumUp с whitelist
  // группы (Karte/Apple/Google Pay; позже SEPA) или нативные PayPal-кнопки.
  // Повторного выбора внутри панели нет; «Zurück» возвращает к списку.
  const [onlinePay, setOnlinePay] = useState<{
    orderId: string
    amount: number
    method: OnlineMethodId
    /** Whitelist SumUp-виджета (effectiveSumupIds группы); пуст у PayPal. */
    sumupIds: string[]
    sumupCheckoutId: string | null
    accessToken: string | null
  } | null>(null)
  // Merchant-level allowlist методов SumUp — гейтит видимость онлайн-групп
  // (пустая группа не рендерится). null = прокси недоступен → фолбэк в
  // resolveVisibleGroups (карточная группа остаётся, недоказанные прячутся).
  const [availableSumUpIds, setAvailableSumUpIds] = useState<string[] | null>(null)
  const [contactDetails, setContactDetails] = useState({
    name: '',
    phone: '',
    email: '',
    street: '',
    houseNumber: '',
    postalCode: '',
    city: 'Bad Kissingen',
    floor: '',
    notes: '',
    saveAddress: false,
  })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [isSubmitting, setIsSubmitting] = useState(false)
  // Синхронный гард от двойного клика: state-версия (isSubmitting) в замыкании
  // второго клика того же тика ещё false — ref отсекает дубль немедленно.
  const submitInFlightRef = useRef(false)
  const [orderSettings, setOrderSettings] = useState<any>(null)
  const [orderBlocked, setOrderBlocked] = useState(false)
  const [orderBlockMessage, setOrderBlockMessage] = useState('')
  // Чем вызвана пауза: для стоп-листа баннер свой (перечень строк + «убрать»),
  // общий амбер-баннер при нём не дублируем.
  const [orderBlockKind, setOrderBlockKind] = useState<'kitchen' | 'global' | 'hours' | 'schedule' | 'sold_out' | null>(null)
  // Строки, которые сервер уже отклонил (403 unavailableProductIds / 400 про
  // размер): помечаем именно их, пока гость не уберёт их из корзины.
  const [serverRejectedLines, setServerRejectedLines] = useState<Record<string, SoldOutReason>>({})
  // Остановленные цеха (стоп-бот) — общее состояние витрины, одно на всё приложение.
  const { blockedWorkshopsForItems, messageFor: kitchenMessageFor, scheduleClosureFor, scheduleClosuresForItems, soldOutReasonFor, soldOutLinesIn, ordersDisabled, markOrdersDisabled } = useKitchenBlocks()
  const deliveryFacts = useDeliveryFacts()

  // Meta Pixel: начало оформления — один раз, когда корзина гидратирована и не пуста
  const initiateCheckoutSent = useRef(false)
  useEffect(() => {
    if (initiateCheckoutSent.current || state.items.length === 0) return
    initiateCheckoutSent.current = true
    trackMetaEvent('InitiateCheckout', {
      content_ids: state.items.map((i) => i.productId || i.id),
      content_type: 'product',
      num_items: state.items.reduce((n, i) => n + i.quantity, 0),
      value: state.total,
      currency: 'EUR',
    })
  }, [state.items, state.total])

  const bogoMerchandise = getBogoPickerMerchandise(state.promotionCalculation)
  const merchandiseSubtotal = state.subtotal + bogoMerchandise
  const bogoItemCount = getVisibleBogoSecondItems(state.promotionCalculation).reduce(
    (sum, item) => sum + item.quantity,
    0
  )

  const giftOffers = state.promotionCalculation?.freeGiftOffers || []
  const openGiftModal = () => {
    // Уже сделанный выбор предзаполняем: модалка требует выбор для КАЖДОГО
    // оффера, иначе «Gratis-Produkt übernehmen» останется заблокированной,
    // когда часть подарков уже выбрана.
    setGiftSlot({ ...state.selectedFreeGifts })
    setShowGiftModal(true)
  }
  const handleGiftConfirm = () => {
    for (const [promotionId, optionId] of Object.entries(giftSlot)) {
      if (optionId) setSelectedFreeGift(promotionId, optionId)
    }
    setGiftSlot({})
    setShowGiftModal(false)
  }
  const handleGiftDecline = () => {
    // Отказ только по офферам без выбора — уже выбранные подарки не сбрасываем.
    giftOffers.forEach((offer) => {
      if (!giftSlot[offer.promotionId] && !state.selectedFreeGifts[offer.promotionId]) {
        declineFreeGift(offer.promotionId)
      }
    })
    setGiftSlot({})
    setShowGiftModal(false)
  }

  const bogoOffers = state.promotionCalculation?.bogoSecondOffers || []
  // Изменился состав корзины (добрали пиццу из мини-корзины) — это новое
  // Angebot-событие: отказ больше не действует, попап можно предложить снова.
  const bogoCartSig = state.items
    .map((i) => `${i.productId || i.id}:${i.size?.name || ''}:${i.quantity}`)
    .join('|')
  if (bogoCartSig !== lastBogoCartSig.current) {
    lastBogoCartSig.current = bogoCartSig
    bogoDismissed.current.clear()
  }
  // Сколько наград акции уже ОТРАЖЕНО в текущем расчёте: если пользователь
  // выбрал награду, а пересчёт (debounce) ещё не пришёл, оффер устаревший —
  // не переоткрываем окно, ждём свежий расчёт (иначе модалка мигает ~1 с).
  const bogoReflectedCount = (promotionId: string) =>
    (state.promotionCalculation?.bogoSecondItems || [])
      .filter((it) => it.promotionId === promotionId)
      .reduce((sum, it) => sum + (it.quantity || 1), 0)
  const pendingBogoOffers = bogoOffers.filter((o) => {
    if (bogoDismissed.current.has(o.promotionId)) return false
    const chosen = state.selectedBogoSecond[o.promotionId]?.length || 0
    return chosen <= bogoReflectedCount(o.promotionId)
  })

  const openBogoModal = () => {
    // Фиксированная награда (1 позиция от ресторана) — предвыбираем, модалка = подтверждение.
    setBogoSlot((s) => {
      const next = { ...s }
      for (const o of bogoOffers) {
        if (o.options.length === 1 && !(next[o.promotionId]?.length)) {
          next[o.promotionId] = [o.options[0].id || o.options[0].productId]
        }
      }
      return next
    })
    setShowBogoModal(true)
  }
  const handleBogoConfirm = () => {
    // применяем все выбранные награды из одного окна (по одной на слот)
    for (const [promotionId, optionIds] of Object.entries(bogoSlot)) {
      for (const optionId of optionIds) {
        if (optionId) setSelectedBogoSecond(promotionId, optionId)
      }
    }
    handledBogoCalc.current = state.promotionCalculation
    setBogoSlot({})
    setShowBogoModal(false)
  }
  const handleBogoDecline = () => {
    bogoOffers.forEach((o) => bogoDismissed.current.add(o.promotionId))
    handledBogoCalc.current = state.promotionCalculation
    setBogoSlot({})
    setShowBogoModal(false)
  }

  // Авто-показ окна награды, как на меню: незаполненный слот 2+1 — всплывает
  // выбор. Не во время онлайн-оплаты (draft уже создан, суммы зафиксированы).
  useEffect(() => {
    if (showBogoModal || showGiftModal || onlinePay) return
    if (state.promotionCalculation && state.promotionCalculation === handledBogoCalc.current) return
    if (pendingBogoOffers.length > 0) openBogoModal()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showBogoModal, showGiftModal, onlinePay, pendingBogoOffers.length, state.promotionCalculation])

  const [desiredDeliveryTime, setDesiredDeliveryTime] = useState<string>('')
  // Проверка адреса доставки (зона определяется по адресу, не выбором из списка).
  const [zoneCheck, setZoneCheck] = useState<null | {
    canDeliver: boolean
    zone?: { id: string; name: string; minOrderAmount: number; deliveryFee: number; maxDistance: number }
    distance?: number
    message?: string
    reason?: string
  }>(null)
  const [checkingZone, setCheckingZone] = useState(false)

  useEffect(() => {
    const loadTranslations = async () => {
      const { t: translation } = await loadTranslation(language)
      setT(() => translation)
    }

    loadTranslations()
  }, [language])

  useEffect(() => {
    const loadSettings = async () => {
      try {
        const response = await fetch('/api/settings/store', { cache: 'no-store' })
        const data = await response.json()
        if (data.success) {
          setOrderSettings(data.settings || {})
        }
      } catch (error) {
        console.error('Error loading order settings:', error)
      }
    }

    loadSettings()
  }, [deliveryZone])

  useEffect(() => {
    const loadZones = async () => {
      try {
        const response = await fetch('/api/delivery-zones')
        const data = await response.json()
        if (data.success) {
          const zones = data.zones || []
          setDeliveryZones(zones)
          // Зону не выбираем автоматически — она определяется проверкой адреса.
        }
      } catch (error) {
        console.error('Error loading delivery zones:', error)
      }
    }

    loadZones()
  }, [deliveryZone])

  /** Цеха на паузе, позиции которых лежат в корзине (пусто — заказ проходит). */
  const blockedWorkshopsInCart = useMemo<WorkshopId[]>(
    () => blockedWorkshopsForItems(state.items),
    [blockedWorkshopsForItems, state.items]
  )

  /** Позиции вне времени продажи своей категории (бургер положили в 21:50, оформляют в 22:05). */
  const closedWindowsInCart = useMemo(
    () => scheduleClosuresForItems(state.items),
    [scheduleClosuresForItems, state.items]
  )

  /**
   * Строки стоп-листа: товар снят с продажи или размер выключен (стоп-бот,
   * админка, POS) — по опросу /api/kitchen/blocks плюс то, что сервер уже
   * отклонил при отправке. Сервер такую строку не примет — без неё заказ пройдёт.
   */
  const soldOutLinesInCart = useMemo<SoldOutLine<CartItem>[]>(() => {
    const polled = soldOutLinesIn(state.items)
    const seen = new Set(polled.map((line) => line.item.id))
    const rejected = state.items
      .filter((item) => serverRejectedLines[item.id] && !seen.has(item.id))
      .map((item) => ({ item, reason: serverRejectedLines[item.id] }))
    return [...polled, ...rejected]
  }, [soldOutLinesIn, state.items, serverRejectedLines])
  const soldOutReasonForLine = (item: CartItem): SoldOutReason | null =>
    soldOutReasonFor(item) || serverRejectedLines[item.id] || null

  useEffect(() => {
    const evaluateOrderBlock = () => {
      const settings = orderSettings || {}
      const blockedUntil = settings.ordersBlockedUntil ? new Date(settings.ordersBlockedUntil) : null
      const blockReason = settings.ordersBlockedReason || 'Die Küche ist gerade ausgelastet. Bitte versuchen Sie es später.'

      const now = new Date()

      // Приём выключен в админке до ручного включения — сильнее всего остального.
      if (ordersDisabled) {
        setOrderBlocked(true)
        setOrderBlockKind('global')
        setOrderBlockMessage(ORDERS_DISABLED_MESSAGE)
        return
      }

      // Цех из корзины стоит — его сообщение точнее глобального И знает свой
      // срок: при «весь приём 10 мин + суши 30 мин» обещать 10 минут нельзя.
      if (blockedWorkshopsInCart.length > 0) {
        setOrderBlocked(true)
        setOrderBlockKind('kitchen')
        setOrderBlockMessage(kitchenMessageFor(blockedWorkshopsInCart))
        return
      }

      if (blockedUntil && blockedUntil.getTime() > now.getTime()) {
        setOrderBlocked(true)
        setOrderBlockKind('global')
        // {minutes}/@ и {time} в тексте из админки — как в сообщении про цех.
        setOrderBlockMessage(formatBlockTemplate(blockReason, blockedUntil.toISOString(), now))
        return
      }

      // Недельный график (та же функция, что на сервере в POST /api/orders).
      const orderHours = evaluateOrderHours(settings, now, {
        beforeOpen: 'Wir öffnen um {time}',
        afterClose: 'Wir sind geschlossen und morgen wieder für Sie da.',
      })
      if (!orderHours.accepting) {
        setOrderBlocked(true)
        setOrderBlockKind('hours')
        setOrderBlockMessage(orderHours.message || '')
        return
      }

      // Ресторан открыт, но часть корзины вне времени продажи — без неё заказ пройдёт.
      if (closedWindowsInCart.length > 0) {
        setOrderBlocked(true)
        setOrderBlockKind('schedule')
        setOrderBlockMessage(scheduleClosedCartMessage(closedWindowsInCart))
        return
      }

      // Стоп-лист: товар сняли / размер выключили, пока корзина лежала в браузере.
      if (soldOutLinesInCart.length > 0) {
        setOrderBlocked(true)
        setOrderBlockKind('sold_out')
        setOrderBlockMessage(soldOutCartMessage(soldOutLinesInCart))
        return
      }

      setOrderBlocked(false)
      setOrderBlockKind(null)
      setOrderBlockMessage('')
    }

    evaluateOrderBlock()
    const interval = setInterval(evaluateOrderBlock, 60 * 1000)
    return () => clearInterval(interval)
  }, [ordersDisabled, orderSettings, blockedWorkshopsInCart, kitchenMessageFor, closedWindowsInCart, soldOutLinesInCart])
  
  // Sync local state with cart context (only when values actually change)
  useEffect(() => {
    if (state.deliveryType !== deliveryType) {
      setCartDeliveryType(deliveryType as 'delivery' | 'pickup')
    }
  }, [deliveryType, setCartDeliveryType, state.deliveryType])

  // Порог бесплатной доставки — настройка магазина (0 = выключено). Раньше был
  // захардкожен на 30 € и полностью съедал тариф зоны: Mindestbestellwert
  // дальних зон выше порога, поэтому 4–6 € не могли примениться никогда.
  useEffect(() => {
    setFreeDeliveryThreshold(normalizeFreeDeliveryThreshold(orderSettings?.freeDeliveryThreshold))
  }, [orderSettings, setFreeDeliveryThreshold])

  // В корзину кладём ТАРИФ ЗОНЫ как есть — скидку за сумму применяет
  // resolveDeliveryFee внутри calculateTotals, поэтому пересчёт по изменению
  // суммы отдельным эффектом больше не нужен.
  useEffect(() => {
    const zone = deliveryZones.find(z => z._id === deliveryZone)
    if (zone && state.deliveryZone !== deliveryZone) {
      setCartDeliveryZone(deliveryZone, zone.minOrderAmount)
      setDeliveryFee(zone.deliveryFee || 0)
    }
  }, [deliveryZone, deliveryZones, setCartDeliveryZone, setDeliveryFee, state.deliveryZone])

  useEffect(() => {
    if (state.paymentMethod !== paymentMethod) {
      setCartPaymentMethod(paymentMethod)
    }
  }, [paymentMethod, setCartPaymentMethod, state.paymentMethod])

  // Allowlist методов SumUp — запрашиваем при входе на шаг оплаты. Сумму
  // передаём справочно; на пересчёты корзины не перезапрашиваем (allowlist
  // меняется настройками мерчант-аккаунта, прокси кэширует ответ).
  useEffect(() => {
    if (step !== 2) return
    let cancelled = false
    fetch(`/api/payments/sumup/payment-methods?amount=${encodeURIComponent(state.total.toFixed(2))}&currency=EUR`)
      .then((res) => res.json())
      .then((data) => {
        if (cancelled) return
        setAvailableSumUpIds(data?.success && Array.isArray(data.methods) ? data.methods : null)
      })
      .catch(() => {
        if (!cancelled) setAvailableSumUpIds(null)
      })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step])

  // Видимые онлайн-группы: конфиг × allowlist SumUp (единственный источник
  // правды — lib/payments/method-groups). PayPal-пункт от SumUp не зависит.
  const visibleGroups = useMemo(
    () =>
      PAYMENT_METHODS_ENABLED.online
        ? resolveVisibleGroups(availableSumUpIds, {
            paypalConfigured: Boolean(process.env.NEXT_PUBLIC_PAYPAL_CLIENT_ID),
          })
        : [],
    [availableSumUpIds]
  )

  // Выбранный онлайн-метод пропал из allowlist (например, сохранённый в
  // корзине из прошлой сессии) — тихо возвращаемся к дефолту, чтобы не
  // отправить заказ с невидимым методом.
  useEffect(() => {
    if (isOnlineCheckoutMethod(paymentMethod) && !visibleGroups.some((g) => g.id === paymentMethod)) {
      setPaymentMethod(DEFAULT_PAYMENT_METHOD)
    } else if (!isPaymentMethodEnabled(paymentMethod)) {
      setPaymentMethod(DEFAULT_PAYMENT_METHOD)
    }
  }, [paymentMethod, visibleGroups])

  // Префилл контактов (QA #15 «зачем вводить заново?»): сначала прошлый ввод
  // из корзины (переживает перезагрузку), затем профиль залогиненного клиента
  // (/api/customer/me) — имя/телефон/email и адрес по умолчанию. Заполняем
  // ТОЛЬКО пустые поля, пользовательский ввод не перетираем; адрес берём
  // целиком и лишь пока улица не начата (не смешиваем два адреса).
  const prefilledRef = useRef(false)
  useEffect(() => {
    if (prefilledRef.current) return
    prefilledRef.current = true

    type ContactPatch = { name?: string; phone?: string; email?: string }
    type AddressPatch = {
      street?: string
      houseNumber?: string
      postalCode?: string
      city?: string
      floor?: string
      notes?: string
    }
    const fillContact = (src: ContactPatch) => {
      setContactDetails(prev => ({
        ...prev,
        name: prev.name.trim() ? prev.name : src.name || prev.name,
        phone: prev.phone.trim() ? prev.phone : src.phone || prev.phone,
        email: prev.email.trim() ? prev.email : src.email || prev.email,
      }))
    }
    const fillAddress = (addr: AddressPatch | undefined) => {
      // Недописанный адрес (только PLZ/Hausnummer) тоже возвращаем: гость ушёл
      // со страницы посреди ввода и не должен набирать всё заново.
      if (!addr?.street && !addr?.houseNumber && !addr?.postalCode) return
      setContactDetails(prev => {
        if (prev.street.trim() || prev.houseNumber.trim() || prev.postalCode.trim()) return prev
        return {
          ...prev,
          street: addr.street || '',
          houseNumber: addr.houseNumber || '',
          postalCode: addr.postalCode || '',
          city: addr.city || prev.city,
          floor: addr.floor || '',
          notes: prev.notes.trim() ? prev.notes : addr.notes || '',
        }
      })
    }

    // 1) прошлый ввод, сохранённый в корзине
    fillContact({
      name: state.contactInfo?.name,
      phone: state.contactInfo?.phoneNumber,
      email: state.contactInfo?.email,
    })
    fillAddress(state.deliveryAddress)

    // 2) профиль залогиненного клиента — добивает оставшиеся пустыми поля
    fetch('/api/customer/me')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d?.success || !d.user) return
        fillContact({
          name: d.user.name,
          phone: d.user.phoneNumber,
          email: d.user.email || undefined,
        })
        const addresses = Array.isArray(d.user.addresses) ? d.user.addresses : []
        fillAddress(addresses.find((a: any) => a?.isDefault) || addresses[0])
      })
      .catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Единый канал синхронизации контактов/адреса в корзину — работает и для
  // ручного ввода, и для программного префилла. Заодно чинит старый баг:
  // handleContactDetailChange писал ключ `phone`, а поле в contactInfo
  // называется `phoneNumber` — телефон не доезжал до пересчёта акций.
  useEffect(() => {
    const { name, phone, email } = contactDetails
    if (name || phone || email) setContactInfo({ name, phoneNumber: phone, email })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contactDetails.name, contactDetails.phone, contactDetails.email])
  useEffect(() => {
    if (deliveryType !== 'delivery') return
    const { street, houseNumber, postalCode, city, floor, notes } = contactDetails
    if (street || houseNumber || postalCode) {
      setDeliveryAddress({ street, houseNumber, postalCode, city, floor, notes })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    deliveryType,
    contactDetails.street,
    contactDetails.houseNumber,
    contactDetails.postalCode,
    contactDetails.city,
    contactDetails.floor,
    contactDetails.notes,
  ])

  const handleContactDetailChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value, type } = e.target
    const checked = type === 'checkbox' ? (e.target as HTMLInputElement).checked : undefined
    
    setContactDetails(prev => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value
    }))

    // Clear error for this field when user starts typing
    if (errors[name]) {
      setErrors(prev => {
        const newErrors = { ...prev }
        delete newErrors[name]
        return newErrors
      })
    }

    // Синхронизация контактов/адреса в корзину живёт в эффектах выше —
    // единый канал и для ручного ввода, и для префилла.

    // Изменение адреса сбрасывает предыдущую проверку зоны → Weiter снова блокируется.
    if (name === 'street' || name === 'houseNumber' || name === 'postalCode' || name === 'city') {
      if (zoneCheck) setZoneCheck(null)
      if (deliveryZone) setDeliveryZone('')
    }
  }
  
  const validateStep1 = (): boolean => {
    const newErrors: Record<string, string> = {}
    
    // Validate required contact fields
    if (!contactDetails.name.trim()) {
      newErrors.name = t('checkout.errors.name_required', 'Name ist erforderlich')
    }
    
    if (!contactDetails.phone.trim()) {
      newErrors.phone = t('checkout.errors.phone_required', 'Telefonnummer ist erforderlich')
    } else if (!/^[\d\s\-\+\(\)]+$/.test(contactDetails.phone.trim())) {
      newErrors.phone = t('checkout.errors.phone_invalid', 'Bitte geben Sie eine gültige Telefonnummer ein')
    }
    
    // Validate delivery address if delivery is selected
    if (deliveryType === 'delivery') {
      if (!contactDetails.street.trim()) {
        newErrors.street = t('checkout.errors.street_required', 'Straße ist erforderlich')
      }
      
      if (!contactDetails.houseNumber.trim()) {
        newErrors.houseNumber = t('checkout.errors.house_required', 'Hausnummer ist erforderlich')
      }
      
      if (!contactDetails.postalCode.trim()) {
        newErrors.postalCode = t('checkout.errors.postal_required', 'Postleitzahl ist erforderlich')
      } else if (!/^\d{5}$/.test(contactDetails.postalCode.trim())) {
        newErrors.postalCode = t('checkout.errors.postal_invalid', 'Die Postleitzahl muss 5 Ziffern enthalten')
      }
      
      if (!contactDetails.city.trim()) {
        newErrors.city = t('checkout.errors.city_required', 'Ort ist erforderlich')
      }
    }
    
    setErrors(newErrors)
    return Object.keys(newErrors).length === 0
  }
  
  const validateStep2 = (): boolean => {
    const newErrors: Record<string, string> = {}
    if (!paymentMethod) {
      newErrors.paymentMethod = t('checkout.errors.payment_required', 'Bitte wählen Sie eine Zahlungsmethode')
    }
    if (!termsAccepted) {
      newErrors.terms = t('checkout.errors.terms_required', 'Bitte bestätigen Sie AGB und Widerrufsbelehrung')
    }
    setErrors(newErrors)
    return Object.keys(newErrors).length === 0
  }
  
  // AI-проверка адреса доставки через /api/delivery/analyze-address (Claude
  // анализирует зоны из админки; на сервере есть геометрический fallback).
  // Запускается автоматически, без кнопки — см. debounce-эффект ниже.
  const zoneRequestIdRef = useRef(0)
  const runZoneAnalysis = useCallback(async () => {
    const { street, houseNumber, postalCode, city } = contactDetails
    const requestId = ++zoneRequestIdRef.current
    setErrors(prev => { const n = { ...prev }; delete n.zone; return n })
    setCheckingZone(true)
    try {
      const address = `${street.trim()} ${houseNumber.trim()}, ${postalCode.trim()} ${city.trim()}`
      const res = await fetch('/api/delivery/analyze-address', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ address }),
      })
      const data = await res.json()
      if (zoneRequestIdRef.current !== requestId) return // адрес уже изменился — ответ устарел
      if (data.success && data.canDeliver && data.zone) {
        setZoneCheck({ canDeliver: true, zone: data.zone, distance: data.distance, message: data.message })
        setDeliveryZone(String(data.zone.id)) // существующий effect запишет зону/fee в корзину
      } else {
        setZoneCheck({ canDeliver: false, message: data.message, reason: data.reason })
        setDeliveryZone('')
      }
    } catch (_err) {
      if (zoneRequestIdRef.current !== requestId) return
      setZoneCheck({ canDeliver: false, message: t('checkout.zone_check_error', 'Fehler bei der Adressprüfung.') })
    } finally {
      if (zoneRequestIdRef.current === requestId) setCheckingZone(false)
    }
  }, [contactDetails, t])

  // Автозапуск анализа: адрес заполнен полностью → через паузу проверяем.
  // Изменение любого поля адреса сбрасывает zoneCheck (см. handleContactDetailChange),
  // поэтому эффект перезапускается сам; готовый результат повторно не проверяем.
  useEffect(() => {
    if (deliveryType !== 'delivery') return
    if (zoneCheck) return
    const { street, houseNumber, postalCode, city } = contactDetails
    const addressComplete =
      street.trim() && houseNumber.trim() && /^\d{5}$/.test(postalCode.trim()) && city.trim()
    if (!addressComplete) return
    const timer = setTimeout(() => { runZoneAnalysis() }, 800)
    return () => clearTimeout(timer)
  }, [contactDetails, deliveryType, zoneCheck, runZoneAnalysis])

  // Автоподстановка города по PLZ (5 цифр → /api/delivery/plz-city). Поле «Ort»
  // остаётся редактируемым: подставляем только при смене PLZ, ручную правку
  // после этого не трогаем. requestId отсекает устаревшие ответы.
  const plzLookupIdRef = useRef(0)
  const lastPlzLookedUpRef = useRef('')
  useEffect(() => {
    const plz = contactDetails.postalCode.trim()
    if (!/^\d{5}$/.test(plz) || plz === lastPlzLookedUpRef.current) return
    const requestId = ++plzLookupIdRef.current
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/delivery/plz-city?plz=${plz}`)
        const data = await res.json()
        if (plzLookupIdRef.current !== requestId) return
        lastPlzLookedUpRef.current = plz
        if (data.success && data.city && data.city !== contactDetails.city) {
          setContactDetails(prev => ({ ...prev, city: data.city }))
          if (deliveryType === 'delivery') setDeliveryAddress({ city: data.city })
          // Город сменился программно → предыдущая проверка зоны недействительна.
          setZoneCheck(null)
          setDeliveryZone('')
          setErrors(prev => { const n = { ...prev }; delete n.city; return n })
        }
      } catch (_err) {
        // Сервис недоступен — город остаётся как есть, гость правит вручную.
      }
    }, 350)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contactDetails.postalCode, deliveryType])

  // Правило перехода на шаге доставки (pickup — без проверки зоны).
  const deliveryGate = evaluateDeliveryGate({
    deliveryType: deliveryType as 'delivery' | 'pickup',
    addressChecked: !!zoneCheck,
    canDeliver: zoneCheck?.canDeliver ?? false,
    subtotal: merchandiseSubtotal,
    zoneMinOrderAmount: zoneCheck?.canDeliver ? (zoneCheck.zone?.minOrderAmount ?? null) : null,
    acceptMinOrderSurcharge,
  })
  // Сумма доплаты живая: добрал товар — доплата уменьшилась или исчезла.
  // Итоговую сумму пересчитывает сервер по зоне (здесь — только показ).
  const minOrderSurcharge =
    deliveryGate.reason === 'min_order_surcharge' ? (deliveryGate.shortfall ?? 0) : 0
  const minOrderShortfall =
    deliveryGate.reason === 'below_min_order' || deliveryGate.reason === 'min_order_surcharge'
      ? (deliveryGate.shortfall ?? 0)
      : 0
  const displayTotal = state.total + minOrderSurcharge

  // Согласие давалось на конкретную зону и сумму: другая зона — спросить заново.
  const surchargeZoneId = zoneCheck?.zone?.id
  useEffect(() => {
    setAcceptMinOrderSurcharge(false)
  }, [surchargeZoneId])

  const openTopUp = () => setTopUpMode(minOrderShortfall > 0 ? 'min_order' : 'browse')

  // Правка состава прямо в оформлении (передумал — убрал, взял другое).
  // Пока открыта онлайн-оплата, черновик заказа уже создан с суммой — состав
  // замораживаем, иначе оплатится старая корзина.
  const itemsLocked = !!onlinePay || isSubmitting
  const changeItemQuantity = (itemId: string, quantity: number) => {
    if (quantity < 1) removeItem(itemId)
    else updateItem(itemId, { quantity })
  }
  // «Nicht verfügbare Artikel entfernen» из баннера стоп-листа: убираем все
  // такие строки и снимаем ошибку отправки, которая о них говорила.
  const removeSoldOutLines = () => {
    soldOutLinesInCart.forEach((line) => removeItem(line.item.id))
    setErrors(prev => { const n = { ...prev }; delete n.submit; return n })
  }

  const chooseMinOrderSurcharge = (accept: boolean) => {
    setAcceptMinOrderSurcharge(accept)
    setTopUpMode(null)
    if (accept) setErrors(prev => { const n = { ...prev }; delete n.zone; return n })
  }

  const handleNextStep = () => {
    // Пауза приёма (весь приём или цех из корзины) — дальше не пускаем ни с
    // какого шага, чтобы гость не узнавал об этом только на оплате.
    if (orderBlocked) {
      setErrors(prev => ({ ...prev, submit: orderBlockMessage }))
      return
    }
    if (step === 1) {
      if (!validateStep1()) {
        return
      }
      // Доставка: не пускаем дальше без валидной зоны / при сумме ниже min-order.
      if (deliveryType === 'delivery' && !deliveryGate.allowed) {
        setErrors(prev => ({
          ...prev,
          zone:
            deliveryGate.reason === 'below_min_order'
              ? `Mindestbestellwert für diese Zone: ${formatEuro(zoneCheck?.zone?.minOrderAmount ?? 0)}. Es fehlen noch ${formatEuro(deliveryGate.shortfall ?? 0)}.`
              : deliveryGate.reason === 'outside_zone'
                ? t('checkout.zone_outside', 'Ihre Adresse liegt außerhalb des Liefergebiets.')
                : checkingZone
                  ? t('checkout.zone_check_running', 'Ihre Adresse wird gerade geprüft – einen Moment bitte.')
                  : t('checkout.zone_check_required', 'Bitte geben Sie Ihre vollständige Lieferadresse ein – sie wird automatisch geprüft.'),
        }))
        return
      }
      // Save contact info to cart context
      setContactInfo({
        name: contactDetails.name,
        phoneNumber: contactDetails.phone,
        email: contactDetails.email || undefined
      })
      if (deliveryType === 'delivery') {
        setDeliveryAddress({
          street: contactDetails.street,
          houseNumber: contactDetails.houseNumber,
          postalCode: contactDetails.postalCode,
          city: contactDetails.city,
          floor: contactDetails.floor || undefined,
          notes: contactDetails.notes || undefined
        })
      }
    } else if (step === 2) {
      if (!validateStep2()) {
        return
      }
    }
    
    setStep(prev => prev + 1)
  }
  
  const handlePreviousStep = () => {
    setStep(prev => prev - 1)
  }

  // Новый шаг (и панель онлайн-оплаты) показываем с начала: «Weiter» стоит
  // внизу длинной формы, и без прокрутки шаг оплаты открывался с низа
  // страницы — гость видел AGB-галочку, а не выбор способа оплаты.
  const onlinePayOpen = !!onlinePay
  const firstStepRenderRef = useRef(true)
  useEffect(() => {
    if (firstStepRenderRef.current) {
      firstStepRenderRef.current = false
      return
    }
    window.scrollTo({ top: 0, behavior: 'auto' })
  }, [step, onlinePayOpen])
  
  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault()

    // Двойной клик по кнопке оплаты: пока сабмит в полёте — no-op
    // (ровно один draft-заказ, один SumUp-checkout, один mount виджета).
    if (isSubmitting || submitInFlightRef.current) return

    if (state.items.length === 0) {
      setErrors({ submit: t('checkout.errors.cart_empty', 'Ihr Warenkorb ist leer. Bitte legen Sie zuerst Artikel in den Warenkorb.') })
      return
    }

    if (orderBlocked) {
      setErrors({ submit: orderBlockMessage || t('checkout.errors.closed', 'Derzeit nehmen wir keine Bestellungen an.') })
      return
    }

    // Состав можно править и на шаге оплаты — минимум зоны перепроверяем.
    if (deliveryType === 'delivery' && !deliveryGate.allowed) {
      setErrors({
        submit: deliveryGate.reason === 'below_min_order'
          ? t('checkout.errors.below_min_order', 'Der Mindestbestellwert ist nicht erreicht. Bitte fügen Sie Artikel hinzu oder zahlen Sie die Differenz.')
          : t('checkout.zone_check_required', 'Bitte geben Sie Ihre vollständige Lieferadresse ein – sie wird automatisch geprüft.'),
      })
      return
    }

    if (!termsAccepted) {
      setErrors({ terms: t('checkout.errors.terms_required', 'Bitte bestätigen Sie AGB und Widerrufsbelehrung') })
      return
    }

    // Онлайн-метод должен быть видимой группой (конфиг × allowlist SumUp);
    // иначе просим выбрать способ заново.
    const selectedGroup = isOnlineCheckoutMethod(paymentMethod)
      ? visibleGroups.find((g) => g.id === paymentMethod) || null
      : null
    if (isOnlineCheckoutMethod(paymentMethod) && !selectedGroup) {
      setErrors({ paymentMethod: t('checkout.errors.payment_required', 'Bitte wählen Sie eine Zahlungsmethode') })
      return
    }

    submitInFlightRef.current = true
    setIsSubmitting(true)
    setErrors({})

    try {
      // Страховка: пока клиент заполнял форму, выбранный слот мог перестать
      // проходить минимальный запас (60/90 мин) — тогда «как можно раньше».
      const submitDesiredTime = (() => {
        if (!desiredDeliveryTime) return undefined
        const slots = getDeliveryTimeSlots(
          orderSettings?.deliverySlotStart ?? '17:00',
          orderSettings?.deliverySlotEnd ?? '21:30',
          Number(orderSettings?.deliverySlotStepMinutes) || 5
        )
        const valid = filterSlotsByCurrentTime(
          slots,
          orderSettings?.ordersTimeZone || 'Europe/Berlin',
          minLeadMinutesForCart(state.items)
        )
        return valid.includes(desiredDeliveryTime) ? desiredDeliveryTime : undefined
      })()

      // Prepare order data
      const orderData = {
        items: state.items,
        customerName: contactDetails.name,
        phoneNumber: contactDetails.phone,
        email: contactDetails.email || undefined,
        deliveryType: deliveryType,
        smsMarketingConsent: smsConsent,
        deliveryAddress: deliveryType === 'delivery' ? {
          street: contactDetails.street,
          houseNumber: contactDetails.houseNumber,
          postalCode: contactDetails.postalCode,
          city: contactDetails.city,
          floor: contactDetails.floor || undefined,
          notes: contactDetails.notes || undefined
        } : undefined,
        // Онлайн-методы (SumUp-группы и PayPal) — клиентский выбор; в БД заказ
        // остаётся 'online' (гейт принт-агента/чеки не меняются), провайдер
        // фиксируется в payments.
        paymentMethod: isOnlineCheckoutMethod(paymentMethod) ? 'online' : paymentMethod,
        subtotal: merchandiseSubtotal,
        tax: 0,
        // Тариф зоны, а не итоговая сумма: скидку за сумму заказа применяет
        // сервер (он же — источник правды по тарифу, см. deliveryZoneId).
        deliveryFee: state.zoneDeliveryFee,
        deliveryZoneId: state.deliveryZone || undefined,
        // Согласие на Mindermengenzuschlag; сумму сервер считает сам по зоне.
        acceptMinOrderSurcharge: minOrderSurcharge > 0,
        total: displayTotal,
        loyaltyPointsToRedeem: state.loyaltyPointsToRedeem || 0,
        couponCode: state.couponCode,
        discount: state.couponDiscount > 0 ? {
          code: state.couponCode,
          amount: state.couponDiscount,
          type: 'fixed' as const
        } : undefined,
        notes: contactDetails.notes || undefined,
        desiredDeliveryTime: submitDesiredTime,
        // выбор акций — чтобы заказ применил скидку и добавил BOGO/подарок (идёт в чек и Telegram)
        promotionPromoCode: state.promotionPromoCode || undefined,
        selectedBogoSecond: Object.entries(state.selectedBogoSecond || {}).flatMap(
          ([promotionId, sels]) =>
            (Array.isArray(sels) ? sels : [sels]).map((s: any) => ({
              promotionId,
              // новый формат: {itemId, productId}; страховка для старого (строка)
              productId: typeof s === 'string' ? s : s?.productId,
            }))
        ),
        selectedFreeGifts: Object.entries(state.selectedFreeGifts || {}).map(
          ([promotionId, productId]) => ({ promotionId, productId })
        ),
        declinedFreeGifts: Object.entries(state.declinedFreeGifts || {})
          .filter(([, declined]) => declined)
          .map(([promotionId]) => promotionId),
      }
      
      // Create order via API
      const response = await fetch('/api/orders', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(orderData)
      })
      
      const data = await response.json()
      
      console.log('Order response:', data)
      
      if (!response.ok || !data.success) {
        if (data.code === ORDERS_DISABLED_CODE) markOrdersDisabled()
        // Стоп-лист сработал на сервере (403 unavailableProductIds / 400 про
        // размер): помечаем именно эти строки, а не только общий текст ошибки.
        const rejectedLines = linesFromOrderRejection(state.items, response.status, data)
        if (rejectedLines.length > 0) {
          setServerRejectedLines(prev => ({
            ...prev,
            ...Object.fromEntries(rejectedLines.map((line) => [line.item.id, line.reason])),
          }))
        }
        const errorMessage = data.error || t('checkout.errors.order_failed', 'Bestellung konnte nicht erstellt werden')
        console.error('Order creation failed:', errorMessage)
        throw new Error(errorMessage)
      }
      
      if (!data.order || !data.order.id) {
        console.error('Invalid order response:', data)
        throw new Error(t('checkout.errors.server_response', 'Ungültige Antwort vom Server'))
      }
      
      // Подписанный токен доступа к заказу — по нему страница подтверждения
      // открывает заказ и счёт без сессии. Телефон в query больше не шлём.
      // Заказ на сервере уже СОЗДАН. Бросок из sessionStorage (заблокированные
      // cookies / приватный режим на iOS) улетал бы в общий catch, показывал
      // «попробуйте ещё раз» — и клиент оформлял ДУБЛЬ. Токен не критичен:
      // без него страница подтверждения откроется по cookie-сессии.
      if (data.order.accessToken) {
        storageSet(`order:${data.order.id}:token`, data.order.accessToken, 'session')
      }

      // Онлайн-оплата: на сервере создан ДРАФТ (status 'pending_payment', без
      // номера) — в «Заказы» и на кухню он не попадает. «Новым» заказ становится
      // только после серверного подтверждения оплаты (webhook/confirm); отмена
      // или закрытие окна заказ не создают, брошенные драфты чистит TTL-джоба.
      // Показываем модалку с виджетом выбранного провайдера; корзину чистим и
      // редиректим только после подтверждения оплаты.
      if (selectedGroup) {
        if (selectedGroup.provider === 'sumup') {
          // SumUp-группа (Karte / Apple Pay / Google Pay; позже SEPA): checkout
          // создаётся сразу, виджет монтируется с whitelist'ом группы.
          const checkoutRes = await fetch('/api/payments/sumup/checkout', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ orderId: data.order.id }),
          })
          const checkoutData = await checkoutRes.json()
          if (!checkoutRes.ok || !checkoutData.success) {
            throw new Error(checkoutData.error || t('checkout.errors.payment_init', 'Online-Zahlung konnte nicht gestartet werden'))
          }
          setOnlinePay({
            orderId: data.order.id,
            amount: checkoutData.amount,
            method: selectedGroup.id,
            sumupIds: selectedGroup.effectiveSumupIds,
            sumupCheckoutId: checkoutData.checkoutId,
            accessToken: data.order.accessToken || null,
          })
        } else {
          // PayPal-группы (жёлтая кнопка или SEPA-Lastschrift): Order создаётся
          // лениво самой кнопкой (createOrder → /api/payments/paypal/create-order);
          // сумма — на сервере.
          setOnlinePay({
            orderId: data.order.id,
            amount: data.order.total,
            method: selectedGroup.id,
            sumupIds: [],
            sumupCheckoutId: null,
            accessToken: data.order.accessToken || null,
          })
        }
        submitInFlightRef.current = false
        setIsSubmitting(false)
        return
      }

      // Оплата при получении: сразу завершаем оформление.
      clearCart()

      // Redirect to confirmation page
      console.log('Redirecting to:', `/checkout/confirmation/${data.order.id}`)
      window.location.href = `/checkout/confirmation/${data.order.id}`
    } catch (error: any) {
      console.error('Error submitting order:', error)
      setErrors({ submit: error.message || t('checkout.errors.submit_generic', 'Beim Abschließen der Bestellung ist ein Fehler aufgetreten. Bitte versuchen Sie es erneut.') })
      submitInFlightRef.current = false
      setIsSubmitting(false)
    }
  }
  
  // Виджет SumUp сообщил об оплате → подтверждаем на сервере (источник истины),
  // и только при успехе чистим корзину и уходим на страницу подтверждения.
  const handleSumUpPaid = useCallback(async () => {
    if (!onlinePay || !onlinePay.sumupCheckoutId) return
    try {
      const res = await fetch('/api/payments/sumup/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId: onlinePay.orderId, checkoutId: onlinePay.sumupCheckoutId }),
      })
      const data = await res.json()
      if (!res.ok || !data.success) {
        // Отложенные методы (redirect-APM / direct debit): checkout ещё PENDING —
        // деньги в обработке, финал придёт вебхуком. Уходим на подтверждение
        // без ?paid=1 (как PayPal-pending), заказ допромоутит вебхук.
        if (res.status === 402 && data?.status === 'PENDING') {
          const pendingOrderId = onlinePay.orderId
          setOnlinePay(null)
          clearCart()
          window.location.href = `/checkout/confirmation/${pendingOrderId}`
          return
        }
        throw new Error(data.error || t('checkout.errors.payment_confirm', 'Zahlung konnte nicht bestätigt werden'))
      }
      const orderId = onlinePay.orderId
      setOnlinePay(null)
      clearCart()
      // ?paid=1 → на странице подтверждения автоматически всплывёт НДС-чек (Beleg).
      window.location.href = `/checkout/confirmation/${orderId}?paid=1`
    } catch (error: any) {
      setErrors({ submit: error.message || t('checkout.errors.payment_confirm', 'Zahlung konnte nicht bestätigt werden') })
    }
  }, [onlinePay, clearCart, t])

  const handleSumUpError = useCallback((message: string) => {
    setErrors({ submit: message })
  }, [])

  // PayPal: capture уже подтверждён сервером (/api/payments/paypal/capture) —
  // здесь только завершение оформления.
  const handlePayPalPaid = useCallback(() => {
    if (!onlinePay) return
    const orderId = onlinePay.orderId
    setOnlinePay(null)
    clearCart()
    window.location.href = `/checkout/confirmation/${orderId}?paid=1`
  }, [onlinePay, clearCart])

  // Capture PENDING: деньги в обработке, финальный статус придёт вебхуком.
  // Уходим на подтверждение без ?paid=1 (чек появится после оплаты).
  const handlePayPalPending = useCallback(() => {
    if (!onlinePay) return
    const orderId = onlinePay.orderId
    setOnlinePay(null)
    clearCart()
    window.location.href = `/checkout/confirmation/${orderId}`
  }, [onlinePay, clearCart])

  // Покупатель закрыл PayPal-окно: заказ остаётся pending, корзина и модалка
  // целы — можно попробовать снова или переключиться на SumUp.
  const handlePayPalCancel = useCallback(() => {
    setErrors({})
  }, [])

  const handlePayPalError = useCallback((message: string) => {
    setErrors({ submit: message })
  }, [])

  // Выбор метода — только в плоском списке шага 2; повторного выбора после
  // сабмита нет («Zurück» в платёжной панели возвращает к списку).
  const selectPaymentMethod = (method: CheckoutPaymentMethod) => {
    setPaymentMethod(method)
    if (errors.paymentMethod) {
      setErrors(prev => {
        const newErrors = { ...prev }
        delete newErrors.paymentMethod
        return newErrors
      })
    }
  }

  const totalItems = state.items.reduce((sum, item) => sum + item.quantity, 0) + bogoItemCount

  // Блок «не хватает до минимума»: на шаге адреса — под проверкой зоны, на
  // шаге оплаты — сверху (в сводке гость может убрать товар и снова уйти ниже
  // минимума, а заказ ниже минимума отправлять нельзя).
  const renderMinOrderBox = (spacing: 'mt-3' | 'mb-4') => {
    if (minOrderShortfall <= 0) return null
    return (
      <div
        className={`${spacing} rounded-lg border p-4 ${
          minOrderSurcharge > 0 ? 'border-gray-200 bg-gray-50' : 'border-red-200 bg-red-50'
        }`}
      >
        <p className={`text-sm ${minOrderSurcharge > 0 ? 'text-gray-700' : 'text-red-700'}`}>
          {t('checkout.min_order_zone', 'Mindestbestellwert für dieses Gebiet')}:{' '}
          <NoTranslate className="font-semibold">{formatEuro(zoneCheck?.zone?.minOrderAmount ?? 0)}</NoTranslate>.{' '}
          {t('checkout.min_order_missing', 'Es fehlen')}{' '}
          <NoTranslate className="font-semibold">{formatEuro(minOrderShortfall)}</NoTranslate>.
        </p>
        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <button
            type="button"
            onClick={openTopUp}
            className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-primary-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-primary-700"
          >
            <Plus className="h-4 w-4 shrink-0" />
            {t('checkout.topup_open', 'Artikel hinzufügen')}
          </button>
          <label
            className={`flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg border px-4 py-2.5 text-sm font-semibold transition-colors ${
              minOrderSurcharge > 0
                ? 'border-primary-600 bg-primary-50 text-primary-700'
                : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50'
            }`}
          >
            <input
              type="checkbox"
              className="h-4 w-4 rounded border-gray-300 text-primary-600 focus:ring-primary-600"
              checked={acceptMinOrderSurcharge}
              onChange={(e) => chooseMinOrderSurcharge(e.target.checked)}
            />
            <span>
              {t('checkout.surcharge_pay', 'Differenz zahlen')}{' '}
              <NoTranslate>(+{formatEuro(minOrderShortfall)})</NoTranslate>
            </span>
          </label>
        </div>
        {minOrderSurcharge > 0 && (
          <p className="mt-2 text-xs text-gray-600">
            {t(
              'checkout.surcharge_hint',
              'Der fehlende Betrag wird als Mindermengenzuschlag berechnet. Fügen Sie Artikel hinzu, sinkt der Zuschlag automatisch.'
            )}
          </p>
        )}
      </div>
    )
  }

  
  return (
    <div className="container mx-auto px-4 py-8">
      <Link href="/cart" className="flex items-center text-primary-600 mb-6">
        <ChevronLeft className="w-5 h-5 mr-1" />
        {t('checkout.back_to_cart', 'Zurück zum Warenkorb')}
      </Link>
      
      <h1 className="text-3xl font-bold mb-8">{t('checkout.title', 'Bestellung abschließen')}</h1>
      
      {/* Steps Progress */}
      <div className="flex mb-10">
        <div className="flex-1">
          <div className={`h-1 ${step >= 1 ? 'bg-primary-600' : 'bg-gray-200'}`}></div>
          <div className="mt-2 text-center">
            <span className={`inline-flex items-center justify-center w-8 h-8 rounded-full ${
              step >= 1 ? 'bg-primary-600 text-white' : 'bg-gray-200 text-gray-600'
            }`}>
              1
            </span>
            <p className="mt-1 text-sm">{deliveryType === 'pickup' ? t('checkout.steps.contact', 'Kontakt') : t('checkout.steps.address', 'Adresse')}</p>
          </div>
        </div>
        
        <div className="flex-1">
          <div className={`h-1 ${step >= 2 ? 'bg-primary-600' : 'bg-gray-200'}`}></div>
          <div className="mt-2 text-center">
            <span className={`inline-flex items-center justify-center w-8 h-8 rounded-full ${
              step >= 2 ? 'bg-primary-600 text-white' : 'bg-gray-200 text-gray-600'
            }`}>
              2
            </span>
            <p className="mt-1 text-sm">{t('checkout.steps.payment', 'Zahlung')}</p>
          </div>
        </div>
        
        <div className="flex-1">
          <div className={`h-1 ${step >= 3 ? 'bg-primary-600' : 'bg-gray-200'}`}></div>
          <div className="mt-2 text-center">
            <span className={`inline-flex items-center justify-center w-8 h-8 rounded-full ${
              step >= 3 ? 'bg-primary-600 text-white' : 'bg-gray-200 text-gray-600'
            }`}>
              3
            </span>
            <p className="mt-1 text-sm">{t('checkout.steps.confirmation', 'Bestätigung')}</p>
          </div>
        </div>
      </div>
      
      {/* Пауза приёма (весь приём или цех) — видно на КАЖДОМ шаге, а не только
          перед оплатой: стоп мог начаться уже с наполненной корзиной. */}
      {orderBlocked && orderBlockKind !== 'sold_out' && (
        <div className="mb-6 flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4">
          <span className="text-2xl leading-none" aria-hidden="true">
            ⏸️
          </span>
          <p className="text-sm leading-6 text-amber-900">{orderBlockMessage}</p>
        </div>
      )}
      {/* Стоп-лист: перечень строк, которые сервер не примет, и «убрать все». */}
      <SoldOutSummary
        lines={soldOutLinesInCart}
        onRemoveAll={itemsLocked ? undefined : removeSoldOutLines}
        t={t}
        className="mb-6"
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2">
          {/* Step 1: Delivery Info */}
          {step === 1 && (
            <div className="bg-white rounded-lg shadow-md p-6">
              <h2 className="text-xl font-semibold mb-4">
                {deliveryType === 'pickup'
                  ? t('checkout.pickup_info', 'Abholinformationen')
                  : t('checkout.delivery_info', 'Lieferinformationen')}
              </h2>
              
              <div className="mb-6">
                <label className="block text-gray-700 font-medium mb-2">{t('checkout.delivery_type_label', 'Wählen Sie die Art der Übergabe:')}</label>
                <div className="flex flex-col md:flex-row gap-4">
                  <label className={`flex items-center p-4 border rounded-lg cursor-pointer ${
                    deliveryType === 'delivery' 
                      ? 'border-primary-600 bg-primary-50'
                      : 'border-gray-200 hover:border-gray-300'
                  }`}>
                    <input
                      type="radio"
                      name="deliveryType"
                      value="delivery"
                      checked={deliveryType === 'delivery'}
                      onChange={(e) => setDeliveryType(e.target.value as 'delivery' | 'pickup')}
                      className="sr-only"
                    />
                    <Truck className="h-6 w-6 mr-3 text-primary-600" />
                    <div>
                      <p className="font-medium">{t('checkout.delivery', 'Lieferung')}</p>
                      {deliveryFacts.timeRange && (
                        <p className="text-sm text-gray-500">
                          {fillTemplate(t('checkout.delivery_time', 'In der Regel {time} Minuten'), { time: deliveryFacts.timeRange })}
                        </p>
                      )}
                    </div>
                    {deliveryType === 'delivery' && (
                      <Check className="h-5 w-5 ml-auto text-primary-600" />
                    )}
                  </label>
                  
                  <label className={`flex items-center p-4 border rounded-lg cursor-pointer ${
                    deliveryType === 'pickup' 
                      ? 'border-primary-600 bg-primary-50'
                      : 'border-gray-200 hover:border-gray-300'
                  }`}>
                    <input
                      type="radio"
                      name="deliveryType"
                      value="pickup"
                      checked={deliveryType === 'pickup'}
                      onChange={(e) => setDeliveryType(e.target.value as 'delivery' | 'pickup')}
                      className="sr-only"
                    />
                    <div className="h-6 w-6 mr-3 text-primary-600 flex items-center justify-center">
                      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-6 h-6">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 21v-7.5a.75.75 0 01.75-.75h3a.75.75 0 01.75.75V21m-4.5 0H2.36m11.14 0H18m0 0h3.64m-1.39 0V9.349m-16.5 11.65V9.35m0 0a3.001 3.001 0 003.75-.615A2.993 2.993 0 009.75 9.75c.896 0 1.7-.393 2.25-1.016a2.993 2.993 0 002.25 1.016c.896 0 1.7-.393 2.25-1.016a3.001 3.001 0 003.75.614m-16.5 0a3.004 3.004 0 01-.621-4.72L4.318 3.44A1.5 1.5 0 015.378 3h13.243a1.5 1.5 0 011.06.44l1.19 1.189a3 3 0 01-.621 4.72m-13.5 8.65h3.75a.75.75 0 00.75-.75V13.5a.75.75 0 00-.75-.75H6.75a.75.75 0 00-.75.75v3.75c0 .415.336.75.75.75z" />
                      </svg>
                    </div>
                    <div>
                      <p className="font-medium">{t('checkout.pickup', 'Abholung')}</p>
                      <p className="text-sm text-gray-500">{t('checkout.pickup_time', '15-20 Minuten')}</p>
                    </div>
                    {deliveryType === 'pickup' && (
                      <Check className="h-5 w-5 ml-auto text-primary-600" />
                    )}
                  </label>
                </div>
              </div>
              
              <div className="mb-6">
                  {deliveryType === 'delivery' ? (
                    <p className="text-sm text-gray-600">
                      {t('checkout.zone_auto_hint', 'Ihr Liefergebiet wird anhand Ihrer Adresse unten geprüft.')}
                    </p>
                  ) : (
                    // Самовывоз: гостю нужно знать, КУДА идти — раньше адреса
                    // не было ни здесь, ни на шаге оплаты.
                    <div className="flex items-start gap-3 rounded-lg border border-gray-200 bg-gray-50 p-4">
                      <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-primary-600" aria-hidden="true" />
                      <div className="min-w-0 text-sm">
                        <p className="font-medium text-gray-900">{t('checkout.pickup_at', 'Abholung bei')}</p>
                        <p className="text-gray-700">{deliveryFacts.storeAddress || 'Kurhausstraße 11A, 97688 Bad Kissingen'}</p>
                        <a
                          href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(deliveryFacts.storeAddress || 'Kurhausstraße 11A, 97688 Bad Kissingen')}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-1 inline-block font-medium text-primary-700 underline-offset-2 hover:underline"
                        >
                          {t('checkout.pickup_route', 'Route anzeigen')}
                        </a>
                      </div>
                    </div>
                  )}

                  {(() => {
                    const start = orderSettings?.deliverySlotStart ?? '17:00'
                    const end = orderSettings?.deliverySlotEnd ?? '21:30'
                    const step = Number(orderSettings?.deliverySlotStepMinutes) || 5
                    const timeZone = orderSettings?.ordersTimeZone || 'Europe/Berlin'
                    const minLeadMinutes = minLeadMinutesForCart(state.items)
                    const slots = getDeliveryTimeSlots(start, end, step)
                    const visibleSlots = filterSlotsByCurrentTime(slots, timeZone, minLeadMinutes)
                    return (
                      <div className="mt-4">
                        <label htmlFor="desired-time" className="block text-gray-700 font-medium mb-2">
                          {deliveryType === 'pickup'
                            ? t('checkout.desired_pickup_time', 'Gewünschte Abholzeit')
                            : t('checkout.desired_delivery_time', 'Gewünschte Lieferzeit')}
                        </label>
                        <select
                          id="desired-time"
                          className="input"
                          value={visibleSlots.includes(desiredDeliveryTime) ? desiredDeliveryTime : ''}
                          onChange={(e) => setDesiredDeliveryTime(e.target.value)}
                        >
                          <option value="">{t('checkout.as_soon_as_possible', 'So schnell wie möglich')}</option>
                          {visibleSlots.map((slot) => (
                            <option key={slot} value={slot}>{slot}</option>
                          ))}
                        </select>
                        <p className="text-xs text-gray-500 mt-1">
                          {String(t('checkout.desired_time_min_lead', 'Wunschzeit frühestens in {min} Minuten')).replace('{min}', String(minLeadMinutes))}
                        </p>
                      </div>
                    )
                  })()}
              </div>
              
              <h3 className="text-lg font-medium mb-4">{t('checkout.contact_info', 'Kontaktinformationen')}</h3>
              
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
                <div>
                  <label htmlFor="name" className="block text-gray-700 text-sm font-medium mb-1">{t('checkout.name', 'Name')} *</label>
                  <input
                    id="name"
                    name="name"
                    type="text"
                    required
                    className={`input ${errors.name ? 'border-red-500' : ''}`}
                    value={contactDetails.name}
                    onChange={handleContactDetailChange}
                  />
                  {errors.name && <p className="text-red-500 text-xs mt-1">{errors.name}</p>}
                </div>
                
                <div>
                  <label htmlFor="phone" className="block text-gray-700 text-sm font-medium mb-1">{t('checkout.phone', 'Telefon')} *</label>
                  <input
                    id="phone"
                    name="phone"
                    type="tel"
                    required
                    className={`input ${errors.phone ? 'border-red-500' : ''}`}
                    value={contactDetails.phone}
                    onChange={handleContactDetailChange}
                  />
                  {errors.phone && <p className="text-red-500 text-xs mt-1">{errors.phone}</p>}
                </div>
              </div>
              
              <div className="mb-4">
                <label htmlFor="email" className="block text-gray-700 text-sm font-medium mb-1">{t('checkout.email', 'Email')}</label>
                <input
                  id="email"
                  name="email"
                  type="email"
                  className="input"
                  value={contactDetails.email}
                  onChange={handleContactDetailChange}
                />
                <p className="text-xs text-gray-500 mt-1">{t('checkout.email_hint', 'An diese Adresse wird der Beleg gesendet')}</p>
                <p className="text-xs text-gray-500 mt-1">
                  {t(
                    'checkout.email_marketing_notice',
                    'Wir können Ihre E-Mail-Adresse nutzen, um Sie über eigene ähnliche Angebote zu informieren (§ 7 Abs. 3 UWG). Sie können dem jederzeit über den Abmelde-Link in jeder E-Mail oder per Nachricht an info@dumbospizza.de widersprechen.'
                  )}{' '}
                  <Link href="/datenschutz" className="underline hover:text-gray-600" target="_blank" rel="noreferrer">
                    {t('checkout.email_marketing_more', 'Mehr im Datenschutz')}
                  </Link>
                </p>
              </div>
              
              {deliveryType === 'delivery' && (
                <>
                  <h3 className="text-lg font-medium mb-4">{t('checkout.address_title', 'Lieferadresse')}</h3>
                  
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
                    <div>
                      <label htmlFor="street" className="block text-gray-700 text-sm font-medium mb-1">{t('checkout.street', 'Straße')} *</label>
                      <input
                        id="street"
                        name="street"
                        type="text"
                        required
                        className={`input ${errors.street ? 'border-red-500' : ''}`}
                        value={contactDetails.street}
                        onChange={handleContactDetailChange}
                      />
                      {errors.street && <p className="text-red-500 text-xs mt-1">{errors.street}</p>}
                    </div>
                    
                    <div>
                      <label htmlFor="houseNumber" className="block text-gray-700 text-sm font-medium mb-1">{t('checkout.house_number', 'Hausnummer')} *</label>
                      <input
                        id="houseNumber"
                        name="houseNumber"
                        type="text"
                        required
                        className={`input ${errors.houseNumber ? 'border-red-500' : ''}`}
                        value={contactDetails.houseNumber}
                        onChange={handleContactDetailChange}
                      />
                      {errors.houseNumber && <p className="text-red-500 text-xs mt-1">{errors.houseNumber}</p>}
                    </div>
                  </div>
                  
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
                    <div>
                      <label htmlFor="postalCode" className="block text-gray-700 text-sm font-medium mb-1">{t('checkout.postal_code', 'Postleitzahl')} *</label>
                      <input
                        id="postalCode"
                        name="postalCode"
                        type="text"
                        required
                        className={`input ${errors.postalCode ? 'border-red-500' : ''}`}
                        placeholder="97688"
                        value={contactDetails.postalCode}
                        onChange={handleContactDetailChange}
                      />
                      {errors.postalCode && <p className="text-red-500 text-xs mt-1">{errors.postalCode}</p>}
                    </div>
                    
                    <div>
                      <label htmlFor="city" className="block text-gray-700 text-sm font-medium mb-1">{t('checkout.city', 'Ort')} *</label>
                      <input
                        id="city"
                        name="city"
                        type="text"
                        required
                        className={`input ${errors.city ? 'border-red-500' : ''}`}
                        value={contactDetails.city}
                        onChange={handleContactDetailChange}
                      />
                      {errors.city && <p className="text-red-500 text-xs mt-1">{errors.city}</p>}
                    </div>
                  </div>
                  
                  <div className="mb-4">
                    <label htmlFor="floor" className="block text-gray-700 text-sm font-medium mb-1">{t('checkout.floor', 'Etage / Wohnung')}</label>
                    <input
                      id="floor"
                      name="floor"
                      type="text"
                      className="input"
                      value={contactDetails.floor}
                      onChange={handleContactDetailChange}
                    />
                  </div>

                  {/* Автоматическая AI-проверка зоны доставки по адресу (без кнопки) */}
                  <div className="mb-6">
                    {checkingZone && (
                      <p className="flex items-center text-sm text-gray-600">
                        <Loader2 className="mr-2 h-4 w-4 shrink-0 animate-spin" />
                        {t('checkout.zone_checking', 'Ihre Adresse wird geprüft…')}
                      </p>
                    )}

                    {errors.zone && <p className="mt-2 text-sm text-red-600">{errors.zone}</p>}

                    {!checkingZone && zoneCheck?.canDeliver && (
                      <p className="mt-2 text-sm text-green-700">
                        {zoneCheck.message || t('checkout.zone_ok', 'Lieferung möglich.')}
                      </p>
                    )}
                    {!checkingZone && zoneCheck && !zoneCheck.canDeliver && zoneCheck.message && (
                      <p className="mt-2 text-sm text-red-600">{zoneCheck.message}</p>
                    )}

                    {renderMinOrderBox('mt-3')}
                  </div>
                </>
              )}
              
              <div className="mb-6">
                <label htmlFor="notes" className="block text-gray-700 text-sm font-medium mb-1">{t('checkout.notes', 'Hinweise zur Bestellung')}</label>
                <textarea
                  id="notes"
                  name="notes"
                  rows={3}
                  className="input resize-none"
                  placeholder={t('checkout.notes_placeholder', 'Besondere Wünsche oder Hinweise')}
                  value={contactDetails.notes}
                  onChange={handleContactDetailChange}
                ></textarea>
              </div>
              
              <div className="mb-6">
                <label className="flex items-center">
                  <input
                    type="checkbox"
                    name="saveAddress"
                    checked={contactDetails.saveAddress}
                    onChange={handleContactDetailChange}
                    className="h-4 w-4 text-primary-600 focus:ring-primary-600 border-gray-300 rounded"
                  />
                  <span className="ml-2 text-gray-700">{t('checkout.save_info', 'Informationen für nächste Bestellungen speichern')}</span>
                </label>
              </div>
              
              <div className="flex justify-end">
                <button
                  type="button"
                  className="btn-primary disabled:opacity-50 disabled:cursor-not-allowed"
                  onClick={handleNextStep}
                  disabled={orderBlocked || (deliveryType === 'delivery' && !deliveryGate.allowed)}
                  title={orderBlockKind === 'sold_out' ? orderBlockMessage : undefined}
                >
                  {orderBlocked
                    ? orderBlockKind === 'sold_out'
                      ? t('cart.sold_out_cta', 'Artikel nicht verfügbar')
                      : WORKSHOP_BLOCK_HEADLINE
                    : t('common.next', 'Weiter')}
                </button>
              </div>
            </div>
          )}
          
          {/* Step 2: Payment Method */}
          {/* Платёжная панель (draft создан): РОВНО ОДИН виджет выбранного
              метода — SumUp с whitelist группы или PayPal-кнопки. Модалки и
              повторного выбора нет; «Zurück» возвращает к списку. */}
          {step === 2 && onlinePay && (
            <OnlinePaymentPanel
              pay={onlinePay}
              language={language}
              errorMessage={errors.submit}
              t={t}
              onSumUpPaid={handleSumUpPaid}
              onSumUpError={handleSumUpError}
              onPayPalPaid={handlePayPalPaid}
              onPayPalPending={handlePayPalPending}
              onPayPalCancel={handlePayPalCancel}
              onPayPalError={handlePayPalError}
              onBack={() => {
                // Назад к выбору метода: корзина и форма целы. Брошенный
                // draft чистит TTL-джоба, PENDING-checkout SumUp истекает сам.
                setOnlinePay(null)
                setErrors({})
              }}
            />
          )}

          {step === 2 && !onlinePay && (
            <div className="bg-white rounded-lg shadow-md p-6">
              {/* Сводка шага 1: на оплате гость видит, кто, куда и когда, и не
                  держит адрес в голове; «Ändern» возвращает к адресу. */}
              <section aria-labelledby="checkout-review-title" className="mb-6 rounded-lg border border-gray-200 bg-gray-50 p-4">
                <div className="flex items-start justify-between gap-3">
                  <h2 id="checkout-review-title" className="text-base font-semibold text-gray-900">
                    {deliveryType === 'pickup' ? t('checkout.review_pickup', 'Ihre Abholung') : t('checkout.review_delivery', 'Ihre Lieferung')}
                  </h2>
                  <button
                    type="button"
                    onClick={handlePreviousStep}
                    className="-my-1 shrink-0 rounded px-2 py-1 text-sm font-medium text-primary-700 hover:bg-primary-50"
                  >
                    {t('checkout.review_edit', 'Ändern')}
                  </button>
                </div>
                <ul className="mt-2 space-y-1.5 text-sm text-gray-700">
                  <li className="flex items-start gap-2">
                    <User className="mt-0.5 h-4 w-4 shrink-0 text-gray-500" aria-hidden="true" />
                    <NoTranslate className="min-w-0 break-words">
                      {[contactDetails.name, contactDetails.phone].filter(Boolean).join(' · ')}
                    </NoTranslate>
                  </li>
                  <li className="flex items-start gap-2">
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-gray-500" aria-hidden="true" />
                    {deliveryType === 'pickup' ? (
                      <span className="min-w-0 break-words">
                        {t('checkout.pickup_at', 'Abholung bei')} {deliveryFacts.storeAddress || 'Kurhausstraße 11A, 97688 Bad Kissingen'}
                      </span>
                    ) : (
                      <NoTranslate className="min-w-0 break-words">
                        {`${contactDetails.street} ${contactDetails.houseNumber}, ${contactDetails.postalCode} ${contactDetails.city}`}
                        {contactDetails.floor ? ` · ${contactDetails.floor}` : ''}
                      </NoTranslate>
                    )}
                  </li>
                  <li className="flex items-start gap-2">
                    <Clock className="mt-0.5 h-4 w-4 shrink-0 text-gray-500" aria-hidden="true" />
                    <span className="min-w-0">
                      {desiredDeliveryTime
                        ? `${deliveryType === 'pickup' ? t('checkout.desired_pickup_time', 'Gewünschte Abholzeit') : t('checkout.desired_delivery_time', 'Gewünschte Lieferzeit')}: ${desiredDeliveryTime} Uhr`
                        : deliveryType === 'pickup'
                          ? `${t('checkout.as_soon_as_possible', 'So schnell wie möglich')} · ${t('checkout.pickup_time', '15–20 Minuten')}`
                          : deliveryFacts.timeRange
                            ? `${t('checkout.as_soon_as_possible', 'So schnell wie möglich')} · ${fillTemplate(t('checkout.delivery_time', 'In der Regel {time} Minuten'), { time: deliveryFacts.timeRange })}`
                            : t('checkout.as_soon_as_possible', 'So schnell wie möglich')}
                    </span>
                  </li>
                </ul>
              </section>

              <h2 className="text-xl font-semibold mb-4">{t('checkout.payment_method', 'Zahlungsmethode')}</h2>

              {deliveryType === 'delivery' && renderMinOrderBox('mb-4')}
              
              {errors.paymentMethod && (
                <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg">
                  <p className="text-red-600 text-sm">{errors.paymentMethod}</p>
                </div>
              )}
              
              <div className="mb-6">
                <div className="flex flex-col gap-4">
                  <label className={`flex items-center p-4 border rounded-lg cursor-pointer ${
                    paymentMethod === 'cash' 
                      ? 'border-primary-600 bg-primary-50'
                      : 'border-gray-200 hover:border-gray-300'
                  }`}>
                    <input
                      type="radio"
                      name="paymentMethod"
                      value="cash"
                      checked={paymentMethod === 'cash'}
                      onChange={(e) => {
                      setPaymentMethod(e.target.value as 'cash' | 'card' | 'online' | 'paypal')
                      if (errors.paymentMethod) {
                        setErrors(prev => {
                          const newErrors = { ...prev }
                          delete newErrors.paymentMethod
                          return newErrors
                        })
                      }
                    }}
                      className="sr-only"
                    />
                    <div className="h-6 w-6 mr-3 text-primary-600 flex items-center justify-center">
                      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-6 h-6">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 18.75a60.07 60.07 0 0115.797 2.101c.727.198 1.453-.342 1.453-1.096V18.75M3.75 4.5v.75A.75.75 0 013 6h-.75m0 0v-.375c0-.621.504-1.125 1.125-1.125H20.25M2.25 6v9m18-10.5v.75c0 .414.336.75.75.75h.75m-1.5-1.5h.375c.621 0 1.125.504 1.125 1.125v9.75c0 .621-.504 1.125-1.125 1.125h-.375m1.5-1.5H21a.75.75 0 00-.75.75v.75m0 0H3.75m0 0h-.375a1.125 1.125 0 01-1.125-1.125V15m1.5 1.5v-.75A.75.75 0 003 15h-.75M15 10.5a3 3 0 11-6 0 3 3 0 016 0zm3 0h.008v.008H18V10.5zm-12 0h.008v.008H6V10.5z" />
                      </svg>
                    </div>
                    <div>
                      <p className="font-medium">
                        {deliveryType === 'pickup'
                          ? t('checkout.payments.cash_pickup', 'Barzahlung bei Abholung')
                          : t('checkout.payments.cash', 'Barzahlung bei Lieferung')}
                      </p>
                    </div>
                    {paymentMethod === 'cash' && (
                      <Check className="h-5 w-5 ml-auto text-primary-600" />
                    )}
                  </label>
                  
                  {PAYMENT_METHODS_ENABLED.card && (
                  <label className={`flex items-center p-4 border rounded-lg cursor-pointer ${
                    paymentMethod === 'card' 
                      ? 'border-primary-600 bg-primary-50'
                      : 'border-gray-200 hover:border-gray-300'
                  }`}>
                    <input
                      type="radio"
                      name="paymentMethod"
                      value="card"
                      checked={paymentMethod === 'card'}
                      onChange={(e) => {
                      setPaymentMethod(e.target.value as 'cash' | 'card' | 'online' | 'paypal')
                      if (errors.paymentMethod) {
                        setErrors(prev => {
                          const newErrors = { ...prev }
                          delete newErrors.paymentMethod
                          return newErrors
                        })
                      }
                    }}
                      className="sr-only"
                    />
                    <CreditCard className="h-6 w-6 mr-3 text-primary-600" />
                    <div>
                      <p className="font-medium">
                        {deliveryType === 'pickup'
                          ? t('checkout.payments.card_pickup', 'Kartenzahlung bei Abholung')
                          : t('checkout.payments.card', 'Kartenzahlung bei Lieferung')}
                      </p>
                    </div>
                    {paymentMethod === 'card' && (
                      <Check className="h-5 w-5 ml-auto text-primary-600" />
                    )}
                  </label>
                  )}

                  {/* Онлайн-группы из METHOD_GROUPS × allowlist SumUp (плоский
                      список): один клик — один метод, после «Bezahlen» сразу
                      виджет группы, без повторного выбора. */}
                  {visibleGroups.map((group) => (
                    <label
                      key={group.id}
                      className={`flex items-center p-4 border rounded-lg cursor-pointer ${
                        paymentMethod === group.id
                          ? 'border-primary-600 bg-primary-50'
                          : 'border-gray-200 hover:border-gray-300'
                      }`}
                    >
                      <input
                        type="radio"
                        name="paymentMethod"
                        value={group.id}
                        checked={paymentMethod === group.id}
                        onChange={() => selectPaymentMethod(group.id)}
                        className="sr-only"
                      />
                      {group.id === 'paypal' ? (
                        <PayPalMark />
                      ) : group.id === 'sepa' ? (
                        <Landmark className="h-6 w-6 mr-3 text-primary-600" />
                      ) : (
                        <Wallet className="h-6 w-6 mr-3 text-primary-600" />
                      )}
                      <div>
                        {group.id === 'paypal' ? (
                          <>
                            <p className="font-medium"><NoTranslate>PayPal</NoTranslate></p>
                            <p className="text-sm text-gray-500">{t('checkout.payments.paypal_hint', 'Mit Ihrem PayPal-Konto bezahlen')}</p>
                          </>
                        ) : group.id === 'sepa' ? (
                          <p className="font-medium">{t('checkout.payments.sepa', 'SEPA-Lastschrift')}</p>
                        ) : (
                          <p className="font-medium">{t('checkout.payments.card_online', 'Karte, Apple Pay & Google Pay')}</p>
                        )}
                      </div>
                      {paymentMethod === group.id && (
                        <Check className="h-5 w-5 ml-auto text-primary-600" />
                      )}
                    </label>
                  ))}
                </div>
              </div>

              <div className="mb-6">
                <label className="flex items-start">
                  <input
                    type="checkbox"
                    checked={termsAccepted}
                    onChange={(e) => {
                      setTermsAccepted(e.target.checked)
                      if (errors.terms) {
                        setErrors(prev => {
                          const newErrors = { ...prev }
                          delete newErrors.terms
                          return newErrors
                        })
                      }
                    }}
                    className="h-4 w-4 mt-1 text-primary-600 focus:ring-primary-600 border-gray-300 rounded"
                  />
                  <span className="ml-2 text-gray-700 text-sm">
                    {t('checkout.terms_prefix', 'Ich habe die')}{' '}
                    <Link href="/agb" className="text-primary-600 hover:underline" target="_blank" rel="noreferrer">
                      {t('checkout.terms_agb', 'AGB')}
                    </Link>{' '}
                    {t('checkout.terms_and', 'und die')}{' '}
                    <Link href="/widerrufsbelehrung" className="text-primary-600 hover:underline" target="_blank" rel="noreferrer">
                      {t('checkout.terms_withdrawal', 'Widerrufsbelehrung')}
                    </Link>{' '}
                    {t('checkout.terms_suffix', 'gelesen und bin mit deren Geltung einverstanden.')}
                  </span>
                </label>
                {errors.terms && (
                  <p className="text-red-600 text-sm mt-2">{errors.terms}</p>
                )}
              </div>

              {/* SMS-Marketing-Einwilligung — separat, optional, nicht vorausgewählt (UWG §7) */}
              <div className="mb-6">
                <label className="flex items-start">
                  <input
                    type="checkbox"
                    checked={smsConsent}
                    onChange={(e) => setSmsConsent(e.target.checked)}
                    className="h-4 w-4 mt-1 text-primary-600 focus:ring-primary-600 border-gray-300 rounded"
                  />
                  <span className="ml-2 text-gray-700 text-sm">
                    {t(
                      'checkout.sms_consent',
                      'Ja, ich möchte Angebote und Aktionen von Dumbos Pizza per SMS erhalten. Abmeldung jederzeit möglich.'
                    )}
                  </span>
                </label>
                <p className="ml-6 mt-1 text-xs text-gray-500">
                  {t('checkout.sms_consent_hint', 'Freiwillig — die Bestellung ist auch ohne diese Zustimmung möglich.')}
                </p>
              </div>

              {errors.submit && (
                <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg">
                  <p className="text-red-600 text-sm">{errors.submit}</p>
                </div>
              )}

              {/* Баннер о паузе теперь один — над шагами (виден на каждом шаге). */}
              <div className="flex flex-col justify-between gap-3 sm:flex-row">
                <button 
                  type="button" 
                  className="inline-flex min-h-[44px] items-center justify-center rounded-md border border-gray-300 bg-white px-4 py-2 text-center leading-tight text-gray-700 transition-colors hover:bg-gray-50 disabled:opacity-50"
                  onClick={handlePreviousStep}
                  disabled={isSubmitting}
                >
                  {t('common.back', 'Zurück')}
                </button>
                
                <button 
                  type="button" 
                  className="btn-primary disabled:opacity-50"
                  onClick={handleSubmitOrder}
                  disabled={isSubmitting || orderBlocked || (deliveryType === 'delivery' && !deliveryGate.allowed)}
                  title={orderBlockKind === 'sold_out' ? orderBlockMessage : undefined}
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-5 h-5 animate-spin" />
                      {t('checkout.submitting', 'Wird gesendet...')}
                    </>
                  ) : (
                    // §312j Abs. 3 BGB: кнопка, которой заключается платный
                    // договор, должна однозначно говорить о плате —
                    // «Bestellung aufgeben» / «Jetzt bezahlen» этого не делают.
                    <>
                      {t('checkout.place_order_binding', 'Zahlungspflichtig bestellen')}
                      <NoTranslate>{` · ${formatEuro(displayTotal)}`}</NoTranslate>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}
          
        </div>
        
        {/* Order Summary */}
        <div className="lg:col-span-1">
          <div className="bg-white rounded-lg shadow-md p-6 sticky top-24">
            <h2 className="text-xl font-bold mb-4">{t('checkout.summary_title', 'Ihre Bestellung')}</h2>
            
            {/* Cart Items List */}
            {state.items.length > 0 ? (
              <div className="border-b pb-4 mb-4">
                <div className="max-h-64 overflow-y-auto space-y-3">
                  {state.items.map((item, index) => {
                    const hasExtras = item.extras && (
                      (item.extras.toppings && item.extras.toppings.length > 0) ||
                      (item.extras.sauces && item.extras.sauces.length > 0) ||
                      (item.extras.sides && item.extras.sides.length > 0)
                    );
                  
                    const closedWindow = scheduleClosureFor(item);
                    const soldOutReason = soldOutReasonForLine(item);
                    return (
                      <div
                        key={`${item.id}-${item.size?.id || 'no-size'}-${index}`}
                        data-testid="cart-line"
                        data-sold-out={soldOutReason || undefined}
                        className={`rounded-lg p-3 ${
                          soldOutReason
                            ? 'bg-red-50 ring-1 ring-red-200'
                            : closedWindow
                              ? 'bg-amber-50 ring-1 ring-amber-200'
                              : 'bg-gray-50'
                        }`}
                      >
                        {soldOutReason ? (
                          <SoldOutItemNote reason={soldOutReason} onRemove={() => removeItem(item.id)} t={t} />
                        ) : closedWindow && (
                          <ScheduleClosedItemNote window={closedWindow} onRemove={() => removeItem(item.id)} />
                        )}
                        <div className="flex justify-between items-start">
                          <div className="flex-1">
                            <h3 className="font-semibold text-gray-900 mb-1"><NoTranslate>{item.name}</NoTranslate></h3>
                          
                            {item.size && item.size.name && (
                              <p className="text-sm text-gray-700 mb-1">
                                <span className="font-medium">{t('product.size', 'Größe')}:</span> <NoTranslate>{item.size.name}</NoTranslate>
                              </p>
                            )}

                            {item.options && item.options.length > 0 && (
                              <p className="text-sm text-gray-700 mb-1">
                                <NoTranslate>{item.options.map(o => o.name).join(', ')}</NoTranslate>
                              </p>
                            )}

                            {hasExtras && (
                              <div className="text-xs text-gray-600 mt-2 space-y-1">
                                {item.extras?.toppings && item.extras.toppings.length > 0 && (
                                  <div>
                                    <span className="font-medium">{t('product.toppings', 'Beläge')}:</span>{' '}
                                    {item.extras.toppings.map((t, i) => (
                                      <span key={i}>
                                        <NoTranslate>{t.name}</NoTranslate>
                                        {i < item.extras!.toppings!.length - 1 && ', '}
                                      </span>
                                    ))}
                                  </div>
                                )}
                                {item.extras?.sauces && item.extras.sauces.length > 0 && (
                                  <div>
                                    <span className="font-medium">{t('product.sauces', 'Saucen')}:</span>{' '}
                                    {item.extras.sauces.map((s, i) => (
                                      <span key={i}>
                                        <NoTranslate>{s.name}</NoTranslate>
                                        {i < item.extras!.sauces!.length - 1 && ', '}
                                      </span>
                                    ))}
                                  </div>
                                )}
                                {item.extras?.sides && item.extras.sides.length > 0 && (
                                  <div>
                                    <span className="font-medium">{t('product.sides', 'Beilagen')}:</span>{' '}
                                    {item.extras.sides.map((s, i) => (
                                      <span key={i}>
                                        <NoTranslate>{s.name}</NoTranslate>
                                        {i < item.extras!.sides!.length - 1 && ', '}
                                      </span>
                                    ))}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        
                          <div className="ml-4 text-right">
                            <p className="font-semibold text-gray-900">
                              <NoTranslate>{formatEuro(item.price * item.quantity)}</NoTranslate>
                            </p>
                            {item.quantity > 1 && (
                              <p className="text-xs text-gray-500">
                                <NoTranslate>{formatEuro(item.price)} × {item.quantity}</NoTranslate>
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="mt-2 flex items-center justify-between">
                          <div className="flex items-center rounded-full border border-gray-200 bg-white">
                            <button
                              type="button"
                              onClick={() => changeItemQuantity(item.id, item.quantity - 1)}
                              disabled={itemsLocked}
                              className="flex h-8 w-8 items-center justify-center rounded-full text-gray-600 hover:text-primary-700 disabled:opacity-40"
                              aria-label={t('cart.decrease', 'Menge verringern')}
                            >
                              <Minus className="h-4 w-4" />
                            </button>
                            <span className="w-6 text-center text-sm font-medium">{item.quantity}</span>
                            <button
                              type="button"
                              onClick={() => changeItemQuantity(item.id, item.quantity + 1)}
                              disabled={itemsLocked}
                              className="flex h-8 w-8 items-center justify-center rounded-full text-gray-600 hover:text-primary-700 disabled:opacity-40"
                              aria-label={t('cart.increase', 'Menge erhöhen')}
                            >
                              <Plus className="h-4 w-4" />
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => removeItem(item.id)}
                            disabled={itemsLocked}
                            className="flex items-center gap-1 rounded px-1 py-1 text-xs text-gray-500 hover:text-red-600 disabled:opacity-40"
                          >
                            <Trash2 className="h-4 w-4" />
                            {t('cart.remove', 'Entfernen')}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={openTopUp}
                  disabled={itemsLocked}
                  className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-gray-300 py-2 text-sm font-medium text-primary-700 transition-colors hover:border-primary-400 hover:bg-primary-50 disabled:opacity-40"
                >
                  <Plus className="h-4 w-4" />
                  {t('checkout.add_more', 'Weitere Artikel hinzufügen')}
                </button>
              </div>
            ) : (
              <div className="border-b pb-4 mb-4 text-center py-8 text-gray-500">
                <p>{t('cart.empty', 'Ihr Warenkorb ist leer')}</p>
                <button
                  type="button"
                  onClick={openTopUp}
                  disabled={itemsLocked}
                  className="mt-3 inline-flex items-center gap-2 text-sm font-medium text-primary-700 hover:underline disabled:opacity-40"
                >
                  <Plus className="h-4 w-4" />
                  {t('checkout.add_more', 'Weitere Artikel hinzufügen')}
                </button>
              </div>
            )}

            {/* Награды акции (2-й товар со скидкой) — строками рядом с товарами */}
            <div className="border-b pb-4 mb-4 space-y-2 empty:hidden">
              <BogoRewardLines calculation={state.promotionCalculation} selectedFreeGifts={state.selectedFreeGifts} variant="compact" />
            </div>

            {/* Незаполненный слот 2+1: кнопка выбора остаётся и после отказа в попапе */}
            {bogoOffers.length > 0 && (
              <button
                type="button"
                onClick={openBogoModal}
                className="mb-4 flex min-h-[56px] w-full items-center gap-3 rounded-lg border-2 border-orange-400 bg-orange-50 p-3 text-left leading-tight text-orange-800 transition-colors hover:bg-orange-100"
              >
                <Percent className="h-5 w-5 shrink-0" />
                <span className="text-sm font-medium">
                  {bogoOffers[0]?.bogoMode === 'half_price'
                    ? t('cart.bogo_half_pick', '2+1 Aktion: 3. Artikel zum halben Preis — jetzt sichern')
                    : t('cart.bogo_free_pick', '2+1 Aktion: 3. Artikel gratis — jetzt sichern')}
                </span>
              </button>
            )}

            {/* Скидки/подарки */}
            <PromotionCartSummary
              calculation={state.promotionCalculation}
              selectedFreeGifts={state.selectedFreeGifts}
              declinedFreeGifts={state.declinedFreeGifts}
              onPickGift={giftOffers.length > 0 ? openGiftModal : undefined}
              t={t}
            />

            {/* Coupon Input */}
            <div className="border-b pb-4 mb-4">
              <CouponInput
                orderAmount={state.items.reduce((s, i) => s + i.price * i.quantity, 0)}
                appliedCode={state.couponCode}
                appliedDiscount={state.couponDiscount}
                onCouponApplied={(coupon) => {
                  applyCoupon(coupon.code, coupon.discount || 0);
                }}
                onCouponRemoved={() => {
                  removeCoupon();
                }}
                onPromotionCodeApplied={(code) => setPromotionPromoCode(code)}
                onPromotionCodeRemoved={() => setPromotionPromoCode(undefined)}
                angebotConflictActive={state.moneyPromotionAvailable}
                angebotName={getConflictingPromotions(state.promotionCalculation)[0]?.promotionName || undefined}
                appliedLoyaltyPoints={state.loyaltyPointsToRedeem || 0}
              />
            </div>

            {/* Treuepunkte einlösen — только для авторизованных клиентов с балансом */}
            <LoyaltyRedeem
              orderAmountBeforePoints={loyaltyRedeemBaseAmount(state)}
              appliedPoints={state.loyaltyPointsToRedeem || 0}
              onChange={setLoyaltyPoints}
              codeActive={!!state.couponCode || !!state.promotionPromoCode}
              activeCode={state.couponCode || state.promotionPromoCode}
              angebotAvailable={state.moneyPromotionAvailable}
              angebotName={getConflictingPromotions(state.promotionCalculation)[0]?.promotionName || undefined}
              t={t}
            />

            <div className="border-b pb-4 mb-4">
              <div className="flex justify-between mb-2">
                <span>{t('checkout.items', 'Artikel')} ({totalItems})</span>
                <NoTranslate className="font-medium">{formatEuro(merchandiseSubtotal)}</NoTranslate>
              </div>
              
              {deliveryType === 'delivery' && (
                <div className="flex justify-between mb-2">
                  <span>{t('checkout.delivery', 'Lieferung')}</span>
                  <span>{state.deliveryFee === 0 ? t('cart.free_delivery', 'Kostenlos') : <NoTranslate>{formatEuro(state.deliveryFee)}</NoTranslate>}</span>
                </div>
              )}

              {minOrderSurcharge > 0 && (
                <div className="flex justify-between mb-2">
                  <span>{t('checkout.surcharge_line', 'Mindermengenzuschlag')}</span>
                  <NoTranslate>{formatEuro(minOrderSurcharge)}</NoTranslate>
                </div>
              )}

              {state.couponDiscount > 0 && (
                <div className="flex justify-between text-green-600 text-sm mb-2">
                  <span>{t('checkout.discount_coupon', 'Rabatt mit Gutscheincode')} <NoTranslate>{state.couponCode}</NoTranslate></span>
                  <NoTranslate>-{formatEuro(state.couponDiscount)}</NoTranslate>
                </div>
              )}
              
              {state.loyaltyPointsDiscount > 0 && (
                <div className="flex justify-between text-green-600 text-sm mb-2">
                  <span>{t('checkout.discount_points', 'Rabatt (Punkte)')}</span>
                  <NoTranslate>-{formatEuro(state.loyaltyPointsDiscount)}</NoTranslate>
                </div>
              )}
            </div>
            
            <div className="flex justify-between font-bold">
              <span>{t('cart.total', 'Gesamt')}</span>
              <NoTranslate><CountingAmount value={displayTotal} /></NoTranslate>
            </div>

            <div className="mt-4">
              <CartStickerBanner
                merchandiseSubtotal={merchandiseSubtotal}
                couponDiscount={state.couponDiscount}
                promotionDiscount={getAppliedPromotionDiscount(state.promotionCalculation)}
                loyaltyPointsDiscount={state.loyaltyPointsDiscount}
              />
            </div>
          </div>
        </div>
      </div>

      {showBogoModal && bogoOffers.length > 0 && (
        <BogoHalfPricePickerModal
          offers={bogoOffers}
          selections={bogoSlot}
          onChange={(promotionId, optionIds) => setBogoSlot((s) => ({ ...s, [promotionId]: optionIds }))}
          onConfirm={handleBogoConfirm}
          onClose={handleBogoDecline}
          t={t}
        />
      )}

      {topUpMode && (
        <MinOrderTopUpModal
          shortfall={minOrderShortfall}
          minOrderAmount={topUpMode === 'min_order' ? (zoneCheck?.zone?.minOrderAmount ?? 0) : undefined}
          onPaySurcharge={topUpMode === 'min_order' ? () => chooseMinOrderSurcharge(true) : undefined}
          cartTotal={merchandiseSubtotal}
          onClose={() => setTopUpMode(null)}
          t={t}
        />
      )}

      {showGiftModal && giftOffers.length > 0 && (
        <GratisGiftPickerModal
          offers={giftOffers}
          selections={giftSlot}
          onSelect={(promotionId, optionId) => setGiftSlot((s) => ({ ...s, [promotionId]: optionId }))}
          onConfirm={handleGiftConfirm}
          onClose={handleGiftDecline}
          t={t}
        />
      )}

    </div>
  )
}
