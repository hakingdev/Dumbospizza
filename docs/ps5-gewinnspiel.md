# Акция «Sticker sammeln — PS5 gewinnen» на dumbospizza.de (ТЗ и юридические правила)

## 0. Контекст для разработчика

- Сайт: `dumbospizza.de` и мобильное приложение `Dumbos Pizza` (доставка и самовывоз пиццы и суши, Бад-Киссинген). Юридическое лицо: **Weisses Haus GmbH**, Kurhausstr. 11-A, 97688 Bad Kissingen (Geschäftsführer: Mykhailo Barkhan, HRB 9292, Amtsgericht Schweinfurt).
- Админка: `/admin` (и портал `/admin-v2`). В `/admin` уже есть разделы Orders, Customers, Coupons, Angebote, Banner (Startseite), Уведомления, Бонусы, SMS-Rundsendung.
- На сайте уже работает **Treueprogramm**: начисление баллов на переходе заказа в `completed` и реверс на `cancelled` (и в `PUT /api/orders/[id]`, и в Telegram-боте `lib/telegram.ts`). Наклейки интегрируются в те же точки жизненного цикла заказа + создание `pending`-записей в `finalizeOrderPlacement`.
- Тексты для клиентов пишутся **на немецком**. Тексты в админке — **на русском**.
- Все настройки (даты, порог билетов, шаг в евро, число наклеек на билет, параметры купонов, флаг попапа, ссылка на Instagram) хранятся в таблице `promo_campaigns` и редактируются из админки без деплоя.

## 1. Суть акции (механика наклеек и общего порога)

За заказы от **30,00 €** (как на доставку, так и на самовывоз, через сайт, мобильное приложение или по телефону) клиент получает виртуальные наклейки и собирает их в карточку на **15 клеток** (сетка 3×5). Полная карточка (**15 наклеек**) = **1 лотерейный билет (Los)**.

**01.03.2027 в 18:00** среди всех подтверждённых билетов разыгрывается **один победитель** главного приза. Какой именно приз разыгрывается, зависит от общего числа билетов, собранных всеми участниками вместе:

- **15 билетов и больше** → разыгрываем **Sony PlayStation 5 Digital Edition**;
- **меньше 15 билетов** → разыгрываем набор ваучеров Dumbos Pizza на **100 €** в виде **4 персональных купонов по 25 €** (`4 × 25 €`).

На сайте (в попапе, на баннере и на странице `/aktion-ps5`) отображается общая живая шкала **«PS5 freischalten»**: сколько подтверждённых билетов уже собрано и сколько осталось до разблокировки PS5.

### Параметры кампании (значения по умолчанию)

| **Параметр** | **Значение** |
| --- | --- |
| Начало сбора наклеек (`starts_at`) | **14.12.2026, 00:00** (Europe/Berlin, понедельник) |
| Конец приёма заказов в акцию (`collect_ends_at`) | **28.02.2027, 23:59** (Europe/Berlin, воскресенье) |
| Крайний срок завершения/выдачи заказов | **01.03.2027, 17:30** (Europe/Berlin) |
| Розыгрыш (`draw_at`) | **01.03.2027, 18:00** (Europe/Berlin, понедельник) |
| Каналы и типы заказов | **ТОЛЬКО зарегистрированные пользователи (`Mein Konto`) на официальном сайте `dumbospizza.de`** (доставка и самовывоз); **гостевые заказы без аккаунта и покупки через Lieferando НЕ учитываются** |
| Начисление за заказ | **1 заказ от 30,00 € = строго 1 наклейка** чистой стоимости товаров (независимо от того, заказ на 30 €, 60 € или 90 €) |
| Минимальная сумма товаров для наклеек | **30,00 €** (после всех скидок, купонов и списанных баллов; без доставки, Pfand, чаевых и доплаты до минималки) |
| Карточка | **15 наклеек = 1 билет (Los)** |
| Лимит билетов на участника | Без ограничений (30 наклеек = 2 билета, 45 = 3 и т. д.) |
| Бонус за первый заказ | **+1 наклейка** единоразово за первый в истории заказ по этому номеру телефона (только если сам заказ ≥ 30,00 €) |
| Общий порог разблокировки PS5 (`ps5_unlock_tickets`) | **15 подтверждённых билетов** суммарно у всех участников |
| Главный приз при пороге ≥ 15 билетов | **Sony PlayStation 5 Digital Edition (Slim)** (1 консоль + 1 контроллер DualSense) |
| Главный приз при пороге < 15 билетов | **4 персональных купона Dumbos Pizza по 25 €** (суммарно 100 €, каждый на 1 заказ от 25 €, действуют **02.03.2027 – 31.08.2027**) |
| Способ выбора победителя | **1 победитель** по обезличенным номерам билетов `1 … N` через **random.org** в прямом эфире (или встроенный крипто-ГСЧ `crypto.randomInt`) |
| Утешительный приз (`Trostpreis`) | Участникам с **≥ 3 подтверждёнными наклейками** без главного выигрыша: персональный купон **−10 %** на один заказ, действует **02.03.2027 – 31.03.2027** |

