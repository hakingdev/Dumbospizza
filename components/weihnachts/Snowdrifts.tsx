"use client";

/**
 * Многослойные векторные сугробы для шапки и подвала (Weihnachts-режим).
 *
 * Используем SVG <pattern patternUnits="userSpaceOnUse"> с C¹-гладкой стыковкой
 * кривых Безье на краях периода: сугробы сохраняют естественную пухлую форму
 * на любой ширине экрана — от узкого телефона до ультраширокого монитора, не
 * сжимаясь в «пилу» и не растягиваясь в плоскую линию.
 */

export function HeaderTopBarSnow() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none relative z-[2] -mt-[5px] h-[10px] w-full select-none overflow-hidden"
    >
      <svg className="block h-full w-full" preserveAspectRatio="none">
        <defs>
          <linearGradient id="xm-hdr-eave-grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="65%" stopColor="#eaf3fc" />
            <stop offset="100%" stopColor="#c7ddf4" stopOpacity="0.92" />
          </linearGradient>
          <pattern id="xm-hdr-eave-pat" width="480" height="10" patternUnits="userSpaceOnUse">
            <path
              d="M0,4 C36,4 58,1 96,1 C138,1 162,5.5 208,5.5 C254,5.5 280,1.5 326,1.5 C372,1.5 398,5 436,5 C458,5 468,4 480,4 L480,6.5 C452,6.5 436,9.5 396,9.5 C354,9.5 332,6 286,6 C238,6 214,9.8 166,9.8 C118,9.8 92,6.2 48,6.2 C22,6.2 12,6.5 0,6.5 Z"
              fill="url(#xm-hdr-eave-grad)"
            />
          </pattern>
        </defs>
        <rect width="100%" height="10" fill="url(#xm-hdr-eave-pat)" />
      </svg>
    </div>
  );
}

export function HeaderBottomSnowdrifts() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 -bottom-[14px] z-[3] h-[22px] select-none overflow-hidden"
      style={{ filter: 'drop-shadow(0 4px 7px rgba(7, 19, 34, 0.24))' }}
    >
      <svg className="block h-full w-full">
        <defs>
          <linearGradient id="xm-hdr-back" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#cfe2f7" />
            <stop offset="100%" stopColor="#9ec0e6" />
          </linearGradient>
          <linearGradient id="xm-hdr-front" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="58%" stopColor="#f0f6fd" />
            <stop offset="100%" stopColor="#d4e5f7" />
          </linearGradient>
          <pattern id="xm-hdr-drift-pat" width="600" height="22" patternUnits="userSpaceOnUse">
            {/* Задний голубоватый слой снежного карниза */}
            <path
              d="M0,7 C44,7 72,2.5 118,2.5 C166,2.5 196,7.5 248,7.5 C300,7.5 334,2 388,2 C440,2 472,7.8 522,7.8 C558,7.8 578,7 600,7 L600,13.5 C572,13.5 548,19.5 504,19.5 C456,19.5 430,13 382,13 C332,13 302,20.5 248,20.5 C194,20.5 166,13.2 118,13.2 C72,13.2 44,18.5 14,15 C6,14 3,13.5 0,13.5 Z"
              fill="url(#xm-hdr-back)"
              opacity="0.88"
            />
            {/* Передний пухлый сугроб на кромке шапки */}
            <path
              d="M0,5.5 C38,5.5 66,1.2 110,1.2 C158,1.2 188,6.2 238,6.2 C288,6.2 318,1.6 368,1.6 C418,1.6 452,6.4 502,6.4 C546,6.4 570,5.5 600,5.5 L600,11.8 C568,11.8 544,17.8 494,17.8 C444,17.8 416,11.5 366,11.5 C316,11.5 286,18.6 232,18.6 C178,18.6 150,11.8 102,11.8 C56,11.8 32,16.4 8,12.6 C4,12 2,11.8 0,11.8 Z"
              fill="url(#xm-hdr-front)"
            />
            {/* Блик по верхнему гребню сугроба */}
            <path
              d="M0,5.5 C38,5.5 66,1.2 110,1.2 C158,1.2 188,6.2 238,6.2 C288,6.2 318,1.6 368,1.6 C418,1.6 452,6.4 502,6.4 C546,6.4 570,5.5 600,5.5"
              fill="none"
              stroke="#ffffff"
              strokeWidth="1.2"
              strokeOpacity="0.95"
            />
          </pattern>
        </defs>
        <rect width="100%" height="22" fill="url(#xm-hdr-drift-pat)" />
      </svg>
    </div>
  );
}

