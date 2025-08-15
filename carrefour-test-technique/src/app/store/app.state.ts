import { ProductState } from './product/product.reducer';
import { CartState } from './cart/cart.reducer';
import { CategoryState } from './category/category.reducer';

export interface AppState {
  products: ProductState;
  categories: CategoryState;
  cart: CartState;
}
