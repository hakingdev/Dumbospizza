import { afterEach, describe, expect, it, vi } from 'vitest';
import { isWeihnachtsMode, isWeihnachtsSnowPath, weihnachtsZoneScript } from '../config';

describe('weihnachts config', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('reads weihnachtsMode flag from storeSettings', () => {
    expect(isWeihnachtsMode(null)).toBe(false);
    expect(isWeihnachtsMode({})).toBe(false);
    expect(isWeihnachtsMode({ weihnachtsMode: false })).toBe(false);
    expect(isWeihnachtsMode({ weihnachtsMode: true })).toBe(true);
  });

  it('honors WEIHNACHTS_FORCE in development', () => {
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('WEIHNACHTS_FORCE', 'on');
    expect(isWeihnachtsMode({ weihnachtsMode: false })).toBe(true);

    vi.stubEnv('WEIHNACHTS_FORCE', 'off');
    expect(isWeihnachtsMode({ weihnachtsMode: true })).toBe(false);
  });

  it('activates snow zone only on storefront paths', () => {
    expect(isWeihnachtsSnowPath('/')).toBe(true);
    expect(isWeihnachtsSnowPath('/menu')).toBe(true);
    expect(isWeihnachtsSnowPath('/menu/')).toBe(true);
    expect(isWeihnachtsSnowPath('/category/pizza')).toBe(true);
    expect(isWeihnachtsSnowPath('/product/123')).toBe(true);
    expect(isWeihnachtsSnowPath('/angebote')).toBe(true);
    expect(isWeihnachtsSnowPath('/angebote/winter-deal')).toBe(true);

    expect(isWeihnachtsSnowPath('/checkout')).toBe(false);
    expect(isWeihnachtsSnowPath('/account')).toBe(false);
    expect(isWeihnachtsSnowPath('/impressum')).toBe(false);
    expect(isWeihnachtsSnowPath('/admin-v2/venue')).toBe(false);
    expect(isWeihnachtsSnowPath('/pos')).toBe(false);
  });

  it('generates inline bootstrap script setting data-xm-zone', () => {
    const script = weihnachtsZoneScript();
    expect(script).toContain("setAttribute('data-xm-zone','snow')");
  });
});
