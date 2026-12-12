/**
 * WebGL-снегопад витрины (Weihnachts-режим).
 *
 * Все снежинки лежат в одном статическом буфере квадов (STATIC_DRAW), а физика
 * падения, порывы ветра, вращение и параллакс при прокрутке считаются прямо в
 * вершинном шейдере. Три плана глубины:
 *   1) дальняя снежная пыль — мелкие мерцающие снежинки;
 *   2) средний план — шестилучевые ледяные кристаллы (симметрия 60° без atan);
 *   3) ближний план — крупные полупрозрачные хлопья в мягком расфокусе (боке).
 *
 * Фаза времени u_phase всегда в [0, 1) с периодом 120 с, а частоты всех циклов
 * целочисленные — поэтому даже на 16-битных мобильных GPU (mediump) анимация не
 * деградирует и не дёргается при переходе периода.
 */

const CYCLE_S = 120;
const DESKTOP_FLAKES = 220;
const MOBILE_FLAKES = 115;
const LITE_FRAME_MS = 32;

const VERT = `
attribute vec4 a_seed1;
attribute vec4 a_seed2;

uniform vec2 u_view;
uniform float u_phase;
uniform float u_wind;
uniform float u_scroll;

varying vec2 v_uv;
varying float v_depth;
varying float v_angle;
varying float v_style;
varying float v_alpha;

void main() {
  float x0 = a_seed1.x;
  float y0 = a_seed1.y;
  float depth = a_seed1.z;
  float sizePx = a_seed1.w;

  vec2 corner = a_seed2.xy;
  float phase0 = a_seed2.z;
  float style = a_seed2.w;

  float tau = 6.2831853;

  // Целое число циклов за 120 с гарантирует бесшовную склейку u_phase: 1 -> 0.
  float fallCycles = floor(2.0 + depth * 6.0 + fract(phase0 * 7.13) * 2.0);
  float swayCycles = floor(4.0 + fract(phase0 * 13.7) * 8.0);
  float rotCycles = (style > 0.5 ? 1.0 : -1.0) * floor(2.0 + fract(style * 9.3) * 5.0);

  float progress = fract(y0 - u_phase * fallCycles + u_scroll * (0.10 + depth * 0.24));
  float ny = -0.08 + progress * 1.16;

  float swayAmp = (12.0 + depth * 28.0) / max(u_view.x, 320.0);
  float sway =
    sin(tau * (u_phase * swayCycles + phase0)) * swayAmp +
    cos(tau * (u_phase * swayCycles * 2.0 + style)) * swayAmp * 0.3;

  float nx = fract(x0 + u_phase + sway + u_wind * (0.28 + depth * 0.72));
  float px = -0.06 + nx * 1.12;

  vec2 center = vec2(px * 2.0 - 1.0, ny * 2.0 - 1.0);
  vec2 halfSize = vec2(sizePx) / max(u_view, vec2(1.0)) * 2.0;

  // Плавное проявление у верхнего края и таяние у нижнего, плюс лёгкое мерцание.
  float edgeFade = smoothstep(0.0, 0.08, progress) * smoothstep(1.0, 0.90, progress);
  float twinkle = 0.84 + 0.16 * sin(tau * (u_phase * swayCycles * 2.0 + phase0 * 3.0));
  float baseAlpha = depth >= 0.76 ? mix(0.28, 0.18, (depth - 0.76) / 0.24) : mix(0.45, 0.86, depth / 0.76);

  v_uv = corner;
  v_depth = depth;
  v_angle = phase0 * tau + u_phase * rotCycles * tau;
  v_style = style;
  v_alpha = baseAlpha * edgeFade * twinkle;

  gl_Position = vec4(center + corner * halfSize, 0.0, 1.0);
}
`;

