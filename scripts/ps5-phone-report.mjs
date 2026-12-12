#!/usr/bin/env node
/**
 * Dry-run отчёт по нормализации и склейке телефонных номеров (orders + users) в E.164.
 * Запуск: node scripts/ps5-phone-report.mjs
 * Базу НЕ изменяет (строго SELECT).
 */

import postgres from 'postgres';

const KNOWN_INTL = [
  { prefix: '380', minLen: 12, maxLen: 12 },
  { prefix: '43', minLen: 10, maxLen: 13 },
  { prefix: '41', minLen: 11, maxLen: 11 },
  { prefix: '48', minLen: 11, maxLen: 11 },
  { prefix: '40', minLen: 11, maxLen: 11 },
  { prefix: '420', minLen: 12, maxLen: 12 },
  { prefix: '33', minLen: 11, maxLen: 11 },
  { prefix: '31', minLen: 11, maxLen: 11 },
  { prefix: '39', minLen: 11, maxLen: 12 },
  { prefix: '34', minLen: 11, maxLen: 11 },
  { prefix: '44', minLen: 12, maxLen: 12 },
  { prefix: '90', minLen: 12, maxLen: 12 },
];

function normalizeE164(raw) {
  if (raw == null) return null;
  let s = String(raw).trim();
  if (!s) return null;
  s = s.replace(/^(\+|00)\s*(\d{1,3})\s*\(0\)/, '$1$2');
  const hadPlus = s.startsWith('+');
  let digits = s.replace(/[^\d]/g, '');
  if (!digits) return null;

  if (hadPlus) {
    if (digits.startsWith('490') && digits.length >= 11) digits = '49' + digits.slice(3);
  } else if (digits.startsWith('00')) {
    digits = digits.slice(2);
    if (digits.startsWith('490') && digits.length >= 11) digits = '49' + digits.slice(3);
  } else if (digits.startsWith('0')) {
    digits = '49' + digits.slice(1);
  } else if (digits.startsWith('49') && digits.length >= 10 && digits.length <= 14) {
    if (digits.startsWith('490') && digits.length >= 11) digits = '49' + digits.slice(3);
  } else if (/^1[567]\d{8,9}$/.test(digits)) {
    digits = '49' + digits;
  } else {
    const intl = KNOWN_INTL.find(
      (i) => digits.startsWith(i.prefix) && digits.length >= i.minLen && digits.length <= i.maxLen
    );
    if (!intl) digits = '49' + digits;
  }

  if (digits.length < 8 || digits.length > 15 || digits.startsWith('0')) return null;
  return `+${digits}`;
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('Укажите DATABASE_URL в окружении (например: node --env-file=.env.local scripts/ps5-phone-report.mjs)');
    process.exit(1);
  }

  const sql = postgres(url, { prepare: false, max: 1 });
  try {
    const orderPhones = await sql`
      SELECT phone_number, count(*)::int AS cnt
      FROM orders
      WHERE coalesce(source, 'website') <> 'lieferando'
      GROUP BY phone_number
    `;

    const grouped = new Map();
    const invalid = [];

    for (const row of orderPhones) {
      const norm = normalizeE164(row.phone_number);
      if (!norm) {
        invalid.push({ raw: row.phone_number, count: row.cnt });
        continue;
      }
      if (!grouped.has(norm)) grouped.set(norm, []);
      grouped.get(norm).push({ raw: row.phone_number, count: row.cnt });
    }

    const merged = [...grouped.entries()].filter(([, variants]) => variants.length > 1);
    console.log(`=== Отчёт нормализации телефонов (PS5 Акция) ===`);
    console.log(`Уникальных сырых строк в orders: ${orderPhones.length}`);
    console.log(`Уникальных участников (E.164):   ${grouped.size}`);
    console.log(`Склеено групп с разными записями: ${merged.length}`);
    console.log(`Невалидных строк:                ${invalid.length}\n`);

    if (merged.length > 0) {
      console.log('--- Примеры склеек (один участник из нескольких вариантов записи): ---');
      for (const [e164, variants] of merged.slice(0, 30)) {
        const detail = variants.map((v) => `"${v.raw}" (${v.count})`).join(' + ');
        console.log(`  ${e164}  <=  ${detail}`);
      }
    }
    if (invalid.length > 0) {
      console.log('\n--- Невалидные номера: ---');
      for (const inv of invalid.slice(0, 20)) {
        console.log(`  "${inv.raw}" (${inv.count})`);
      }
    }
  } finally {
    await sql.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