## 2. Правила начисления

1. **База расчёта (чистая стоимость товаров)** = стоимость товаров в заказе **после** вычета всех скидок, акций (включая 2+1 / BOGO), промокодов/купонов и списанных баллов `Treueprogramm`. В базу расчёта **не входят**: плата за доставку (`Liefergebühr`), залог за тару (`Pfand`), чаевые (`Trinkgeld`) и доплата до минимальной суммы заказа (`Mindermengenzuschlag`).
2. **Формула:** если чистая сумма товаров `< 30,00 €` → `0` наклеек; если `≥ 30,00 €` → строго **`1` базовая наклейка за заказ** (независимо от того, 30 € или 90 € в одном чеке).
3. **Статусы наклеек:**
   - при финализации заказа (для оплаты при получении — сразу, для онлайн-оплаты — после оплаты) создаётся запись в статусе `pending` («ожидаются», серые клетки);
   - когда заказ переходит в статус **`completed`** (доставлен курьером или выдан при самовывозе), наклейки становятся **`confirmed`** (цветные клетки и идут в зачёт билетов и общей шкалы);
   - если заказ переходит в статус **`cancelled`**, `pending`-наклейки аннулируются, а по уже `confirmed`-наклейкам пишется компенсирующая строка с отрицательной `delta`.
4. **Окно заказов:** учитываются заказы, **созданные** с `14.12.2026 00:00` по `28.02.2027 23:59` (`Europe/Berlin`) и фактически завершённые (`completed`) до `01.03.2027 17:30` (`Europe/Berlin`). Предзаказы на время после розыгрыша в тираж не попадают.
5. **ТОЛЬКО сайт `dumbospizza.de` (Lieferando исключён):** участвуют исключительно заказы с официального сайта (`source = 'website'`). Покупки через **Lieferando** и любые сторонние платформы/каналы не учитываются и стикеры за них не начисляются.
6. **Бонус +1 за первый заказ:** начисляется максимум 1 раз на нормализованный номер `phone_e164` за всю кампанию, только если у этого номера не было ни одного `completed`-заказа (вне Lieferando) до текущего квалифицирующего заказа **и** чистая стоимость товаров текущего заказа составляет **не менее 30,00 €**.
7. **Сотрудники исключены:** пользователи с `role IN ('admin', 'staff')`, а также номера телефонов, помеченные флагом «Сотрудник» в разделе участников акции в админке, не получают наклеек и исключаются из розыгрыша.

## 3. Идентификация клиента и нормализация телефонов

- Участник = **зарегистрированный пользователь официального сайта `dumbospizza.de`** (`users`, `role = 'customer'`) с привязанным номером телефона в формате E.164 (например, `+4915123456789`). Гостевые заказы без зарегистрированного аккаунта в акции не участвуют и стикеры за них не начисляются.
- Нормализация выполняется через `libphonenumber-js` с регионом по умолчанию `DE` (корректно обрабатывает `0151...` → `+49151...`, `0049...` → `+49...`, `49171...` → `+49171...`, а также иностранные номера `+380...`, `+40...`, не приклеивая к ним `+49`).
- В админке доступен инструмент **«Объединить участников»** (перенос записей журнала со старого номера на основной с записью в аудит).

## 4. Модель данных (Drizzle / Postgres)

```
promo_campaigns
  id, slug ('ps5-winter-2026'), title, is_active, show_in_modal,
  starts_at, collect_ends_at, completion_cutoff_at, draw_at,
  ps5_unlock_tickets (15), prize_title ('Sony PlayStation 5 Digital Edition'),
  fallback_voucher_count (4), fallback_voucher_amount_eur (25.00),
  fallback_valid_from, fallback_valid_to,
  eur_per_sticker (30.00), min_order_eur (30.00), stickers_per_ticket (15),
  first_order_bonus (1),
  consolation_min_stickers (3), consolation_discount_pct (10),
  consolation_valid_from, consolation_valid_to,
  instagram_handle, popup_image_url, excluded_phones_e164 (jsonb string[])

promo_sticker_ledger
  id, campaign_id, phone_e164, order_id (nullable), order_number (nullable),
  customer_name (nullable),
  delta (int, + или -),
  reason ('order' | 'first_order_bonus' | 'cancel' | 'manual' | 'merge'),
  status ('pending' | 'confirmed' | 'void'),
  eligible_amount_eur (double),
  created_at, updated_at, created_by (nullable), note (nullable)

promo_draws
  id, campaign_id, executed_at, executed_by,
  random_source ('random_org' | 'crypto_rng'),
  random_proof_note (text — ссылка/заметка эфира random.org),
  total_tickets, winner_ticket_no (1..N), winner_phone_e164, winner_display_name,
  prize_type ('ps5' | 'vouchers_4x25'),
  voucher_codes (jsonb string[]),
  status ('done' | 'redrawn'), redraw_reason (nullable)

coupons (расширение существующей таблицы)
  + phone_e164 (nullable text — привязка персонального купона к номеру телефона)
  + promo_campaign_id (nullable text), promo_kind ('fallback_25' | 'consolation_10' | null)
```

