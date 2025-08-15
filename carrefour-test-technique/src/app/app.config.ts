import { ApplicationConfig, provideZonelessChangeDetection } from '@angular/core';

import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { provideStore } from '@ngrx/store';
import { productReducer } from './store/product/product.reducer';
import { categoryReducer } from './store/category/category.reducer';
import { cartReducer } from './store/cart/cart.reducer';
import { ProductEffects } from './store/product/product.effects';
import { CategoryEffects } from './store/category/category.effects';
import { provideEffects } from '@ngrx/effects';
import { provideStoreDevtools } from '@ngrx/store-devtools';
import { provideServiceWorker } from '@angular/service-worker';
import { cachingInterceptor } from './interceptors/caching.interceptor';
import { cartInitializer } from './app.initializer';

export const appConfig: ApplicationConfig = {
  providers: [
    provideZonelessChangeDetection(),
    provideHttpClient(
      withInterceptors([cachingInterceptor])
    ),
    provideRouter([]), // Add empty routes for now
    provideStore({
      products: productReducer,
      categories: categoryReducer,
      cart: cartReducer
    }),
    provideEffects([ProductEffects, CategoryEffects]),
    provideStoreDevtools({
      maxAge: 25,
      logOnly: false
    }),
    provideServiceWorker('ngsw-worker.js'), // Enable service worker for offline caching
    {
      provide: 'APP_INITIALIZER',
      useFactory: cartInitializer,
      multi: true
    }
  ]
};
