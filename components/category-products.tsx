"use client";

import { useState, useEffect, useMemo } from 'react';
import { ProductCard } from './product-card';
import Link from 'next/link';
import { PromotionBadgesProvider, toBadgeItems } from './promotions/PromotionBadgesContext';
import { cachedJson } from '../lib/client-cache';
import { getProductDisplayPrice } from '../lib/product-pricing';

interface CategoryProductsProps {
  categorySlug: string;
  categoryTitle: string;
  limit?: number;
  onProductsLoaded?: (hasProducts: boolean) => void;
  /** Предзагруженный список товаров категории (на главной странице из единого /api/products?available=true). */
  preloadedProducts?: any[];
  /** Идёт ли ещё загрузка общего каталога сверху. */
  preloadedLoading?: boolean;
  /** Если снаружи уже есть общий PromotionBadgesProvider — не создаём отдельный POST /api/promotions/badges. */
  skipBadgesProvider?: boolean;
}

export function CategoryProducts({
  categorySlug,
  categoryTitle,
  limit = 4,
  onProductsLoaded,
  preloadedProducts,
  preloadedLoading,
  skipBadgesProvider = false,
}: CategoryProductsProps) {
  const isControlled = preloadedProducts !== undefined || preloadedLoading !== undefined;
  const [fetchedProducts, setFetchedProducts] = useState<any[]>([]);
  const [fetchLoading, setFetchLoading] = useState(!isControlled);

  const products = useMemo(
    () => (isControlled ? (preloadedProducts || []).slice(0, limit) : fetchedProducts),
    [isControlled, preloadedProducts, limit, fetchedProducts]
  );
  const loading = isControlled ? Boolean(preloadedLoading) : fetchLoading;
  const badgeItems = useMemo(
    () => (skipBadgesProvider ? [] : toBadgeItems(products)),
    [products, skipBadgesProvider]
  );

  useEffect(() => {
    if (isControlled) {
      if (!preloadedLoading && onProductsLoaded) {
        onProductsLoaded((preloadedProducts || []).length > 0);
      }
      return;
    }

    let cancelled = false;
    const fetchProducts = async () => {
      try {
        const data = await cachedJson(
          `/api/products?category=${categorySlug}&available=true&limit=${limit}`
        );
        if (cancelled) return;
        if (data.success) {
          const productList = data.products.slice(0, limit);
          setFetchedProducts(productList);
          if (onProductsLoaded) {
            onProductsLoaded(productList.length > 0);
          }
        } else if (onProductsLoaded) {
          onProductsLoaded(false);
        }
      } catch (error) {
        console.error('Error:', error);
        if (!cancelled && onProductsLoaded) {
          onProductsLoaded(false);
        }
      } finally {
        if (!cancelled) setFetchLoading(false);
      }
    };

    fetchProducts();
    return () => {
      cancelled = true;
    };
  }, [isControlled, preloadedLoading, preloadedProducts, categorySlug, limit, onProductsLoaded]);

  if (loading) {
    return (
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 md:gap-6 lg:grid-cols-3 xl:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="card h-32 animate-pulse bg-gray-200 rounded-lg md:h-80"></div>
        ))}
      </div>
    );
  }

  if (products.length === 0) {
    return null;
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