## 5. Клиентский интерфейс и юридические требования к рекламе (Германия)

### 5.0 Правила для попапа с PlayStation 5 (UWG, UrhG, MarkenG)

Попап на главной странице разрешён в Германии при соблюдении трёх обязательных правил:

1. **Прозрачность условия порога (Blickfangwerbung, §§ 5, 5a UWG):**
   - Прямо на первом экране попапа (без скролла) крупно указываются: порог **15 билетов** для разблокировки PS5, альтернативный приз **4 × 25 € (100 €)** ниже порога, минимальная сумма товаров **ab 30 €**, живая шкала `X von 15 Losen`, возраст `Ab 18 J.`, срок `14.12.2026 – 28.02.2027` и прямая ссылка на `/teilnahmebedingungen-ps5`.
   - На изображении должна быть именно **PS5 Digital Edition** (без дисковода, с 1 геймпадом), а не PS5 Pro или бандл с играми.
2. **Авторское право на изображение (UrhG):**
   - Запрещено использовать чужие продуктовые фото с сайта Sony, Amazon, MediaMarkt или Google Images.
   - Используем либо **собственную фотографию купленной призовой консоли** в пиццерии (оптимально), либо **собственную иллюстрацию/графику** с пометкой `Symbolbild`.
3. **Товарные знаки Sony (MarkenG):**
   - Не размещать поверх баннера отдельные логотипы `Sony`, `PS5` или символы `△ ○ × □`; визуально доминирует бренд **Dumbos Pizza**.
   - В нижней части попапа и страницы акции выводить дисклеймер: *«Veranstalter: Weisses Haus GmbH (Dumbos Pizza). Steht in keiner Verbindung zu Sony Interactive Entertainment Inc.»*

### 5.1 Баннер и попап на главной

- **Заголовок:** `Sticker sammeln & gemeinsam die PS5* freischalten!`
- **Подзаголовок:** `Pro Bestellung ab 30 € Netto-Warenwert = 1 Sticker (1 Bestellung = 1 Sticker) · 15 Sticker = 1 Los. *Ab 15 gesammelten Community-Losen verlosen wir eine Sony PlayStation 5 Digital Edition – darunter 4 × 25 € Dumbos-Pizza-Gutscheine!`
- **Живая шкала прогресса:** `X von 15 Losen gesammelt — noch Y Lose bis zur PS5!` (после достижения 15 билетов: `PS5 freigeschaltet! Jedes weitere Los erhöht deine Gewinnchance!`)
- **Кнопки:** `So funktioniert’s & meine Sticker` → `/aktion-ps5`, ссылка `Teilnahmebedingungen` → `/teilnahmebedingungen-ps5`.

### 5.2 Страница акции `/aktion-ps5`

- Общая шкала **«PS5 freischalten»** (считает только `confirmed`-билеты) + обратный отсчёт до `28.02.2027, 23:59`.
- Виртуальная карточка на **15 клеток (3×5)**: цветные — подтверждённые наклейки, серые пунктирные — ожидаемые (`pending` по текущим заказам).
- Проверка карточки гостем без регистрации: ввод **номера телефона + номера любого своего заказа** (`orderNumber`) для защиты от перебора чужих номеров + серверный `rateLimit`. Авторизованный клиент видит свою карточку сразу.
- Приватность: при проверке карточки отображаются только количество наклеек, количество билетов и (после розыгрыша) персональные коды призовых/утешительных купонов — **без ФИО, адреса и состава заказов**.
- Блок «So funktioniert’s» (4 шага), мини-калькулятор (`30 € = 1 Sticker · 60 € = 2 · 90 € = 3`), ссылка на `/teilnahmebedingungen-ps5` и дисклеймер Sony / Meta.

### 5.3 Корзина и чекаут

- Живая плашка над кнопкой оформления (считает чистую сумму товаров после скидок/купонов/баллов, без доставки и доплаты до минималки):
  - `< 30 €`: `Noch X € Warenwert bis 30,00 € — dann sicherst du dir 1 PS5-Aktions-Sticker!`
  - `≥ 30 €`: `Diese Bestellung bringt dir 1 Sticker für die PS5-Verlosung! (1 Bestellung ab 30,00 € = 1 Sticker)`

### 5.4 После заказа и Личный кабинет (`Mein Konto`)