const FRAG = `
varying vec2 v_uv;
varying float v_depth;
varying float v_angle;
varying float v_style;
varying float v_alpha;

float branchDist(vec2 q, float originX, float len) {
  vec2 dir = vec2(0.5, 0.8660254);
  vec2 bp = q - vec2(originX, 0.0);
  float proj = clamp(dot(bp, dir), 0.0, len);
  return length(bp - dir * proj);
}

void main() {
  float r = length(v_uv);
  if (r > 1.0) {
    gl_FragColor = vec4(0.0);
    return;
  }

  float shape = 0.0;

  if (v_depth >= 0.76) {
    // Ближний план: мягкое воздушное боке в расфокусе.
    float soft = smoothstep(1.0, 0.12, r);
    float core = smoothstep(0.55, 0.0, r);
    shape = soft * 0.68 + core * 0.32;
  } else if (v_depth >= 0.34) {
    // Средний план: шестилучевой ледяной кристалл с веточками-дендритами.
    float c = cos(v_angle);
    float s = sin(v_angle);
    vec2 p = vec2(c * v_uv.x - s * v_uv.y, s * v_uv.x + c * v_uv.y);

    vec2 q = abs(p);
    vec2 n30 = vec2(-0.5, 0.8660254);
    q -= 2.0 * min(dot(n30, q), 0.0) * n30;
    q.y = abs(q.y);

    float armW = mix(0.075, 0.105, v_style);
    float mainArm = smoothstep(armW, armW * 0.18, q.y) * smoothstep(0.92, 0.68, q.x);
    float b1 = smoothstep(0.07, 0.015, branchDist(q, 0.34, 0.28));
    float b2 = smoothstep(0.065, 0.014, branchDist(q, 0.58, 0.20));
    float hexCore = smoothstep(0.34, 0.08, r);
    float halo = smoothstep(1.0, 0.0, r) * 0.28;

    shape = clamp(max(max(mainArm, max(b1, b2)), hexCore) + halo, 0.0, 1.0);
  } else {
    // Дальний план: мелкая снежная крупа с мягким ореолом.
    shape = smoothstep(1.0, 0.08, r);
  }

  float alpha = clamp(shape * v_alpha, 0.0, 1.0);
  // Ледяная голубоватая кромка и чисто-белое ядро — видно и на тёмном, и на светлом фоне.
  vec3 iceRim = vec3(0.84, 0.93, 1.0);
  vec3 snowCore = vec3(1.0, 1.0, 1.0);
  vec3 col = mix(iceRim, snowCore, smoothstep(0.25, 0.78, shape));

  gl_FragColor = vec4(col * alpha, alpha);
}
`;

export type SnowController = {
  destroy: () => void;
};

function compile(gl: WebGLRenderingContext, type: number, src: string): WebGLShader | null {
  const sh = gl.createShader(type);
  if (!sh) return null;
  // Только ASCII для строгих мобильных драйверов WebGL (вырезаем комментарии).
  gl.shaderSource(sh, src.replace(/\/\/[^\n]*/g, ''));
  gl.compileShader(sh);
  return gl.getShaderParameter(sh, gl.COMPILE_STATUS) ? sh : null;
}

function isCoarseDevice(): boolean {
  try {
    return !!window.matchMedia?.('(hover: none), (pointer: coarse)')?.matches;
  } catch {
    return window.innerWidth < 768;
  }
}

function buildFlakeBuffer(count: number): Float32Array {
  // Детерминированный генератор с хорошим разбросом, чтобы не было «пустых полос».
  const corners = [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [-1, 1],
    [1, -1],
    [1, 1],
  ] as const;

  const data = new Float32Array(count * 6 * 8);
  let ptr = 0;

  for (let i = 0; i < count; i++) {
    // Стратифицируем X и Y по золотому сечению + джиттер для равномерного заполнения экрана.
    const x0 = ((i * 0.61803398875 + Math.random() * 0.12) % 1 + 1) % 1;
    const y0 = ((i * 0.38196601125 + Math.random() * 0.15) % 1 + 1) % 1;
    // Больше дальних и средних снежинок, меньше крупных передних боке.
    const u = Math.random();
    const depth = Math.pow(u, 1.35);

    let sizePx: number;
    if (depth >= 0.76) {
      sizePx = 11 + ((depth - 0.76) / 0.24) * 8;
    } else if (depth >= 0.34) {
      sizePx = 5.2 + ((depth - 0.34) / 0.42) * 5.3;
    } else {
      sizePx = 2.4 + (depth / 0.34) * 2.4;
    }

    const phase0 = Math.random();
    const style = Math.random();

    for (let c = 0; c < 6; c++) {
      data[ptr++] = x0;
      data[ptr++] = y0;
      data[ptr++] = depth;
      data[ptr++] = sizePx;
      data[ptr++] = corners[c][0];
      data[ptr++] = corners[c][1];
      data[ptr++] = phase0;
      data[ptr++] = style;
    }
  }

  return data;
}

