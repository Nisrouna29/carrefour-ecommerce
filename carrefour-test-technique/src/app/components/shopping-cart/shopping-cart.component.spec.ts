import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideMockStore, MockStore } from '@ngrx/store/testing';
import * as CartActions from '../../store/cart/cart.actions';
import { selectCartItems, selectCartTotal } from '../../store/cart/cart.selector';

import { ShoppingCartComponent } from './shopping-cart.component';

describe('ShoppingCartComponent', () => {
  let component: ShoppingCartComponent;
  let fixture: ComponentFixture<ShoppingCartComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ShoppingCartComponent],
      providers: [provideMockStore()]
    })
    .compileComponents();

    const store = TestBed.inject(MockStore);
    store.overrideSelector(selectCartItems, []);
    store.overrideSelector(selectCartTotal, 0);

    fixture = TestBed.createComponent(ShoppingCartComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should dispatch updateQuantity action when updateQuantity is called', () => {
    const store = TestBed.inject(MockStore);
    spyOn(store, 'dispatch');
    component.updateQuantity(1, 5);
    expect(store.dispatch).toHaveBeenCalledWith(CartActions.updateQuantity({ productId: 1, quantity: 5 }));
  });

  it('should dispatch removeFromCart action when removeFromCart is called', () => {
    const store = TestBed.inject(MockStore);
    spyOn(store, 'dispatch');
    component.removeFromCart(2);
    expect(store.dispatch).toHaveBeenCalledWith(CartActions.removeFromCart({ productId: 2 }));
  });

  it('should dispatch clearCart action when clearCart is called', () => {
    const store = TestBed.inject(MockStore);
    spyOn(store, 'dispatch');
    component.clearCart();
    expect(store.dispatch).toHaveBeenCalledWith(CartActions.clearCart());
  });
});