- На странице подтверждения заказа и отслеживания (`/track`): блок с начисленными/ожидаемыми наклейками по заказу и ссылкой на `/aktion-ps5`.
- SMS о начислении наклейки после статуса `completed` — **строго только клиентам с активным согласием на SMS-маркетинг** (`smsMarketingConsent = true` и нет отписки в `/sms-abmelden`), обязательно с хвостом `Abmelden: dumbospizza.de/sms-abmelden`.
- В `Mein Konto` (`/account`): вкладка/блок с карточкой наклеек, числом билетов, историей начислений и персональными купонами акции.

## 6. Админка (`/admin/ps5-aktion`, на русском)

1. **Настройки кампании:** даты, порог 15 билетов, шаг 30 €, модель приза, Instagram-аккаунт, картинка попапа (с предупреждением об авторских правах и `Symbolbild`), включение акции и включение показа в попапе.
2. **Статистика:** прогресс подтверждённых билетов к порогу `15`, всего участников, участников с `≥ 1` билетом, участников с `≥ 3` наклейками (претенденты на утешительный купон), выдано подтверждённых и ожидаемых наклеек.
3. **Участники:** список телефонов (с маскированием и поиском), имя из последнего заказа, подтверждённые/ожидаемые наклейки, билеты, заказов в акции, сумма, переключатель «Сотрудник (исключить)», экспорт CSV.
4. **Ручная корректировка и объединение номеров:** `+ / −` наклейки с обязательной причиной и автором в журнал; склейка двух номеров одного клиента.
5. **Розыгрыш одного победителя (поддержка `random.org` и встроенного ГСЧ):**
   - Кнопка розыгрыша активна после `collect_ends_at`.
   - Автоматическое определение приза по числу подтверждённых билетов на момент розыгрыша (`≥ 15` → **PS5 Digital Edition**, `< 15` → **4 купона по 25 €**).
   - Формирование пронумерованного списка всех билетов **`#1 … #N`** (без передачи персональных данных наружу).
   - **Два режима выбора победителя:**
     - **Режим `random.org` (для прямого эфира):** на экране показывается диапазон `От 1 до N`, админ в эфире генерирует число на `random.org`, вводит выпавший номер билета и комментарий/ссылку эфира → система определяет владельца билета и фиксирует неизменяемый протокол;
     - **Режим встроенного крипто-ГСЧ:** сервер выбирает билет через `crypto.randomInt(1, N + 1)`.
   - Если приз — `4 × 25 €`: автоматически создаются 4 персональных одноразовых купона по `25 €` (привязаны к `phone_e164` победителя, мин. заказ `25 €`, срок `02.03.2027 – 31.08.2027`).
   - Презентационный экран для стрима: крупно выигрышный номер билета `Los #…` (без утечки телефона и адреса в эфир).
   - Кнопка «Перевыбрать победителя» с обязательной причиной (например, не вышел на связь за 14 дней); предыдущий розыгрыш остаётся в истории со статусом `redrawn`.
6. **Утешительные купоны (`−10 %`):** кнопка массового выпуска персональных одноразовых купонов `−10 %` (`02.03.2027 – 31.03.2027`) для всех участников с `≥ 3` наклейками без главного выигрыша. Все коды сразу отображаются у клиентов на `/aktion-ps5` и в `Mein Konto`, а клиентам с SMS-согласием опционально отправляется SMS.

## 7. Юридически выверенные правила на немецком (`/teilnahmebedingungen-ps5`)

Финальный текст составлен с учётом требований **UWG (§§ 3, 5, 5a, 5b, 7), MarkenG, UrhG, BGB, GlüStV, DSGVO (Art. 6, 13)**, а также правил **Sony, Meta/Instagram, Apple и Google**.

---

### Teilnahmebedingungen für das Gewinnspiel „Sticker sammeln & PS5 freischalten“

**1. Veranstalter und Unabhängigkeitshinweis**

Veranstalter dieses Gewinnspiels ist die **Weisses Haus GmbH** (handelnd unter der Marke „Dumbos Pizza“), Kurhausstr. 11-A, 97688 Bad Kissingen, Deutschland, vertreten durch den Geschäftsführer Mykhailo Barkhan, eingetragen im Handelsregister des Amtsgerichts Schweinfurt unter HRB 9292, E-Mail: info@dumbospizza.de, Telefon: 0971 72730 (im Folgenden „Veranstalter“ oder „Dumbos Pizza“).

Dieses Gewinnspiel steht in keiner Verbindung zu **Sony Interactive Entertainment Inc.** (oder verbundenen Unternehmen), **Instagram / Meta Platforms Ireland Ltd.**, **Apple Inc.** oder **Google LLC** und wird von diesen Unternehmen in keiner Weise gesponsert, unterstützt, begleitet oder organisiert. Empfänger der im Rahmen des Gewinnspiels bereitgestellten Informationen ist ausschließlich der Veranstalter. Sämtliche Fragen, Kommentare oder Ansprüche im Zusammenhang mit dem Gewinnspiel sind ausschließlich an den Veranstalter zu richten. „PlayStation“ und „PS5“ sind eingetragene Marken der Sony Interactive Entertainment Inc.

