import { Component, OnInit, inject, signal, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HeaderComponent } from './components/header/header.component';
import { ProductListComponent } from './components/product-list/product-list.component';
import { ShoppingCartComponent } from './components/shopping-cart/shopping-cart.component';
import { SnackbarComponent } from './components/snackbar/snackbar.component';
import { IndexedDBService } from './services/indexeddb.service';
import { NetworkService } from './services/network.service';
import { SnackbarService } from './services/snackbar.service';
import { Subscription } from 'rxjs';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, HeaderComponent, ProductListComponent, ShoppingCartComponent, SnackbarComponent],
  templateUrl: './app.component.html',
  styleUrls: ['./app.component.css']
})
export class AppComponent implements OnInit, OnDestroy {
  private indexedDBService = inject(IndexedDBService);
  private networkService = inject(NetworkService);
  private snackbarService = inject(SnackbarService);
  private networkSubscription?: Subscription;

  showCart = signal(false);

  ngOnInit(): void {
    // Monitor cache status
    setInterval(() => {
      this.updateCacheInfo();
    }, 3000);

    // Monitor network status and show snackbar notifications
    this.monitorNetworkStatus();
  }

  ngOnDestroy(): void {
    this.networkSubscription?.unsubscribe();
  }

  toggleCart(): void {
    this.showCart.update(current => !current);
  }

  private updateCacheInfo(): void {
    // Get IndexedDB stats
    this.indexedDBService.getStats().subscribe({
      next: (indexedDBStats) => {
        console.log(`IndexedDB: ${indexedDBStats.products} products, ${indexedDBStats.categories} categories`);
      },
      error: (error) => {
        console.error('IndexedDB Error:', error);
      }
    });
  }

  private monitorNetworkStatus(): void {
    // Check initial status
    if (this.networkService.isOffline) {
      this.snackbarService.showOfflineStatus(true);
    }

    // Monitor network status changes
    this.networkSubscription = this.networkService.networkStatusChanges$.subscribe((isOnline: boolean) => {
      if (isOnline) {
        this.snackbarService.showOfflineStatus(false);
      } else {
        this.snackbarService.showOfflineStatus(true);
      }
    });
  }
}





