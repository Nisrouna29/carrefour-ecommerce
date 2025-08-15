import { Injectable, inject } from '@angular/core';
import { Store } from '@ngrx/store';
import { Observable, of, throwError, timer, Subject } from 'rxjs';
import { switchMap, catchError } from 'rxjs/operators';
import { AppState } from '../store/app.state';
import * as CartActions from '../store/cart/cart.actions';
import { CartItem } from '../models/cart-item.model';

export interface CartMessage {
  type: 'success' | 'info' | 'warning' | 'error';
  message: string;
  timestamp: number;
  productId?: number;
}

@Injectable({
  providedIn: 'root'
})
export class CartService {
  private store = inject(Store<AppState>);

  // Message system for cart notifications
  private messageSubject = new Subject<CartMessage>();
  public messages$ = this.messageSubject.asObservable();

  /**
   * Add product to cart (no optimistic update - wait for server confirmation)
   */
    addToCartOptimistic(product: any): Observable<boolean> {
    const requestId = this.generateRequestId();

    // Don't add immediately - just mark as pending add
    this.store.dispatch(CartActions.addToCartPending({ product, requestId }));

    // Simulate API call with realistic delay and potential failure
    return this.simulateApiCall('add', { product }).pipe(
      switchMap(() => {
        // Only add to cart after successful server response
        this.store.dispatch(CartActions.addToCartSuccess({ product, requestId }));

        // Emit success message
        console.log('[CartService] Emitting add success message for product:', product.id);
        this.messageSubject.next({
          type: 'success',
          message: `"${product.title}" added to cart! 🛒`,
          timestamp: Date.now(),
          productId: product.id
        });

        return of(true);
      }),
      catchError(error => {
        console.log('[Cart Service] Add failed, clearing pending state:', { productId: product.id, requestId, error: error.message });
        // On error, just clear the pending state - product is not added to cart
        this.store.dispatch(CartActions.addToCartFailure({
          product,
          requestId,
          error: error.message
        }));



        return throwError(() => error);
      })
    );
  }

  /**
   * Remove product from cart (no optimistic update - wait for server confirmation)
   */
  removeFromCartOptimistic(productId: number): Observable<boolean> {
    const requestId = this.generateRequestId();

    // Don't remove immediately - just mark as pending removal
    this.store.dispatch(CartActions.removeFromCartPending({ productId, requestId }));

    // Simulate API call with realistic delay and potential failure
    return this.simulateApiCall('remove', { productId }).pipe(
      switchMap(() => {
        // Only remove from cart after successful server response
        this.store.dispatch(CartActions.removeFromCartSuccess({ productId, requestId }));

        // Emit success message
        this.messageSubject.next({
          type: 'info',
          message: 'Product removed from cart',
          timestamp: Date.now(),
          productId: productId
        });

        return of(true);
      }),
      catchError(error => {
        console.log('[Cart Service] Remove failed, clearing pending state:', { productId, requestId, error: error.message });
        // On error, just clear the pending state - item stays in cart
        this.store.dispatch(CartActions.removeFromCartFailure({
          productId,
          requestId,
          error: error.message
        }));



        return throwError(() => error);
      })
    );
  }

  /**
   * Update product quantity (no optimistic update - wait for server confirmation)
   */
  updateQuantityOptimistic(productId: number, quantity: number, previousQuantity: number): Observable<boolean> {
    const requestId = this.generateRequestId();

    // Don't update immediately - just mark as pending update
    this.store.dispatch(CartActions.updateQuantityPending({
      productId,
      quantity,
      previousQuantity,
      requestId
    }));

    // Simulate API call with realistic delay and potential failure
    return this.simulateApiCall('update', { productId, quantity }).pipe(
      switchMap(() => {
        // Only update quantity after successful server response
        this.store.dispatch(CartActions.updateQuantitySuccess({ productId, quantity, requestId }));

        // Emit success message
        this.messageSubject.next({
          type: 'success',
          message: `Quantity updated to ${quantity}`,
          timestamp: Date.now(),
          productId: productId
        });

        return of(true);
      }),
      catchError(error => {
        console.log('[Cart Service] Update failed, clearing pending state:', { productId, requestId, error: error.message });
        // On error, just clear the pending state - quantity stays the same
        this.store.dispatch(CartActions.updateQuantityFailure({
          productId,
          quantity,
          previousQuantity,
          requestId,
          error: error.message
        }));



        return throwError(() => error);
      })
    );
  }

