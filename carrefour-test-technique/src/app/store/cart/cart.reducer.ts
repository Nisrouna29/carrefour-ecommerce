import { createReducer, on } from '@ngrx/store';
import { CartItem } from '../../models/cart-item.model';
import * as CartActions from './cart.actions';

export interface CartState {
  items: CartItem[];
  pendingRequests: { [requestId: string]: { action: string; data: any } };
  lastSyncTime: number | null;
  isSyncing: boolean;
  error: string | null;
}

function getCartFromLocalStorage(): CartState {
  const data = localStorage.getItem('cart');
  return data ? JSON.parse(data) : {
    items: [],
    pendingRequests: {},
    lastSyncTime: null,
    isSyncing: false,
    error: null
  };
}

function saveCartToLocalStorage(state: CartState): CartState {
  localStorage.setItem('cart', JSON.stringify(state));
  return state;
}

export const initialState: CartState = getCartFromLocalStorage();

export const cartReducer = createReducer(
  initialState,

  // Pending actions - no optimistic updates
  on(CartActions.addToCartPending, (state, { product, requestId }) => {
    console.log('[Cart Reducer] Add to cart pending:', { productId: product.id, requestId });
    
    // Just mark as pending - don't add the product yet
    const newState = {
      ...state,
      pendingRequests: {
        ...state.pendingRequests,
        [requestId]: { action: 'add', data: { product, previousQuantity: 0 } }
      },
      error: null
    };
    console.log('[Cart Reducer] New state after pending add:', newState);
    return saveCartToLocalStorage(newState);
  }),

  on(CartActions.removeFromCartPending, (state, { productId, requestId }) => {
    console.log('[Cart Reducer] Remove pending:', { productId, requestId });

    // Just mark as pending - don't remove the item yet
    const newState = {
      ...state,
      pendingRequests: {
        ...state.pendingRequests,
        [requestId]: { action: 'remove', data: { productId } }
      },
      error: null
    };
    console.log('[Cart Reducer] New state after pending remove:', newState);
    return saveCartToLocalStorage(newState);
  }),

  on(CartActions.updateQuantityPending, (state, { productId, quantity, previousQuantity, requestId }) => {
    console.log('[Cart Reducer] Update quantity pending:', { productId, quantity, previousQuantity, requestId });

    // Just mark as pending - don't update the quantity yet
    const newState = {
      ...state,
      pendingRequests: {
        ...state.pendingRequests,
        [requestId]: { action: 'update', data: { productId, quantity, previousQuantity } }
      },
      error: null
    };
    console.log('[Cart Reducer] New state after pending update:', newState);
    return saveCartToLocalStorage(newState);
  }),

  // Success actions - remove pending request and apply changes
  on(CartActions.addToCartSuccess, (state, { product, requestId }) => {
    console.log('[Cart Reducer] Add to cart success:', { productId: product.id, requestId });
    
    const { [requestId]: removed, ...remainingRequests } = state.pendingRequests;
    // Now actually add the product to the cart
    const existingItem = state.items.find(item => item.product.id === product.id);
    let newItems: CartItem[];

    if (existingItem) {
      newItems = state.items.map(item =>
        item.product.id === product.id
          ? { ...item, quantity: item.quantity + 1 }
          : item
      );
    } else {
      newItems = [...state.items, { product, quantity: 1 }];
    }
    
    const newState = {
      ...state,
      items: newItems,
      pendingRequests: remainingRequests,
      lastSyncTime: Date.now()
    };
    console.log('[Cart Reducer] New state after successful add:', newState);
    return saveCartToLocalStorage(newState);
  }),

  on(CartActions.removeFromCartSuccess, (state, { productId, requestId }) => {
    console.log('[Cart Reducer] Remove success:', { productId, requestId });

    const { [requestId]: removed, ...remainingRequests } = state.pendingRequests;
    // Now actually remove the item from the cart
    const newState = {
      ...state,
      items: state.items.filter(item => item.product.id !== productId),
      pendingRequests: remainingRequests,
      lastSyncTime: Date.now()
    };
    console.log('[Cart Reducer] New state after successful remove:', newState);
    return saveCartToLocalStorage(newState);
  }),

  on(CartActions.updateQuantitySuccess, (state, { productId, quantity, requestId }) => {
    console.log('[Cart Reducer] Update quantity success:', { productId, quantity, requestId });

    const { [requestId]: removed, ...remainingRequests } = state.pendingRequests;
    // Now actually update the quantity in the cart
    let newItems: CartItem[];
    if (quantity <= 0) {
      newItems = state.items.filter(item => item.product.id !== productId);
    } else {
      newItems = state.items.map(item =>
        item.product.id === productId
          ? { ...item, quantity }
          : item
      );
    }

    const newState = {
      ...state,
      items: newItems,
      pendingRequests: remainingRequests,
      lastSyncTime: Date.now()
    };
    console.log('[Cart Reducer] New state after successful update:', newState);
    return saveCartToLocalStorage(newState);
  }),

  // Failure actions - clear pending state and show error
  on(CartActions.addToCartFailure, (state, { product, requestId, error }) => {
    const pendingRequest = state.pendingRequests[requestId];
    console.log('[Cart Reducer] Add to cart failure:', { productId: product.id, requestId, error });
    
    if (pendingRequest?.action === 'add') {
      // Product was never added, so just clear the pending state and show error
      const { [requestId]: removed, ...remainingRequests } = state.pendingRequests;
      console.log('[Cart Reducer] Product not added to cart, clearing pending state');
      return {
        ...state,
        pendingRequests: remainingRequests,
        error: `Failed to add ${product.title} to cart: ${error}`
      };
    }
    return state;
  }),

  on(CartActions.removeFromCartFailure, (state, { productId, requestId, error }) => {
    const pendingRequest = state.pendingRequests[requestId];
    console.log('[Cart Reducer] Remove failure:', { productId, requestId, pendingRequest, error });

    if (pendingRequest?.action === 'remove') {
      // Item was never removed, so just clear the pending state and show error
      const { [requestId]: removed, ...remainingRequests } = state.pendingRequests;
      const item = state.items.find(item => item.product.id === productId);
      console.log('[Cart Reducer] Item stays in cart, clearing pending state');
      return {
        ...state,
        pendingRequests: remainingRequests,
        error: item ? `Failed to remove ${item.product.title}: ${error}` : `Failed to remove item: ${error}`
      };
    }
    console.log('[Cart Reducer] No pending request found for remove failure');
    return state;
  }),

  on(CartActions.updateQuantityFailure, (state, { productId, previousQuantity, requestId, error }) => {
    const pendingRequest = state.pendingRequests[requestId];
    console.log('[Cart Reducer] Update quantity failure:', { productId, previousQuantity, requestId, error });

    if (pendingRequest?.action === 'update') {
      // Quantity was never changed, so just clear the pending state and show error
      const { [requestId]: removed, ...remainingRequests } = state.pendingRequests;
      const item = state.items.find(item => item.product.id === productId);
      console.log('[Cart Reducer] Quantity stays the same, clearing pending state');
      return {
        ...state,
        pendingRequests: remainingRequests,
        error: item ? `Failed to update quantity for ${item.product.title}: ${error}` : `Failed to update quantity: ${error}`
      };
    }
    return state;
  }),

  // Legacy actions (kept for backward compatibility)
  on(CartActions.addToCart, (state, { product }) => {
    const existingItem = state.items.find(item => item.product.id === product.id);

    let newState: CartState;
    if (existingItem) {
      newState = {
        ...state,
        items: state.items.map(item =>
          item.product.id === product.id
            ? { ...item, quantity: item.quantity + 1 }
            : item
        )
      };
    } else {
      newState = {
        ...state,
        items: [...state.items, { product, quantity: 1 }]
      };
    }
    return saveCartToLocalStorage(newState);
  }),

  on(CartActions.removeFromCart, (state, { productId }) => {
    const newState = {
      ...state,
      items: state.items.filter(item => item.product.id !== productId)
    };
    return saveCartToLocalStorage(newState);
  }),

  on(CartActions.updateQuantity, (state, { productId, quantity }) => {
    let newState: CartState;
    if (quantity <= 0) {
      newState = {
        ...state,
        items: state.items.filter(item => item.product.id !== productId)
      };
    } else {
      newState = {
        ...state,
        items: state.items.map(item =>
          item.product.id === productId
            ? { ...item, quantity }
            : item
        )
      };
    }
    return saveCartToLocalStorage(newState);
  }),

  on(CartActions.clearCart, () => {
    const newState = {
      items: [],
      pendingRequests: {},
      lastSyncTime: null,
      isSyncing: false,
      error: null
    };
    localStorage.setItem('cart', JSON.stringify(newState));
    return newState;
  }),

  on(CartActions.clearCartError, (state) => {
    return {
      ...state,
      error: null
    };
  }),

  // Cart sync actions
  on(CartActions.syncCartWithServer, (state) => ({
    ...state,
    isSyncing: true,
    error: null
  })),

  on(CartActions.syncCartSuccess, (state) => ({
    ...state,
    isSyncing: false,
    lastSyncTime: Date.now(),
    error: null
  })),

  on(CartActions.syncCartFailure, (state, { error }) => ({
    ...state,
    isSyncing: false,
    error: error
  })),

  // Cart persistence actions
  on(CartActions.loadCartFromStorage, (state) => {
    // The cart is already loaded from localStorage in the initial state
    // This action can be used to trigger a reload if needed
    return state;
  })
);
