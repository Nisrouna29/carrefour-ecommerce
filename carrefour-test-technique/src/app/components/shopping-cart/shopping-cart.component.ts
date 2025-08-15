import { Component, inject, computed, ChangeDetectionStrategy, OnInit, signal, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { AppState } from '../../store/app.state';
import { Store } from '@ngrx/store';
import { toSignal } from '@angular/core/rxjs-interop';
import { selectCartItems, selectCartTotal, selectCartPendingRequests, selectCartError, selectCartIsSyncing, selectCartAddingProduct } from '../../store/cart/cart.selector';
import { CartService, CartMessage } from '../../services/cart.service';
import { SnackbarService } from '../../services/snackbar.service';
import * as CartActions from '../../store/cart/cart.actions';
import { finalize, Subscription } from 'rxjs';

@Component({
  selector: 'app-shopping-cart',
  imports: [CommonModule],
  standalone: true,
  templateUrl: './shopping-cart.component.html',
  styleUrl: './shopping-cart.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ShoppingCartComponent implements OnInit, OnDestroy {
  private store = inject(Store<AppState>);
  private cartService = inject(CartService);
  private snackbarService = inject(SnackbarService);

  // Store signals
  cartItems = toSignal(this.store.select(selectCartItems), { initialValue: [] });
  total = toSignal(this.store.select(selectCartTotal), { initialValue: 0 });
  pendingRequests = toSignal(this.store.select(selectCartPendingRequests), { initialValue: {} });
  cartError = toSignal(this.store.select(selectCartError), { initialValue: null });
  isSyncing = toSignal(this.store.select(selectCartIsSyncing), { initialValue: false });
  addingProduct = toSignal(this.store.select(selectCartAddingProduct), { initialValue: null });

  // Auto-clear adding product state after timeout
  private addingProductTimeout?: number;

  // Track clicked actions per item with signal for change detection
  private clickedActions = signal<Map<number, { action: string; timestamp: number }>>(new Map());

  // Cart messages system
  cartMessages = signal<CartMessage[]>([]);
  private messageSubscription?: Subscription;

  // Computed properties
  discountApplied = computed(() => this.total() > 100);
  discountAmount = computed(() =>
    this.discountApplied() ? this.total() * 0.1 : 0
  );

  finalTotal = computed(() => this.total() - this.discountAmount());

  totalItemCount = computed(() => this.cartItems().reduce((sum, item) => sum + item.quantity, 0));

  ngOnInit(): void {
    // Subscribe to cart messages (ensure only one subscription)
    if (!this.messageSubscription) {
      this.messageSubscription = this.cartService.messages$.subscribe(message => {
        console.log('[ShoppingCart] Received message from service:', message);
        this.addMessage(message);
      });
    }

    // Watch for adding product state changes and auto-clear after timeout
    this.watchAddingProductState();

    // Cart is now loaded automatically at app initialization
    // No need to manually load it here
  }

  private watchAddingProductState(): void {
    // Watch for changes in the adding product state
    const unwatch = this.store.select(selectCartAddingProduct).subscribe(product => {
      if (product) {
        // Clear any existing timeout
        if (this.addingProductTimeout) {
          clearTimeout(this.addingProductTimeout);
        }

        // Set a new timeout to clear the adding state after 5 seconds
        this.addingProductTimeout = window.setTimeout(() => {
          // Force clear the adding product state if it's still showing
          if (this.addingProduct()) {
            console.log('[ShoppingCart] Auto-clearing adding product state after timeout');
            // Dispatch an action to clear any stuck pending requests
            this.store.dispatch(CartActions.clearCartError());
          }
        }, 5000);
      } else {
        // Clear timeout if no product is being added
        if (this.addingProductTimeout) {
          clearTimeout(this.addingProductTimeout);
          this.addingProductTimeout = undefined;
        }
      }
    });
  }

  ngOnDestroy(): void {
    if (this.messageSubscription) {
      this.messageSubscription.unsubscribe();
    }
    if (this.addingProductTimeout) {
      clearTimeout(this.addingProductTimeout);
    }
  }

  // Message management methods
  private addMessage(message: CartMessage): void {
    const currentMessages = this.cartMessages();

    // Check for duplicate messages (same type, message text, and productId)
    const isDuplicate = currentMessages.some(existingMsg =>
      existingMsg.type === message.type &&
      existingMsg.message === message.message &&
      existingMsg.productId === message.productId &&
      (Date.now() - existingMsg.timestamp) < 3000 // Within last 3 seconds
    );

    // Also check for very recent messages of the same type to prevent spam
    const hasRecentMessage = currentMessages.some(existingMsg =>
      existingMsg.type === message.type &&
      existingMsg.productId === message.productId &&
      (Date.now() - existingMsg.timestamp) < 1000 // Within last 1 second
    );

    // Don't add duplicate or very recent messages
    if (isDuplicate || hasRecentMessage) {
      console.log('[ShoppingCart] Skipping duplicate message:', message);
      return;
    }

    console.log('[ShoppingCart] Adding new message:', message);
    const newMessages = [...currentMessages, message];

    // Keep only the last 5 messages
    if (newMessages.length > 5) {
      newMessages.splice(0, newMessages.length - 5);
    }

    this.cartMessages.set(newMessages);

    // Auto-remove message after 3 seconds (as requested)
    setTimeout(() => {
      this.removeMessage(message.timestamp);
    }, 3000);
  }

  removeMessage(timestamp: number): void {
    const currentMessages = this.cartMessages();
    const newMessages = currentMessages.filter(msg => msg.timestamp !== timestamp);
    this.cartMessages.set(newMessages);
  }

  clearAllMessages(): void {
    this.cartMessages.set([]);
  }

  // Optimistic update methods
  updateQuantityOptimistic(productId: number, quantity: number): void {
    const currentItem = this.cartItems().find(item => item.product.id === productId);
    if (currentItem) {
      const previousQuantity = currentItem.quantity;

      // Track the click action - create new Map instance
      const currentMap = this.clickedActions();
      const newMap = new Map(currentMap);
      newMap.set(productId, { action: 'update', timestamp: Date.now() });
      this.clickedActions.set(newMap);

      // Add a timeout to ensure pending state is cleared even if there are issues
      const timeoutId = setTimeout(() => {
        const currentMap = this.clickedActions();
        const newMap = new Map(currentMap);
        newMap.delete(productId);
        this.clickedActions.set(newMap);
      }, 5000); // 5 second fallback timeout

      this.cartService.updateQuantityOptimistic(productId, quantity, previousQuantity).pipe(finalize(() => {
        clearTimeout(timeoutId);
        // Remove the clicked action after completion - create new Map instance
        const currentMap = this.clickedActions();
        const newMap = new Map(currentMap);
        newMap.delete(productId);
        this.clickedActions.set(newMap);
      }))
        .subscribe({
          next: (result) => {
            console.log('[ShoppingCart] Update quantity successful:', { productId, quantity, result });
          },
          error: (error) => {
            console.error('[ShoppingCart] Update quantity failed:', { productId, quantity, error });
          }
        });
    }
  }

  removeFromCartOptimistic(productId: number): void {
    // Clear any previous errors when trying to remove again
    if (this.cartError()) {
      this.store.dispatch(CartActions.clearCartError());
    }

    // Track the click action - create new Map instance
    const currentMap = this.clickedActions();
    const newMap = new Map(currentMap);
    newMap.set(productId, { action: 'remove', timestamp: Date.now() });
    this.clickedActions.set(newMap);

    // Add a timeout to ensure pending state is cleared even if there are issues
    const timeoutId = setTimeout(() => {
      const currentMap = this.clickedActions();
      const newMap = new Map(currentMap);
      newMap.delete(productId);
      this.clickedActions.set(newMap);
    }, 5000); // 5 second fallback timeout

    this.cartService.removeFromCartOptimistic(productId).pipe(finalize(() => {
      clearTimeout(timeoutId);
      const currentMap = this.clickedActions();
      const newMap = new Map(currentMap);
      newMap.delete(productId);
      this.clickedActions.set(newMap);
    }))
      .subscribe({
        next: (result) => {
          console.log('[ShoppingCart] Remove from cart successful:', { productId, result });
        },
        error: (error) => {
          console.error('[ShoppingCart] Remove from cart failed:', { productId, error });
        }
      });
  }

  // Legacy methods (kept for backward compatibility)
  updateQuantity(itemId: number, newQuantity: number): void {
    if (newQuantity <= 0) {
      this.removeFromCart(itemId);
      return;
    }

    this.store.dispatch(CartActions.updateQuantity({ productId: itemId, quantity: newQuantity }));
  }

  removeFromCart(productId: number): void {
    this.store.dispatch(CartActions.removeFromCart({ productId }));
  }

  clearCart(): void {
    this.store.dispatch(CartActions.clearCart());
  }

  clearCartError(): void {
    this.store.dispatch(CartActions.clearCartError());
  }

  // Cart sync methods
  syncCart(): void {
    this.cartService.syncCartWithServer()
      .subscribe({
        next: () => console.log('Cart synced successfully'),
        error: (error) => console.error('Failed to sync cart:', error)
      });
  }

  syncCartWithServer(): void {
    const cartItems = this.cartItems();
    if (cartItems.length === 0) return;

    // Simulate syncing with server
    this.store.dispatch(CartActions.syncCartWithServer());
  }

  // Utility methods
  getItemPendingStatus(productId: number): { isPending: boolean; action: string } {
    const clickedAction = this.clickedActions().get(productId);

    if (clickedAction) {
      return { isPending: true, action: clickedAction.action };
    }

    return { isPending: false, action: '' };
  }

  getPendingActionText(action: string): string {
    switch (action) {
      case 'add': return 'Adding...';
      case 'remove': return 'Removing...';
      case 'update': return 'Updating...';
      default: return 'Processing...';
    }
  }

  getItemErrorStatus(productId: number): { hasError: boolean; action: string; errorMessage: string } {
    // Check if there's a global cart error
    const globalError = this.cartError();

    if (globalError) {
      return {
        hasError: true,
        action: 'unknown',
        errorMessage: globalError
      };
    }

    return { hasError: false, action: '', errorMessage: '' };
  }

  // Global status methods for top-level display
  hasAnyPendingActions(): boolean {
    return this.clickedActions().size > 0;
  }

  hasAnyErrors(): boolean {
    return this.cartError() !== null;
  }

  getGlobalPendingText(): string {
    const actions = Array.from(this.clickedActions().values());
    if (actions.length === 0) return '';

    if (actions.length === 1) {
      return this.getPendingActionText(actions[0].action);
    }

    return 'Processing cart changes...';
  }

  getGlobalErrorText(): string {
    return this.cartError() || 'An error occurred while processing your request';
  }


  getItemDescription(item: any, index: number): string {
    return `Item ${index + 1}: ${item.product.title}, quantity: ${item.quantity}, price: ${item.product.price} dollars each.`;
  }


}
