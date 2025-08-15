import { createReducer, on } from '@ngrx/store';
import { Product } from '../../models/product.model';
import * as ProductActions from './product.actions';

export interface ProductState {
  products: Product[];
  filteredProducts: Product[];
  currentCategory: string | null;
  searchQuery: string | null;
  loading: boolean;
  categoryLoading: boolean;
  searchLoading: boolean;
  error: string | null;
  lastUpdated: number | null;
}

export const initialState: ProductState = {
  products: [],
  filteredProducts: [],
  currentCategory: null,
  searchQuery: null,
  loading: false,
  categoryLoading: false,
  searchLoading: false,
  error: null,
  lastUpdated: null
};

export const productReducer = createReducer(
  initialState,

  // Load all products
  on(ProductActions.loadProducts, state => ({
    ...state,
    loading: true,
    error: null
  })),
  on(ProductActions.loadProductsSuccess, (state, { products }) => ({
    ...state,
    products,
    filteredProducts: products,
    loading: false,
    error: null,
    lastUpdated: Date.now()
  })),
  on(ProductActions.loadProductsFailure, (state, { error }) => ({
    ...state,
    loading: false,
    error
  })),

  // Search products
  on(ProductActions.searchProducts, (state, { query }) => ({
    ...state,
    searchLoading: true,
    searchQuery: query,
    error: null
  })),
  on(ProductActions.searchProductsSuccess, (state, { products, query }) => ({
    ...state,
    filteredProducts: products,
    searchQuery: query,
    searchLoading: false,
    error: null,
    lastUpdated: Date.now()
  })),
  on(ProductActions.searchProductsFailure, (state, { error, query }) => ({
    ...state,
    searchLoading: false,
    error,
    searchQuery: query
  }))
);
