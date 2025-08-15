import { createAction, props } from '@ngrx/store';
import { Product } from '../../models/product.model';

// Optimistic actions


export const addToCartPending = createAction(
  '[Cart] Add to Cart Pending',
  props<{ product: Product; requestId: string }>()
);



export const removeFromCartPending = createAction(
  '[Cart] Remove from Cart Pending',
  props<{ productId: number; requestId: string }>()
);





export const updateQuantityPending = createAction(
  '[Cart] Update Quantity Pending',
  props<{ productId: number; quantity: number; previousQuantity: number; requestId: string }>()
);

// Success actions
export const addToCartSuccess = createAction(
  '[Cart] Add to Cart Success',
  props<{ product: Product; requestId: string }>()
);

export const removeFromCartSuccess = createAction(
  '[Cart] Remove from Cart Success',
  props<{ productId: number; requestId: string }>()
);

export const updateQuantitySuccess = createAction(
  '[Cart] Update Quantity Success',
  props<{ productId: number; quantity: number; requestId: string }>()
);

// Failure actions (for rollback)
export const addToCartFailure = createAction(
  '[Cart] Add to Cart Failure',
  props<{ product: Product; requestId: string; error: string }>()
);

export const removeFromCartFailure = createAction(
  '[Cart] Remove from Cart Failure',
  props<{ productId: number; requestId: string; error: string }>()
);



export const updateQuantityFailure = createAction(
  '[Cart] Update Quantity Failure',
  props<{ productId: number; quantity: number; previousQuantity: number; requestId: string; error: string }>()
);

// Legacy actions (kept for backward compatibility)
export const addToCart = createAction(
  '[Cart] Add to Cart',
  props<{ product: Product }>()
);

export const removeFromCart = createAction(
  '[Cart] Remove from Cart',
  props<{ productId: number }>()
);

export const updateQuantity = createAction(
  '[Cart] Update Quantity',
  props<{ productId: number; quantity: number }>()
);

export const clearCart = createAction('[Cart] Clear Cart');

export const clearCartError = createAction('[Cart] Clear Cart Error');

// Cart persistence actions
export const loadCartFromStorage = createAction('[Cart] Load Cart From Storage');

// Cart sync actions
export const syncCartWithServer = createAction('[Cart] Sync Cart With Server');
export const syncCartSuccess = createAction('[Cart] Sync Cart Success');
export const syncCartFailure = createAction('[Cart] Sync Cart Failure', props<{ error: string }>());