**2. Aktionszeitraum**

- **Sammelzeitraum für Bestellungen:** Montag, **14.12.2026, 00:00 Uhr**, bis Sonntag, **28.02.2027, 23:59 Uhr** (jeweils Ortszeit `Europe/Berlin`). Maßgeblich für die Zuordnung zum Sammelzeitraum ist der Zeitpunkt des Bestelleingangs beim Veranstalter.
- **Abschlussfrist für Bestellungen (Vorbestellungen / Lieferungen):** Damit Sticker aus einer innerhalb des Sammelzeitraums aufgegebenen Bestellung an der Verlosung teilnehmen, muss die Bestellung bis spätestens Montag, **01.03.2027, 17:30 Uhr** (`Europe/Berlin`), vollständig abgeschlossen (zugestellt bzw. im Restaurant abgeholt und bezahlt) sowie nicht storniert worden sein.
- **Ziehung des Gewinners:** Montag, **01.03.2027, um 18:00 Uhr** (`Europe/Berlin`).

**3. Teilnahmeberechtigung**

Teilnahmeberechtigt sind ausschließlich natürliche Personen, die zum Zeitpunkt der Teilnahme das **18. Lebensjahr vollendet** haben und ihren Wohnsitz in Deutschland haben. Von der Teilnahme ausgeschlossen sind gesetzliche Vertreter und Mitarbeiter der Weisses Haus GmbH sowie deren im selben Haushalt lebende Angehörige, ebenso wie Personen, die sich unerlaubter Hilfsmittel bedienen oder Manipulationen vornehmen.

**4. Teilnahme und Vergabe von Stickern**

1. Die Teilnahme erfolgt automatisch über die bei der Bestellung angegebene Telefonnummer (normalisiert im internationalen Rufnummernformat); ein registriertes Kundenkonto ist nicht erforderlich.
2. **Ausschließlich über die Website dumbospizza.de (kein Lieferando):** Teilnahmeberechtigt sind **ausschließlich Direktbestellungen** (Lieferung und Selbstabholung), die direkt über unsere offizielle Website **dumbospizza.de** aufgegeben werden. **Käufe und Bestellungen über Lieferando sowie über sonstige Drittplattformen, Lieferportale oder externe Kanäle werden nicht berücksichtigt** und berechtigen nicht zum Erhalt von Stickern. Eine nachträgliche Anrechnung von Lieferando-Bestellungen ist ausgeschlossen.
3. Voraussetzung für den Erhalt eines Stickers ist ein **anrechenbarer Netto-Warenwert von mindestens 30,00 €** in einer einzelnen Bestellung. **Pro qualifizierender Bestellung ab 30,00 € anrechenbarem Warenwert erhält der Teilnehmer genau 1 virtuellen Sticker** — unabhängig davon, wie hoch der Bestellwert über 30,00 € liegt (Beispiel: bis 29,99 € = 0 Sticker; ab 30,00 €, auch bei z. B. 60,00 € oder 90,00 € in einer Bestellung = 1 Sticker; ausgenommen hiervon ist lediglich der einmalige Neukunden-Bonus nach Ziffer 4.5). Ein Zusammenrechnen von Beträgen über mehrere Bestellungen hinweg findet nicht statt.
4. **Berechnung des anrechenbaren Warenwerts:** Maßgeblich ist der tatsächliche Warenwert der Speisen und Getränke **nach Abzug** sämtlicher Rabatte, Aktionsvorteile (z. B. 2+1- oder BOGO-Aktionen), Gutscheine/Rabattcodes sowie eingelöster Treuepunkte. **Nicht** zum anrechenbaren Warenwert zählen Liefergebühren, Pfandbeträge, Trinkgelder sowie etwaige Mindermengenzuschläge.
5. **Neukunden-Bonus:** Teilnehmer, unter deren Telefonnummer vor ihrer ersten qualifizierenden Aktionsbestellung noch nie eine abgeschlossene Bestellung bei Dumbos Pizza (außerhalb von Drittplattformen) erfasst wurde, erhalten einmalig bei ihrer **ersten qualifizierenden Bestellung mit einem anrechenbaren Warenwert ab 30,00 €** einen zusätzlichen **Bonus-Sticker (+1 Sticker)**. Bei Erstbestellungen unter 30,00 € anrechenbarem Warenwert wird kein Bonus-Sticker gewährt.
6. **Gutschrift und Stornierung:** Bis zum Abschluss der Bestellung werden Sticker als „vormerkend / ausstehend“ angezeigt. Verbindlich gutgeschrieben („bestätigt“) werden Sticker erst, sobald die Bestellung vollständig ausgeliefert bzw. abgeholt und bezahlt wurde. Wird eine Bestellung ganz oder teilweise storniert, widerrufen oder rückabgewickelt, verfallen die hierfür vorgemerkten bzw. gutgeschriebenen Sticker entsprechend.
7. Für die Teilnahme fallen über den regulären Kaufpreis der bestellten Speisen und Getränke hinaus keine zusätzlichen Teilnahmegebühren oder erhöhten Produktpreise an.

