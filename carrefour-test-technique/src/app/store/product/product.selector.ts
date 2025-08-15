import { createFeatureSelector, createSelector } from '@ngrx/store';
import { ProductState } from './product.reducer';

export const selectProductState = createFeatureSelector<ProductState>('products');

// Basic selectors
export const selectAllProducts = createSelector(
  selectProductState,
  (state: ProductState) => state.products
);

export const selectFilteredProducts = createSelector(
  selectProductState,
  (state: ProductState) => state.filteredProducts
);

export const selectProductsLoading = createSelector(
  selectProductState,
  (state: ProductState) => state.loading
);

export const selectCategoryLoading = createSelector(
  selectProductState,
  (state: ProductState) => state.categoryLoading
);

export const selectSearchLoading = createSelector(
  selectProductState,
  (state: ProductState) => state.searchLoading
);

export const selectProductsError = createSelector(
  selectProductState,
  (state: ProductState) => state.error
);

export const selectCurrentCategory = createSelector(
  selectProductState,
  (state: ProductState) => state.currentCategory
);

export const selectSearchQuery = createSelector(
  selectProductState,
  (state: ProductState) => state.searchQuery
);

export const selectLastUpdated = createSelector(
  selectProductState,
  (state: ProductState) => state.lastUpdated
);

// Computed selectors with memoization
export const selectProductsCount = createSelector(
  selectAllProducts,
  (products) => products.length
);

export const selectFilteredProductsCount = createSelector(
  selectFilteredProducts,
  (products) => products.length
);

export const selectIsAnyLoading = createSelector(
  selectProductsLoading,
  selectCategoryLoading,
  selectSearchLoading,
  (loading, categoryLoading, searchLoading) => loading || categoryLoading || searchLoading
);

// Performance-optimized selectors
export const selectProductsByCategory = createSelector(
  selectAllProducts,
  selectCurrentCategory,
  (products, category) => {
    if (!category) return products;
    return products.filter(product => product.category === category);
  }
);

export const selectProductsByPriceRange = createSelector(
  selectFilteredProducts,
  (products) => {
    const priceRanges = {
      low: products.filter(p => p.price < 25),
      medium: products.filter(p => p.price >= 25 && p.price < 100),
      high: products.filter(p => p.price >= 100)
    };
    return priceRanges;
  }
);

export const selectTopRatedProducts = createSelector(
  selectAllProducts,
  (products) => {
    return [...products]
      .sort((a, b) => b.rating.rate - a.rating.rate)
      .slice(0, 10);
  }
);

export const selectProductsByRating = createSelector(
  selectFilteredProducts,
  (products) => {
    const ratingGroups = {
      excellent: products.filter(p => p.rating.rate >= 4.5),
      good: products.filter(p => p.rating.rate >= 4.0 && p.rating.rate < 4.5),
      average: products.filter(p => p.rating.rate >= 3.0 && p.rating.rate < 4.0),
      poor: products.filter(p => p.rating.rate < 3.0)
    };
    return ratingGroups;
  }
);

// Performance metrics selector
export const selectPerformanceMetrics = createSelector(
  selectLastUpdated,
  selectProductsCount,
  selectFilteredProductsCount,
  (lastUpdated, totalCount, filteredCount) => ({
    lastUpdated,
    totalCount,
    filteredCount,
    cacheAge: lastUpdated ? Date.now() - lastUpdated : null
  })
);