  /**
   * Legacy methods for backward compatibility
   */
  addToCart(product: any): void {
    this.store.dispatch(CartActions.addToCart({ product }));
  }

  removeFromCart(productId: number): void {
    this.store.dispatch(CartActions.removeFromCart({ productId }));
  }

  updateQuantity(productId: number, quantity: number): void {
    this.store.dispatch(CartActions.updateQuantity({ productId, quantity }));
  }

  clearCart(): void {
    this.store.dispatch(CartActions.clearCart());
  }


  /**
   * Cart sync methods
   */
  syncCartWithServer(): Observable<boolean> {
    this.store.dispatch(CartActions.syncCartWithServer());

    // Simulate API sync with realistic delay and potential failure
    return this.simulateApiCall('sync', {}).pipe(
      switchMap(() => {
        this.store.dispatch(CartActions.syncCartSuccess());
        return of(true);
      }),
      catchError(error => {
        this.store.dispatch(CartActions.syncCartFailure({ error: error.message }));
        return throwError(() => error);
      })
    );
  }

  /**
   * Simulate realistic API calls
   */
  private simulateApiCall(action: string, data: any): Observable<any> {
    // Simulate network delay (200-800ms)
    const delay = Math.random() * 600 + 200;

    // Simulate different failure scenarios based on action
    const failureRate = this.getFailureRate(action);
    const shouldFail = Math.random() < failureRate;

    // Simulate different types of failures
    const failureType = this.getFailureType(action);

    if (shouldFail) {
      return timer(delay).pipe(
        switchMap(() => throwError(() => new Error(this.getFailureMessage(failureType, action))))
      );
    }

    // Simulate successful API response
    return timer(delay).pipe(
      switchMap(() => of({
        success: true,
        data,
        timestamp: new Date().toISOString(),
        requestId: this.generateRequestId()
      }))
    );
  }

  /**
   * Get failure rate based on action type
   */
  private getFailureRate(action: string): number {
    switch (action) {
      case 'add': return 0.05;      // 5% failure rate for adding
      case 'remove': return 0.03;   // 3% failure rate for removing
      case 'update': return 0.02;   // 2% failure rate for updating
      case 'sync': return 0.10;     // 10% failure rate for syncing
      default: return 0.05;         // 5% default failure rate
    }
  }

  /**
   * Get failure type based on action
   */
  private getFailureType(action: string): string {
    const failureTypes = ['network', 'server', 'validation', 'timeout'];
    const weights = [0.4, 0.3, 0.2, 0.1]; // Network errors are more common

    const random = Math.random();
    let cumulative = 0;

    for (let i = 0; i < weights.length; i++) {
      cumulative += weights[i];
      if (random <= cumulative) {
        return failureTypes[i];
      }
    }

    return 'network';
  }

  /**
   * Get realistic failure messages
   */
  private getFailureMessage(failureType: string, action: string): string {
    const actionText = action.charAt(0).toUpperCase() + action.slice(1);

    switch (failureType) {
      case 'network':
        return `Network error: Failed to ${action} item. Please check your connection.`;
      case 'server':
        return `Server error: Unable to ${action} item. Please try again later.`;
      case 'validation':
        return `Validation error: Invalid data for ${action} operation.`;
      case 'timeout':
        return `Request timeout: ${actionText} operation took too long. Please try again.`;
      default:
        return `Failed to ${action} item. Please try again.`;
    }
  }

  /**
   * Utility methods
   */
  private generateRequestId(): string {
    // Simple unique ID generation
    return Date.now().toString(36) + Math.random().toString(36).substr(2);
  }

  /**
   * Get cart statistics
   */
  getCartStats(): Observable<{
    itemCount: number;
    totalValue: number;
    uniqueItems: number;
  }> {
    return new Observable(observer => {
      // This would typically come from the store selectors
      observer.next({
        itemCount: 0,
        totalValue: 0,
        uniqueItems: 0
      });
      observer.complete();
    });
  }
}