**5. Sammelkarte und Lose**

Je **15 bestätigte Sticker**, die derselben Telefonnummer zugeordnet sind, ergeben automatisch **1 digitales Los** für die Hauptziehung. Die Anzahl der Lose pro Teilnehmer ist unbegrenzt (z. B. 30 Sticker = 2 Lose, 45 Sticker = 3 Lose). Jedes gültige Los erhält für die Ziehung eine eindeutige fortlaufende Losnummer (`1` bis `N`) und besitzt die exakt gleiche Gewinnchance. Verbleibende Einzelsticker unterhalb eines vollen 15er-Blocks ergeben kein anteiliges Los, zählen jedoch für den Trostpreis nach Ziffer 8.

**6. Hauptgewinn und Community-Schwelle (15 Lose)**

Unter allen gültigen Losen wird genau **ein (1) Hauptgewinner** ermittelt. Welcher Hauptgewinn zur Verlosung kommt, richtet sich transparent nach der Gesamtzahl aller von sämtlichen Teilnehmern gemeinsam bis zum Ziehungsstichtag (01.03.2027, 17:30 Uhr) gesammelten **bestätigten Lose**:

- **Ab insgesamt mindestens 15 bestätigten Losen (Community-Ziel erreicht):** Verlost wird **1 × Sony PlayStation 5 Digital Edition (Slim)** in serienmäßiger Standardausstattung (inkl. 1 DualSense Wireless-Controller, ohne Laufwerk und ohne zusätzliche Spiele).
- **Bei insgesamt weniger als 15 bestätigten Losen:** Anstelle der Konsole wird ein **Dumbos-Pizza-Gutscheinpaket im Gesamtwert von 100,00 €**, bestehend aus **4 persönlichen Einzelgutscheinen zu je 25,00 €**, verlost. Jeder der vier 25,00-€-Gutscheine ist einmalig für eine Direktbestellung über `dumbospizza.de` ab einem anrechenbaren Mindestwarenwert von 25,00 € im Zeitraum vom **02.03.2027 bis zum 31.08.2027** einlösbar, an die Gewinner-Telefonnummer gebunden, nicht mit anderen Rabattcodes kombinierbar; ein etwaiger Restbetrag unter 25,00 € verfällt.

Der jeweils aktuelle Stand der gemeinsam gesammelten bestätigten Lose wird laufend (ohne personenbezogene Daten) auf `dumbospizza.de/aktion-ps5` angezeigt. Maßgeblich für das Erreichen der 15-Lose-Schwelle ist ausschließlich der tatsächliche Stand bestätigter, nicht stornierter Lose zum Zeitpunkt der Ziehung. Eine Barauszahlung, ein Umtausch oder eine Übertragung des Gewinns auf Dritte ist ausgeschlossen. Für den Sachpreis (PS5) übernimmt der Veranstalter selbst keine über die unentgeltliche Gewinnzuwendung hinausgehende kaufrechtliche Gewährleistung, übergibt dem Gewinner jedoch den Original-Kaufbeleg zur Geltendmachung etwaiger Herstellergarantien bzw. Händleransprüche.

**7. Ziehung (random.org), Benachrichtigung und Gewinnübergabe**

1. Vor der Ziehung am **01.03.2027 um 18:00 Uhr** wird die Liste aller gültigen Lose unveränderbar mit fortlaufenden, anonymisierten Losnummern von **`1` bis `N`** geschlossen.
2. Die Ermittlung der gewinnenden Losnummer erfolgt unter Wahrung gleicher Chancen für jedes Los per unabhängigem Zufallsgenerator — insbesondere live über **random.org** anhand der anonymisierten Zahlen `1` bis `N` (ohne Übermittlung personenbezogener Daten an random.org) oder mittels kryptographisch sicherem Zufallsgenerator — und wird nach Möglichkeit auf dem offiziellen Instagram-Kanal von Dumbos Pizza begleitet.
3. Der Gewinner wird innerhalb von 48 Stunden nach der Ziehung über die bei der Bestellung angegebene Telefonnummer (telefonisch oder per Servicenachricht/SMS) benachrichtigt.
4. **Rückmeldefrist:** Meldet sich der Gewinner nicht innerhalb von **14 Kalendertagen** ab dem ersten Benachrichtigungsversuch beim Veranstalter zurück oder kann der Gewinn aus Gründen, die in der Person des Gewinners liegen, nicht übergeben werden, verfällt der Gewinnanspruch ersatzlos und es wird per Zufallsgenerator unter den verbleibenden Losen ein Ersatzgewinner gezogen.
5. **Übergabe:** Der Sachgewinn kann nach Terminvereinbarung im Restaurant (Kurhausstr. 11-A, 97688 Bad Kissingen) persönlich abgeholt oder innerhalb des regulären Liefergebiets von Dumbos Pizza zugestellt werden. **Ein Postversand außerhalb des regulären Liefergebiets erfolgt nicht.** Vor Übergabe ist die Volljährigkeit (amtlicher Lichtbildausweis, ab 18 Jahren) sowie die Berechtigung zur Gewinner-Telefonnummer nachzuweisen. Bei einem Gutscheinpaket (4 × 25,00 €) werden die Gutscheincodes digital bereitgestellt.

