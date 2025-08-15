import { inject } from '@angular/core';
import { Store } from '@ngrx/store';
import { AppState } from './store/app.state';
import * as CartActions from './store/cart/cart.actions';

export function cartInitializer() {
  const store = inject(Store<AppState>);
  return () => {
    // Load cart from localStorage when app starts
    store.dispatch(CartActions.loadCartFromStorage());
  };
}
