/**
 * Нормализация номеров телефона участников акции в формат ITU-T E.164 (регион по умолчанию: DE).
 *
 * Обрабатывает реальные форматы из базы Dumbos Pizza:
 *  - '015237062211'          -> '+4915237062211'
 *  - '+49 1523 7062211'      -> '+4915237062211'
 *  - '+49 (0) 151 2345678'   -> '+491512345678'
 *  - '0049 151 2345678'      -> '+491512345678'
 *  - '1512 0401355'          -> '+4915120401355'  (немецкий мобильный без 0 и без +49)
 *  - '491719245752'          -> '+491719245752'
 *  - '0971 72730'            -> '+4997172730'     (городской Bad Kissingen)
 *  - '+380501234567'         -> '+380501234567'   (иностранные номера сохраняются как есть)
 *  - '00380 50 1234567'      -> '+380501234567'
 *  - '380501234567'          -> '+380501234567'   (без +, но не немецкий префикс)
 */

// Частые международные коды гостей в Германии (без + и без 00), которые НЕ являются локальными DE-номерами.
const KNOWN_INTL_PREFIXES_WITHOUT_PLUS: Array<{ prefix: string; minLen: number; maxLen: number }> = [
  { prefix: '380', minLen: 12, maxLen: 12 }, // Украина (+380 XX XXX XX XX)
  { prefix: '43', minLen: 10, maxLen: 13 },  // Австрия
  { prefix: '41', minLen: 11, maxLen: 11 },  // Швейцария
  { prefix: '48', minLen: 11, maxLen: 11 },  // Польша
  { prefix: '40', minLen: 11, maxLen: 11 },  // Румыния
  { prefix: '420', minLen: 12, maxLen: 12 }, // Чехия
  { prefix: '33', minLen: 11, maxLen: 11 },  // Франция
  { prefix: '31', minLen: 11, maxLen: 11 },  // Нидерланды
  { prefix: '39', minLen: 11, maxLen: 12 },  // Италия
  { prefix: '34', minLen: 11, maxLen: 11 },  // Испания
  { prefix: '44', minLen: 12, maxLen: 12 },  // Великобритания
  { prefix: '90', minLen: 12, maxLen: 12 },  // Турция
];

export function normalizePromoPhoneE164(raw: unknown): string | null {
  if (typeof raw !== 'string' && typeof raw !== 'number') return null;
  let s = String(raw).trim();
  if (!s) return null;

  // Убираем типичную немецкую запись "(0)" после кода страны: "+49 (0) 151..." или "0049(0)151..."
  s = s.replace(/^(\+|00)\s*(\d{1,3})\s*\(0\)/, '$1$2');

  const hadLeadingPlus = s.startsWith('+');
  let digits = s.replace(/[^\d]/g, '');
  if (!digits) return null;

  if (hadLeadingPlus) {
    // "+490151..." (случайный ведущий 0 после +49) -> "+49151..."
    if (digits.startsWith('490') && digits.length >= 11) {
      digits = '49' + digits.slice(3);
    }
  } else if (digits.startsWith('00')) {
    // Международный выход 00XX...
    digits = digits.slice(2);
    if (digits.startsWith('490') && digits.length >= 11) {
      digits = '49' + digits.slice(3);
    }
  } else if (digits.startsWith('0')) {
    // Национальный немецкий номер с ведущим нулём: 0151..., 0971...
    digits = '49' + digits.slice(1);
  } else if (digits.startsWith('49') && digits.length >= 10 && digits.length <= 14) {
    // Уже с кодом Германии 49 без '+'
    if (digits.startsWith('490') && digits.length >= 11) {
      digits = '49' + digits.slice(3);
    }
  } else if (/^1[567]\d{8,9}$/.test(digits)) {
    // Немецкий мобильный без 0 и без +49 (10–11 цифр на 15/16/17)
    digits = '49' + digits;
  } else {
    // Проверяем известные иностранные коды без '+' (напр. 380501234567)
    const intl = KNOWN_INTL_PREFIXES_WITHOUT_PLUS.find(
      (item) =>
        digits.startsWith(item.prefix) &&
        digits.length >= item.minLen &&
        digits.length <= item.maxLen
    );
    if (!intl) {
      // Иначе трактуем как локальный немецкий номер без ведущего 0 (напр. городской 97172730)
      digits = '49' + digits;
    }
  }

  // Стандарт ITU-T E.164: от 8 до 15 цифр (включая код страны), первая цифра не 0.
  if (digits.length < 8 || digits.length > 15 || digits.startsWith('0')) {
    return null;
  }

  return `+${digits}`;
}

/** Последние 8 цифр для быстрого SQL-отбора кандидатов перед точной проверкой E.164. */
export function phoneDigitsSuffix(phoneE164: string, len = 8): string {
  const digits = phoneE164.replace(/[^\d]/g, '');
  return digits.slice(-len);
}

/** Частичное скрытие телефона для таблицы админки и публичных протоколов: +49 151 •••• 5678. */
export function maskPhoneE164(phoneE164: string): string {
  const clean = phoneE164.trim();
  if (clean.length <= 7) return clean;
  const prefix = clean.slice(0, 6);
  const suffix = clean.slice(-3);
  return `${prefix} •••• ${suffix}`;
}

/** Сокращённое имя победителя по DSGVO (с согласия): "Olena Novak" -> "Olena N." */
export function abbreviateWinnerName(fullName: string | null | undefined): string {
  const parts = String(fullName || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'Teilnehmer/in';
  if (parts.length === 1) return parts[0]!;
  const first = parts[0]!;
  const lastInitial = Array.from(parts[parts.length - 1]!)[0] || '';
  return lastInitial ? `${first} ${lastInitial.toUpperCase()}.` : first;
}
