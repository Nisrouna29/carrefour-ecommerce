import { createFeatureSelector, createSelector } from '@ngrx/store';
import { CartState } from './cart.reducer';

export const selectCartState = createFeatureSelector<CartState>('cart');

export const selectCartItems = createSelector(
  selectCartState,
  (state: CartState) => state.items
);

export const selectCartTotal = createSelector(
  selectCartItems,
  (items) => items.reduce((total, item) => total + (item.product.price * item.quantity), 0)
);

export const selectCartItemCount = createSelector(
  selectCartItems,
  (items) => items.reduce((count, item) => count + item.quantity, 0)
);

export const selectCartItemById = (productId: number) => createSelector(
  selectCartItems,
  (items) => items.find(item => item.product.id === productId)
);

export const selectCartPendingRequests = createSelector(
  selectCartState,
  (state: CartState) => state.pendingRequests
);

export const selectCartIsSyncing = createSelector(
  selectCartState,
  (state: CartState) => state.isSyncing
);

export const selectCartLastSyncTime = createSelector(
  selectCartState,
  (state: CartState) => state.lastSyncTime
);

export const selectCartError = createSelector(
  selectCartState,
  (state: CartState) => state.error
);

export const selectCartHasPendingRequests = createSelector(
  selectCartPendingRequests,
  (pendingRequests) => Object.keys(pendingRequests).length > 0
);

export const selectCartPendingRequestCount = createSelector(
  selectCartPendingRequests,
  (pendingRequests) => Object.keys(pendingRequests).length
);

export const selectCartOptimisticItems = createSelector(
  selectCartItems,
  selectCartPendingRequests,
  (items, pendingRequests) => {
    // Return items with optimistic updates applied
    return items.map(item => {
      const pendingRequest = Object.values(pendingRequests).find(
        (req: any) => req.data?.productId === item.product.id || req.data?.product?.id === item.product.id
      );

      if (pendingRequest) {
        return {
          ...item,
          isPending: true,
          pendingAction: pendingRequest.action
        };
      }
      return item;
    });
  }
);

export const selectCartAddingProduct = createSelector(
  selectCartPendingRequests,
  (pendingRequests) => {
    const addRequest = Object.values(pendingRequests).find(
      (req: any) => req.action === 'add'
    );
    return addRequest ? addRequest.data?.product : null;
  }
);