**8. Trostpreis (10-%-Gutschein ab 3 Stickern)**

Jeder Teilnehmer, der bis zum Abschlussstichtag mindestens **3 bestätigte Sticker** gesammelt hat und nicht den Hauptgewinn gewinnt, erhält als Trostpreis **einen persönlichen Gutschein über 10 % Rabatt** auf eine Direktbestellung bei Dumbos Pizza:

- gültig vom **02.03.2027 bis einschließlich 31.03.2027**, einmalig einlösbar ab dem regulären Mindestbestellwert, gebunden an die Teilnehmer-Telefonnummer, nicht mit anderen Rabattcodes kombinierbar, keine Barauszahlung;
- der persönliche Gutscheincode ist ab dem **02.03.2027** jederzeit durch Abfrage des eigenen Sticker-Stands auf `dumbospizza.de/aktion-ps5` sowie im Kundenkonto („Mein Konto“) abrufbar. Teilnehmern, die eine ausdrückliche Einwilligung in den Erhalt von Werbe-SMS erteilt haben, wird der Code zusätzlich per SMS zugesandt.

**9. Ausschluss bei Manipulation und Missbrauch**

Der Veranstalter ist berechtigt, einzelne Personen von der Teilnahme auszuschließen oder Gewinne abzuerkennen, sofern berechtigte Gründe vorliegen, wie z. B. ein Verstoß gegen diese Teilnahmebedingungen, Altersunterschreitung, Schein- oder Spaßbestellungen, nachträglich unbegründete Zahlungsrückbuchungen oder technische Manipulationen.

**10. Änderung oder vorzeitige Beendigung**

Der Veranstalter behält sich vor, das Gewinnspiel aus wichtigem, nicht vom Veranstalter zu vertretendem Grund (z. B. höhere Gewalt, schwerwiegende technische Störungen, behördliche Untersagung oder Manipulationsversuche, die eine ordnungsgemäße Durchführung unmöglich machen) anzupassen, zu unterbrechen oder vorzeitig zu beenden.

**11. Datenschutz (Informationen gemäß Art. 13 DSGVO)**

1. **Verantwortlicher:** Weisses Haus GmbH, Kurhausstr. 11-A, 97688 Bad Kissingen, E-Mail: info@dumbospizza.de.
2. **Verarbeitete Daten und Zwecke:** Zur Durchführung des Gewinnspiels (Zuordnung von Stickern und Losen, Prüfung der Teilnahmeberechtigung, Ermittlung und Benachrichtigung des Gewinners, Bereitstellung von Gewinn- bzw. Trostpreis-Gutscheinen sowie Missbrauchsprävention) werden die normalisierte Telefonnummer, Vor-/Nachname aus der Bestellung, Bestellnummer, Bestellzeitpunkt, Bestellstatus und der anrechenbare Warenwert verarbeitet.
3. **Rechtsgrundlage:** Rechtsgrundlage für die Durchführung des Gewinnspiels einschließlich der Gewinnerbenachrichtigung ist **Art. 6 Abs. 1 S. 1 lit. b DSGVO** (Erfüllung des Gewinnspielvertrags). Werbliche Status- oder Gutschein-SMS erfolgen ausschließlich bei gesondert erteilter Einwilligung auf Grundlage von **Art. 6 Abs. 1 S. 1 lit. a DSGVO i. V. m. § 7 Abs. 2 UWG** (jederzeit widerruflich, z. B. unter `dumbospizza.de/sms-abmelden`). Eine Veröffentlichung des abgekürzten Vornamens des Gewinners (z. B. „Olena N.“) auf der Website oder auf Instagram erfolgt **nur nach gesonderter ausdrücklicher Einwilligung** (Art. 6 Abs. 1 S. 1 lit. a DSGVO); ohne Einwilligung wird lediglich die gezogene Losnummer bekanntgegeben.
4. **Empfänger:** Bei Nutzung von `random.org` zur Ziehung werden ausschließlich anonyme Zahlen (`1` bis `N`) und **keine** personenbezogenen Daten übermittelt. Sofern SMS versendet werden, erfolgt dies über unseren technischen Versanddienstleister (Auftragsverarbeiter gemäß Art. 28 DSGVO).
5. **Speicherdauer:** Die gewinnspielspezifischen Sammel- und Ziehungsprotokolle werden spätestens **60 Tage nach Ablauf der Einlösefrist der Aktionsgutscheine** bzw. vollständiger Gewinnabwicklung gelöscht, sofern keine gesetzlichen Aufbewahrungspflichten entgegenstehen (steuer- und handelsrechtliche Bestellbelege werden gemäß § 147 AO, § 257 HGB bis zu 10 Jahre aufbewahrt).
6. **Betroffenenrechte:** Teilnehmer haben das Recht auf Auskunft (Art. 15 DSGVO), Berichtigung (Art. 16 DSGVO), Löschung (Art. 17 DSGVO), Einschränkung der Verarbeitung (Art. 18 DSGVO), Datenübertragbarkeit (Art. 20 DSGVO), Widerruf erteilter Einwilligungen mit Wirkung für die Zukunft (Art. 7 Abs. 3 DSGVO) sowie Beschwerde bei einer Datenschutz-Aufsichtsbehörde (z. B. Bayerisches Landesamt für Datenschutzaufsicht – BayLDA). Ergänzend gilt die Datenschutzerklärung unter `dumbospizza.de/datenschutz`.

