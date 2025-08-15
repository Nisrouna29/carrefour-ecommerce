import { Component, Input, inject, ChangeDetectionStrategy, ElementRef, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Product } from '../../models/product.model';
import { Store } from '@ngrx/store';
import { AppState } from '../../store/app.state';
import * as CartActions from '../../store/cart/cart.actions';
import { CartService } from '../../services/cart.service';
import { SnackbarService } from '../../services/snackbar.service';
import { signal } from '@angular/core';

@Component({
  selector: 'app-product-card',
  imports: [CommonModule],
  standalone: true,
  templateUrl: './product-card.component.html',
  styleUrl: './product-card.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ProductCardComponent {
  @Input() product!: Product;
  @ViewChild('dialogContainer') dialogContainer!: ElementRef<HTMLElement>;

  store = inject(Store<AppState>);
  cartService = inject(CartService);
  snackbarService = inject(SnackbarService);
  displayDialog = signal(false);

  constructor() { }

  closeDialog(): void {
    this.displayDialog.set(false);
  }

  onBackdropClick(): void {
    this.closeDialog();
  }

  openDialog(): void {
    this.displayDialog.set(true);
  }

  addToCart() {
    // Clear any previous cart errors before attempting to add
    this.store.dispatch(CartActions.clearCartError());

    // Use the cart service for optimistic updates
    this.cartService.addToCartOptimistic(this.product).subscribe({
      next: () => {
        console.log('Product added to cart successfully');
      },
      error: (error) => {
        console.error('Failed to add product to cart:', error);
        // Error messages are now shown in the cart, no need for snackbar
      }
    });
  }
}