export function FooterSnowdrifts() {
  return (
    <>
      {/* Высокая трёхслойная гряда сугробов на верхнем крае футера */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 -top-[34px] z-[2] h-[60px] select-none overflow-hidden sm:-top-[40px] sm:h-[68px]"
        style={{
          filter:
            'drop-shadow(0 -3px 8px rgba(12, 26, 46, 0.18)) drop-shadow(0 6px 10px rgba(4, 12, 22, 0.42))',
        }}
      >
        <svg className="block h-full w-full">
          <defs>
            <linearGradient id="xm-ftr-back" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#c6dcf4" />
              <stop offset="100%" stopColor="#92b6de" />
            </linearGradient>
            <linearGradient id="xm-ftr-mid" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#eef5fd" />
              <stop offset="100%" stopColor="#c3daf2" />
            </linearGradient>
            <linearGradient id="xm-ftr-front" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="52%" stopColor="#f2f7fd" />
              <stop offset="100%" stopColor="#d4e5f7" />
            </linearGradient>
            <pattern id="xm-ftr-drift-pat" width="760" height="68" patternUnits="userSpaceOnUse">
              {/* Дальняя гряда сугробов (холодная полутень) */}
              <path
                d="M0,22 C64,22 108,5 182,5 C258,5 304,24 382,24 C460,24 512,7 590,7 C662,7 706,22 760,22 L760,46 L0,46 Z"
                fill="url(#xm-ftr-back)"
              />
              {/* Средняя гряда (смещённые холмы для параллакса глубины) */}
              <path
                d="M0,16 C52,16 90,27 148,27 C218,27 268,8 346,8 C424,8 472,26 544,26 C616,26 664,11 722,11 C742,11 750,16 760,16 L760,50 L0,50 Z"
                fill="url(#xm-ftr-mid)"
              />
              {/* Передний главный сугроб с мягким нависанием на тёмный футер */}
              <path
                d="M0,25 C58,25 104,11 176,11 C250,11 294,28 368,28 C442,28 492,12 568,12 C642,12 694,25 760,25 L760,47 C716,47 680,60 620,60 C556,60 518,46 456,46 C392,46 352,62 284,62 C216,62 178,47 116,47 C58,47 32,55 8,48.5 C3,47.3 1.5,47 0,47 Z"
                fill="url(#xm-ftr-front)"
              />
              {/* Снежный блик по гребню переднего сугроба */}
              <path
                d="M0,25 C58,25 104,11 176,11 C250,11 294,28 368,28 C442,28 492,12 568,12 C642,12 694,25 760,25"
                fill="none"
                stroke="#ffffff"
                strokeWidth="1.6"
                strokeOpacity="0.96"
              />
            </pattern>
          </defs>
          <rect width="100%" height="68" fill="url(#xm-ftr-drift-pat)" />
        </svg>
      </div>

      {/* Наметённый снег у самого основания футера */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 z-[1] h-[16px] select-none overflow-hidden opacity-90"
      >
        <svg className="block h-full w-full">
          <defs>
            <linearGradient id="xm-ftr-floor" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#ffffff" stopOpacity="0.92" />
              <stop offset="100%" stopColor="#cbe0f6" stopOpacity="0.96" />
            </linearGradient>
            <pattern id="xm-ftr-floor-pat" width="520" height="16" patternUnits="userSpaceOnUse">
              <path
                d="M0,9 C46,9 78,3 132,3 C188,3 224,10.5 280,10.5 C336,10.5 374,3.5 430,3.5 C474,3.5 496,9 520,9 L520,16 L0,16 Z"
                fill="url(#xm-ftr-floor)"
              />
            </pattern>
          </defs>
          <rect width="100%" height="16" fill="url(#xm-ftr-floor-pat)" />
        </svg>
      </div>
    </>
  );
}
