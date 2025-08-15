
import * as CategoryActions from './category.actions';
import { createReducer, on } from '@ngrx/store';

export interface CategoryState {
  categories: string[];
  loading: boolean;
  error: string | null;
}

export const initialState: CategoryState = {
  categories: [],
  loading: false,
  error: null
};

export const categoryReducer = createReducer(
  initialState,
  on(CategoryActions.loadCategories, state => ({
    ...state,
    loading: true,
    error: null
  })),
  on(CategoryActions.loadCategoriesSuccess, (state, { categories }) => ({
    ...state,
    categories,
    loading: false,
    error: null
  })),
  on(CategoryActions.loadCategoriesFailure, (state, { error }) => ({
    ...state,
    loading: false,
    error
  }))
);