export function mountSnowGL(canvas: HTMLCanvasElement): SnowController | null {
  const gl = canvas.getContext('webgl', {
    alpha: true,
    premultipliedAlpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: 'low-power',
  });
  if (!gl) return null;

  const lite = isCoarseDevice();
  const count = lite ? MOBILE_FLAKES : DESKTOP_FLAKES;
  const vertexCount = count * 6;

  let prog: WebGLProgram | null = null;
  let buf: WebGLBuffer | null = null;
  let uView: WebGLUniformLocation | null = null;
  let uPhase: WebGLUniformLocation | null = null;
  let uWind: WebGLUniformLocation | null = null;
  let uScroll: WebGLUniformLocation | null = null;

  const initGL = (): boolean => {
    const hp = gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT);
    const prec = hp && hp.precision > 0 ? 'highp' : 'mediump';
    const vs = compile(gl, gl.VERTEX_SHADER, `precision ${prec} float;\n${VERT}`);
    const fs = compile(gl, gl.FRAGMENT_SHADER, `precision ${prec} float;\n${FRAG}`);
    prog = gl.createProgram();
    if (!vs || !fs || !prog) return false;

    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return false;
    gl.useProgram(prog);

    buf = gl.createBuffer();
    if (!buf) return false;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, buildFlakeBuffer(count), gl.STATIC_DRAW);

    const stride = 8 * 4;
    const loc1 = gl.getAttribLocation(prog, 'a_seed1');
    const loc2 = gl.getAttribLocation(prog, 'a_seed2');
    if (loc1 < 0 || loc2 < 0) return false;

    gl.enableVertexAttribArray(loc1);
    gl.vertexAttribPointer(loc1, 4, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(loc2);
    gl.vertexAttribPointer(loc2, 4, gl.FLOAT, false, stride, 4 * 4);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    uView = gl.getUniformLocation(prog, 'u_view');
    uPhase = gl.getUniformLocation(prog, 'u_phase');
    uWind = gl.getUniformLocation(prog, 'u_wind');
    uScroll = gl.getUniformLocation(prog, 'u_scroll');
    return true;
  };

  if (!initGL()) return null;

  let viewW = 1;
  let viewH = 1;
  let raf = 0;
  let destroyed = false;
  let contextLost = false;
  let lastTick = performance.now();
  let lastDraw = 0;
  let elapsed = Math.random() * CYCLE_S;
  let targetPointerWind = 0;
  let smoothPointerWind = 0;

  const resize = () => {
    viewW = Math.max(1, window.innerWidth);
    viewH = Math.max(1, window.innerHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, lite ? 1.25 : 1.75);
    const bw = Math.round(viewW * dpr);
    const bh = Math.round(viewH * dpr);
    if (canvas.width !== bw || canvas.height !== bh) {
      canvas.width = bw;
      canvas.height = bh;
    }
  };

  resize();

  const drawFrame = (now: number) => {
    raf = 0;
    if (destroyed || contextLost || document.hidden) return;

    const dt = Math.min(0.05, Math.max(0, (now - lastTick) / 1000));
    lastTick = now;
    elapsed = (elapsed + dt) % CYCLE_S;

    if (!lite || now - lastDraw >= LITE_FRAME_MS) {
      lastDraw = now;
      smoothPointerWind += (targetPointerWind - smoothPointerWind) * 0.04;
      const naturalGust = Math.sin((elapsed / CYCLE_S) * Math.PI * 6) * 0.032;
      const wind = naturalGust + smoothPointerWind;
      const scrollNorm = (window.scrollY || 0) / Math.max(viewH, 360);

      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);

      gl.uniform2f(uView, viewW, viewH);
      gl.uniform1f(uPhase, elapsed / CYCLE_S);
      gl.uniform1f(uWind, wind);
      gl.uniform1f(uScroll, scrollNorm);
      gl.drawArrays(gl.TRIANGLES, 0, vertexCount);
    }

    raf = requestAnimationFrame(drawFrame);
  };

  const schedule = () => {
    if (!raf && !destroyed && !contextLost && !document.hidden) {
      lastTick = performance.now();
      raf = requestAnimationFrame(drawFrame);
    }
  };

  const onVisibility = () => {
    if (document.hidden) {
      if (raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
    } else {
      schedule();
    }
  };

  const onPointerMove = (e: PointerEvent) => {
    if (lite) return;
    const nx = e.clientX / Math.max(viewW, 1) - 0.5;
    targetPointerWind = nx * 0.055;
  };

  const onContextLost = (e: Event) => {
    e.preventDefault();
    contextLost = true;
    if (raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
  };

  const onContextRestored = () => {
    if (destroyed) return;
    if (initGL()) {
      contextLost = false;
      resize();
      schedule();
    }
  };

  window.addEventListener('resize', resize, { passive: true });
  document.addEventListener('visibilitychange', onVisibility);
  if (!lite) window.addEventListener('pointermove', onPointerMove, { passive: true });
  canvas.addEventListener('webglcontextlost', onContextLost);
  canvas.addEventListener('webglcontextrestored', onContextRestored);

  schedule();

  return {
    destroy() {
      destroyed = true;
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVisibility);
      if (!lite) window.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);
      if (buf) gl.deleteBuffer(buf);
      if (prog) gl.deleteProgram(prog);
    },
  };
}