**12. Schlussbestimmungen und Rechtsweg**

Es gilt das Recht der Bundesrepublik Deutschland. Der Rechtsweg im Hinblick auf die Ziehung der Gewinner und die etwaige Beurteilung der eingereichten Gewinnspielbeiträge ist ausgeschlossen. Sollten einzelne Bestimmungen dieser Teilnahmebedingungen ganz oder teilweise unwirksam sein oder werden, bleibt die Gültigkeit der übrigen Teilnahmebedingungen hiervon unberührt.

---

## 8. Крайние случаи — обязательно покрыть автотестами

- Чистая сумма товаров: `29,99 €` → `0` наклеек; `30,00 €` → `1`; `59,99 €` → `1`; `60,00 €` → `1`; `90,00 €` → `1` (строго 1 базовая наклейка за 1 заказ ≥ 30 €).
- Скидки, купоны и баллы: `70 € − 10 % = 63 €` → `1` наклейка; `35 € − 20 % = 28 €` → `0`; `32 € − 5 баллов (5 €) = 27 €` → `0`. Акция 2+1 / BOGO: считается фактическая сумма после скидки.
- Доставка, Pfand и доплата до минималки (`min_order_surcharge`) не входят: товары `28 € + доставка 3 €` → `0` наклеек; товары `27 € + доплата 3 €` → `0` наклеек.
- Доставка (`delivery`) и самовывоз (`pickup`), сайт (`website`) и приложение (`app`) от 30 € → засчитываются; `source = 'lieferando'` → `0` наклеек.
- Статусы: заказ оформлен → `pending`; `completed` → `confirmed`; `completed` дважды → не задвоились; `completed` → `cancelled` → наклейки списаны.
- Границы времени (`Europe/Berlin`): заказ создан `28.02.2027 23:50` и завершён `01.03.2027 12:00` → засчитывается. Создан `01.03.2027 00:05` или до `14.12.2026 00:00` → не засчитывается. Создан `28.02.2027`, но завершён после `01.03.2027 17:30` → не попадает в тираж.
- Нормализация номеров: `0151 2345678` и `+49 151 2345678` → один участник (`+491512345678`); `+380501234567` → `+380501234567` (не превращается в `+49380...`).
- Бонус за первый заказ: новый номер с заказом `≥ 30 €` → `+1` (итого `2` наклейки на заказ `30–59,99 €`); второй заказ того же номера в акции → без повторного бонуса; номер с `completed`-заказом до `14.12.2026` → без бонуса; новый номер с заказом `25 €` → `0` наклеек и без бонуса.
- Сотрудник (`role IN ('admin', 'staff')` или телефон в `excluded_phones_e164`) → наклейки не начисляются, в розыгрыше не участвует.
- Порог розыгрыша: `14` подтверждённых билетов → приз `vouchers_4x25` и создано **4 персональных купона по 25 €**; `15` подтверждённых билетов → приз `ps5`, купоны по 25 € не создаются.
- Режим `random.org`: валидация введённого `winner_ticket_no` строго в диапазоне `1 … total_tickets`, неизменяемая запись источника `random_org` и невозможность повторного запуска без явного `Перевыбрать с причиной`.
- Приватность гостевой проверки карточки: требуется пара `(телефон + номер своего заказа)` + `rateLimit`, ответ не раскрывает имя, адрес и состав заказов.
