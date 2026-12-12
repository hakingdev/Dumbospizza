// @vitest-environment jsdom
import React from 'react';
import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { FooterSnowdrifts, HeaderBottomSnowdrifts, HeaderTopBarSnow } from '../Snowdrifts';
import { mountSnowGL } from '../snow-gl';

vi.mock('next/navigation', () => ({
  usePathname: () => '/menu',
}));

describe('Weihnachts components', () => {
  it('renders header and footer SVG snowdrifts with aria-hidden and pointer-events-none', () => {
    const { container } = render(
      <div>
        <HeaderTopBarSnow />
        <HeaderBottomSnowdrifts />
        <FooterSnowdrifts />
      </div>
    );

    const svgs = container.querySelectorAll('svg');
    expect(svgs.length).toBe(4);
    expect(container.querySelector('#xm-hdr-drift-pat')).not.toBeNull();
    expect(container.querySelector('#xm-ftr-drift-pat')).not.toBeNull();
    expect(container.querySelector('#xm-ftr-floor-pat')).not.toBeNull();

    Array.from(container.firstElementChild!.children).forEach((el) => {
      expect(el.getAttribute('aria-hidden')).toBe('true');
      expect(el.className).toContain('pointer-events-none');
    });
  });

  it('gracefully returns null when WebGL context is unavailable', () => {
    const canvas = document.createElement('canvas');
    vi.spyOn(canvas, 'getContext').mockReturnValue(null);
    expect(mountSnowGL(canvas)).toBeNull();
  });

  it('compiles pure ASCII shaders and cleans up WebGL resources on destroy', () => {
    const compiledSources: string[] = [];
    const mockGl: any = {
      FRAGMENT_SHADER: 0x8b30,
      VERTEX_SHADER: 0x8b31,
      HIGH_FLOAT: 0x8df2,
      COMPILE_STATUS: 0x8b81,
      LINK_STATUS: 0x8b82,
      ARRAY_BUFFER: 0x8892,
      STATIC_DRAW: 0x88e4,
      FLOAT: 0x1406,
      BLEND: 0x0be2,
      ONE: 1,
      ONE_MINUS_SRC_ALPHA: 0x0303,
      COLOR_BUFFER_BIT: 0x4000,
      TRIANGLES: 4,
      getShaderPrecisionFormat: () => ({ precision: 23 }),
      createShader: () => ({}),
      shaderSource: (_sh: unknown, src: string) => compiledSources.push(src),
      compileShader: () => {},
      getShaderParameter: () => true,
      createProgram: () => ({}),
      attachShader: () => {},
      linkProgram: () => {},
      getProgramParameter: () => true,
      useProgram: () => {},
      createBuffer: () => ({}),
      bindBuffer: () => {},
      bufferData: () => {},
      getAttribLocation: (_p: unknown, name: string) => (name === 'a_seed1' ? 0 : 1),
      enableVertexAttribArray: () => {},
      vertexAttribPointer: () => {},
      enable: () => {},
      blendFunc: () => {},
      getUniformLocation: () => ({}),
      viewport: () => {},
      clearColor: () => {},
      clear: () => {},
      uniform2f: () => {},
      uniform1f: () => {},
      drawArrays: () => {},
      deleteBuffer: vi.fn(),
      deleteProgram: vi.fn(),
    };

    const canvas = document.createElement('canvas');
    vi.spyOn(canvas, 'getContext').mockReturnValue(mockGl);

    const ctrl = mountSnowGL(canvas);
    expect(ctrl).not.toBeNull();
    expect(compiledSources.length).toBe(2);
    // Строгие мобильные драйверы падают от не-ASCII в GLSL: проверяем, что шейдеры чисто ASCII.
    for (const src of compiledSources) {
      expect(/^[\x00-\x7F]*$/.test(src)).toBe(true);
    }

    ctrl!.destroy();
    expect(mockGl.deleteBuffer).toHaveBeenCalledTimes(1);
    expect(mockGl.deleteProgram).toHaveBeenCalledTimes(1);
  });
});
