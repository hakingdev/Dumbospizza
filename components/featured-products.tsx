"use client";

import { useState, useEffect, useMemo } from 'react';
import { ProductCard } from './product-card';
import { PromotionBadgesProvider, toBadgeItems } from './promotions/PromotionBadgesContext';
import { cachedJson } from '../lib/client-cache';
import { getProductDisplayPrice } from '../lib/product-pricing';

export function FeaturedProducts({
  preloadedProducts,
  preloadedLoading,
  skipBadgesProvider = false,
}: {
  preloadedProducts?: any[];
  preloadedLoading?: boolean;
  skipBadgesProvider?: boolean;
} = {}) {
  const isControlled = preloadedProducts !== undefined || preloadedLoading !== undefined;
  const [fetchedProducts, setFetchedProducts] = useState<any[]>([]);
  const [fetchLoading, setFetchLoading] = useState(!isControlled);

  const products = useMemo(
    () => (isControlled ? (preloadedProducts || []).slice(0, 8) : fetchedProducts),
    [isControlled, preloadedProducts, fetchedProducts]
  );
  const loading = isControlled ? Boolean(preloadedLoading) : fetchLoading;
  const badgeItems = useMemo(
    () => (skipBadgesProvider ? [] : toBadgeItems(products)),
    [products, skipBadgesProvider]
  );

  useEffect(() => {
    if (isControlled) return;
    let cancelled = false;
    const fetchProducts = async () => {
      try {
        const data = await cachedJson('/api/products?available=true&featured=true&limit=8');
        if (!cancelled && data.success) {
          setFetchedProducts(data.products.slice(0, 8));
        }
      } catch (error) {
        console.error('Error:', error);
      } finally {
        if (!cancelled) setFetchLoading(false);
      }
    };
    fetchProducts();
    return () => {
      cancelled = true;
    };
  }, [isControlled]);

  if (loading) {
    return (
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 md:gap-6 lg:grid-cols-3 xl:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="card h-32 animate-pulse bg-gray-200 md:h-80"></div>
        ))}
      </div>
    );
  }

  const grid = (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2 md:gap-6 lg:grid-cols-3 xl:grid-cols-4">
      {products.map((product: any) => (
        <ProductCard
          key={product._id}
          product={{
            id: product._id,
            name: product.name,
            description: product.description,
            // «ab»-Preis aus den aktiven Größen — basePrice ist bei Größen-Produkten veraltet
            price: getProductDisplayPrice(product),
            image: product.image,
            category: product.category,
            subcategoryId: product.subcategoryId,
            valentinePromo: product.valentinePromo,
          }}
        />
      ))}
    </div>
  );

  if (skipBadgesProvider) {
    return grid;
  }

  return <PromotionBadgesProvider items={badgeItems}>{grid}</PromotionBadgesProvider>;
}
