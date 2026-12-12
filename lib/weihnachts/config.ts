/**
 * Weihnachts-режим витрины: флаг `weihnachtsMode` в storeSettings.
 *
 * Флаг глобальный (шапка, подвал с сугробами, 🎄 в логотипе), а снежная зона
 * с WebGL-снегопадом и зимним вечерним небом — витринные страницы: главная,
 * меню, категории, товар и акции. Чекаут, кабинет и юр. страницы остаются
 * спокойными, сохраняя праздничную шапку и подвал с сугробами.
 */

export function isWeihnachtsMode(storeSettings: Record<string, any> | null | undefined): boolean {
  // Локальная проверка без записи в боевые настройки: WEIHNACHTS_FORCE=on|off в .env.local.
  if (process.env.NODE_ENV === 'development' && process.env.WEIHNACHTS_FORCE) {
    return process.env.WEIHNACHTS_FORCE === 'on';
  }
  return storeSettings?.weihnachtsMode === true;
}

const SNOW_PATH = /^\/(?:$|menu\/?$|angebote(?:\/[^/]+)?\/?$|category\/[^/]+\/?$|product\/[^/]+\/?$)/;

export function isWeihnachtsSnowPath(pathname: string | null | undefined): boolean {
  return SNOW_PATH.test(pathname || '');
}

/**
 * Ставит data-xm-zone на <html> до первой отрисовки: страницы витрины
 * пререндерятся статически, путь на сервере layout не знает.
 */
export function weihnachtsZoneScript(): string {
  return `(function(){try{if(${SNOW_PATH.toString()}.test(location.pathname)){document.documentElement.setAttribute('data-xm-zone','snow')}}catch(e){}})();`;
}
