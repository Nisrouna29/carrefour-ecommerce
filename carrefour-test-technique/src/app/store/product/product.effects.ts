import { Injectable, inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { of } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';
import { ProductService } from '../../services/product.service';
import * as ProductActions from './product.actions';

@Injectable({
  providedIn: 'root'
})
export class ProductEffects {
  private actions$ = inject(Actions);
  private productService = inject(ProductService);

  /**
   * Load products
   */
  loadProducts$ = createEffect(() =>
    this.actions$.pipe(
      ofType(ProductActions.loadProducts),
      switchMap(() => {
        return this.productService.getProducts().pipe(
          map(response => ProductActions.loadProductsSuccess({ products: response.products })),
          catchError(error => {
            console.error('Failed to load products:', error);
            return of(ProductActions.loadProductsFailure({ error: error.message }));
          })
        );
      })
    )
  );

  /**
   * Search products using getProducts with search parameter
   */
  searchProducts$ = createEffect(() =>
    this.actions$.pipe(
      ofType(ProductActions.searchProducts),
      switchMap(({ query }) => {
        // Always pass the search parameter to getProducts, even if empty
        return this.productService.getProducts({ search: query }).pipe(
          map(response => ProductActions.searchProductsSuccess({ products: response.products, query })),
          catchError(error => {
            console.error(`Search failed for "${query}":`, error);
            return of(ProductActions.searchProductsFailure({ error: error.message, query }));
          })
        );
      })
    )
  );
}
