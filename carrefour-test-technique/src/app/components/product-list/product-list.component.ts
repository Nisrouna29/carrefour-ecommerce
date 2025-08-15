import {
  Component,
  computed,
  signal,
  OnInit,
  inject,
  ChangeDetectionStrategy,
  OnDestroy,
  ElementRef,
  ViewChild,
  ViewChildren,
  AfterViewInit,
  QueryList,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, ActivatedRoute } from '@angular/router';
import { ProductCardComponent } from '../product-card/product-card.component';
import { Subscription } from 'rxjs';
import { AppState } from '../../store/app.state';
import { Store } from '@ngrx/store';
import {
  selectAllProducts,
  selectProductsError,
  selectProductsLoading,
  selectFilteredProducts,
  selectSearchLoading,
  selectSearchQuery
} from '../../store/product/product.selector';
import { selectAllCategories, selectCategoriesLoading, selectCategoriesError } from '../../store/category/category.selector';
import * as ProductActions from '../../store/product/product.actions';
import * as CategoryActions from '../../store/category/category.actions';
import { ProductService } from '../../services/product.service';
import { Product } from '../../models/product.model';
import { NetworkService } from '../../services/network.service';

interface FilterState {
  searchTerm: string;
  category: string;
  minPrice: number | null;
  maxPrice: number | null;
  minRating: number | null;
  sortBy: 'popularity';
  sortOrder: 'asc' | 'desc';
}

@Component({
  selector: 'app-product-list',
  standalone: true,
  imports: [CommonModule, FormsModule, ProductCardComponent],
  templateUrl: './product-list.component.html',
  styleUrls: ['./product-list.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ProductListComponent implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild('searchInput') searchInput!: ElementRef<HTMLInputElement>;
  @ViewChild('productGrid') productGrid!: ElementRef<HTMLElement>;
  @ViewChildren(ProductCardComponent) productCards!: QueryList<ProductCardComponent>;

  private store = inject(Store<AppState>);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private productService = inject(ProductService);
  private networkService = inject(NetworkService);

  // Store signals with enhanced selectors
  products = signal<Product[]>([]);
  loading = signal(false);
  categoryLoading = signal(false);
  searchLoading = signal(false);
  error = signal<string | null>(null);
  currentCategory = signal<string | null>(null);
  searchQuery = signal<string | null>(null);
  filteredProducts = signal<Product[]>([]);

  categories = signal<any[]>([]);
  categoriesLoading = signal(false);
  categoriesError = signal<string | null>(null);

  // Component state
  private _routeParams$?: Subscription;
  private _products$?: Subscription;
  private _loading$?: Subscription;
  private _error$?: Subscription;
  private _categories$?: Subscription;
  private _categoriesLoading$?: Subscription;
  private _categoriesError$?: Subscription;
  private _networkStatus$?: Subscription;

  // Filter state
  filterState = signal<FilterState>({
    searchTerm: '',
    category: 'all',
    minPrice: null,
    maxPrice: null,
    minRating: null,
    sortBy: 'popularity',
    sortOrder: 'desc'
  });

  // Computed signals for reactive filter values
  ratingValue = computed(() => {
    const rating = this.filterState().minRating;
    if (rating === null || rating === undefined) return '';

    const ratingMap: { [key: number]: string } = {
      4.5: '4.5',
      4.0: '4.0',
      3.5: '3.5',
      3.0: '3.0'
    };

    const result = ratingMap[rating] || rating.toString();
    return result;
  });

  minPriceValue = computed(() => this.filterState().minPrice?.toString() || '');
  maxPriceValue = computed(() => this.filterState().maxPrice?.toString() || '');
  categoryValue = computed(() => this.filterState().category);
  sortOrderValue = computed(() => this.filterState().sortOrder);

  // Computed property for filtered and sorted products
  productsLoaded = computed(() => {
    // Get products based on search state
    let products: Product[];
    const searchTerm = this.filterState().searchTerm;

    if (searchTerm && searchTerm.trim()) {
      // If there's an active search, filter products locally
      const allProducts = this.products();
      const searchLower = searchTerm.toLowerCase().trim();

      products = allProducts.filter(product =>
        product.title.toLowerCase().includes(searchLower) ||
        product.description.toLowerCase().includes(searchLower) ||
        product.category.toLowerCase().includes(searchLower)
      );

      console.log('🔍 Local search results:', searchTerm, 'Found:', products.length, 'out of', allProducts.length);
    } else {
      // If no search, use all products
      products = this.products();
      console.log('📦 Using all products, no search. Count:', products.length);
    }

    const filters = this.filterState();

    if (!products || products.length === 0) {
      return [];
    }

    let filteredProducts = [...products];

    // Apply category filter (search is already handled above)
    if (filters.category && filters.category !== 'all') {
      filteredProducts = filteredProducts.filter(product =>
        product.category.toLowerCase() === filters.category.toLowerCase()
      );
    }

    // Apply price range filter
    if (filters.minPrice !== null && filters.minPrice !== undefined) {
      filteredProducts = filteredProducts.filter(product =>
        product.price >= filters.minPrice!
      );
    }
    if (filters.maxPrice !== null && filters.maxPrice !== undefined) {
      filteredProducts = filteredProducts.filter(product =>
        product.price <= filters.maxPrice!
      );
    }

    // Apply popularity sorting (by rating count)
    filteredProducts.sort((a, b) => {
      const comparison = a.rating.count - b.rating.count;
      return filters.sortOrder === 'asc' ? comparison : -comparison;
    });

    return filteredProducts;
  });

  // Computed property for total product count
  totalProductCount = computed(() => this.products().length);

  // Computed property for loading state (includes search loading)
  isLoading = computed(() => this.loading() || this.searchLoading());

  // Helper method for template
  formatTimestamp(timestamp: number | null): string {
    if (!timestamp) return 'N/A';
    return new Date(timestamp).toLocaleTimeString();
  }

  // Network status helper
  isOffline(): boolean {
    return this.networkService.isOffline;
  }

  // Signal to track the currently focused product index
  focusedProductIndex = signal<number>(-1);

  ngOnInit(): void {
    // Set loading state
    this.loading.set(true);
    this.error.set(null);

    // Initialize focus to first product (-1 means no focus, will be set when products load)
    this.focusedProductIndex.set(-1);

    // Load products with performance monitoring
    this.store.dispatch(ProductActions.loadProducts());
    this.store.dispatch(CategoryActions.loadCategories());

    // Subscribe to store changes manually for zoneless compatibility
    this._products$ = this.store.select(selectAllProducts).subscribe(products => {
      this.products.set(products);
      // Set loading to false when products are received (even if empty)
      this.loading.set(false);

      // If we have products and no focus is set, make first product focusable
      if (products.length > 0 && this.focusedProductIndex() === -1) {
        console.log('🚀 Products loaded, making first product focusable');
        // Don't focus it yet, just ensure it's focusable
        this.updateProductFocusability();
      }
    });

    this._loading$ = this.store.select(selectProductsLoading).subscribe(loading => {
      this.loading.set(loading);
    });

    this._error$ = this.store.select(selectProductsError).subscribe(error => {
      this.error.set(error);
      // Always set loading to false when there's an error
      if (error) {
        this.loading.set(false);
      }
    });

    this._categories$ = this.store.select(selectAllCategories).subscribe(categories => {
      this.categories.set(categories);
    });

    this._categoriesLoading$ = this.store.select(selectCategoriesLoading).subscribe(loading => {
      this.categoryLoading.set(loading);
    });

    this._categoriesError$ = this.store.select(selectCategoriesError).subscribe(error => {
      this.categoriesError.set(error);
    });

    // Subscribe to search results and loading
    this.store.select(selectFilteredProducts).subscribe(filteredProducts => {
      console.log('📥 Received filtered products from store:', filteredProducts.length);
      this.filteredProducts.set(filteredProducts);
    });

    this.store.select(selectSearchLoading).subscribe(searchLoading => {
      console.log('📥 Search loading state:', searchLoading);
      this.searchLoading.set(searchLoading);
    });

    this.store.select(selectSearchQuery).subscribe(searchQuery => {
      console.log('📥 Search query from store:', searchQuery);
      this.searchQuery.set(searchQuery);
    });
  }

  ngAfterViewInit() {
    // Sync URL parameters after view is initialized
    this.syncUrlWithFilters();
  }

  ngOnDestroy(): void {
    this._routeParams$?.unsubscribe();
    this._products$?.unsubscribe();
    this._loading$?.unsubscribe();
    this._error$?.unsubscribe();
    this._categories$?.unsubscribe();
    this._categoriesLoading$?.unsubscribe();
    this._categoriesError$?.unsubscribe();
    this._networkStatus$?.unsubscribe();
  }

  private syncUrlWithFilters(): void {
    // Get initial route parameters and sync them
    const params = this.route.snapshot.queryParams;

    // Ensure we process the initial parameters
    if (Object.keys(params).length > 0) {
      this.syncFiltersFromParams(params);
    }

    // Subscribe to route parameter changes
    this.route.queryParams.subscribe(params => {
      this.syncFiltersFromParams(params);
    });
  }

  private syncFiltersFromParams(params: any): void {
    const newFilterState = { ...this.filterState() };

    // Always process parameters if they exist in the URL, even if they're empty strings
    if (params.hasOwnProperty('search')) {
      newFilterState.searchTerm = params['search'] || '';
    }
    if (params.hasOwnProperty('category')) {
      newFilterState.category = params['category'] || 'all';
    }
    if (params.hasOwnProperty('minPrice')) {
      newFilterState.minPrice = params['minPrice'] ? parseFloat(params['minPrice']) : null;
    }
    if (params.hasOwnProperty('maxPrice')) {
      newFilterState.maxPrice = params['maxPrice'] ? parseFloat(params['maxPrice']) : null;
    }
    if (params.hasOwnProperty('minRating')) {
      const ratingMap: { [key: string]: number | null } = {
        '4.5': 4.5,
        '4.0': 4.0,
        '3.5': 3.5,
        '3.0': 3.0,
        '': null
      };
      newFilterState.minRating = ratingMap[params['minRating']] !== undefined ? ratingMap[params['minRating']] : null;
    }

    // Use setTimeout to ensure the signal update happens after the current change detection cycle
    setTimeout(() => {
      this.filterState.set(newFilterState);
    }, 0);

    // If there's a search parameter in the URL, trigger search
    if (params.hasOwnProperty('search')) {
      this.store.dispatch(ProductActions.searchProducts({ query: params['search'] || '' }));
    }
  }

  private updateFilter(key: keyof FilterState, value: any): void {
    // Use update instead of set to ensure proper signal reactivity
    this.filterState.update(currentState => {
      const newState = { ...currentState };
      (newState as any)[key] = value;
      return newState;
    });

    // Update URL params
    this.updateUrlParams(this.filterState());
  }

  private updateUrlParams(filters: FilterState): void {
    const params: any = {};

    // Only add parameters to URL if they have non-default values
    if (filters.searchTerm && filters.searchTerm.trim() !== '') {
      params.search = filters.searchTerm.trim();
    }
    if (filters.category && filters.category !== 'all') {
      params.category = filters.category;
    }
    if (filters.minPrice !== null && filters.minPrice !== undefined) {
      params.minPrice = filters.minPrice;
    }
    if (filters.maxPrice !== null && filters.maxPrice !== undefined) {
      params.maxPrice = filters.maxPrice;
    }
    if (filters.minRating !== null && filters.minRating !== undefined) {
      params.minRating = filters.minRating;
    }

    // Use replace instead of merge to ensure old parameters are removed
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: params,
      queryParamsHandling: 'replace'
    }).catch(error => {
      // Handle navigation error silently
    });
  }

  // Computed properties for filtering and sorting
  copyCategories = computed(() => {
    let arrayCategories: string[] = [];
    if (!this.categoriesError() && !this.categoriesLoading()) {
      if (this.categories() && this.categories().length > 0) {
        // Use categories directly from API without adding 'all' manually
        arrayCategories = [...this.categories()];
      }
    }
    return arrayCategories;
  });

  // Event handlers
  onSearchInput(event: Event): void {
    const target = event.target as HTMLInputElement;
    const searchTerm = target.value;

    console.log('🔍 Search input changed:', searchTerm);
    console.log('🔍 Current filterState:', this.filterState());

    // Update the filter state immediately for instant search
    this.filterState.update(state => ({ ...state, searchTerm }));

    // Update URL params
    this.updateUrlParams(this.filterState());
  }

  onCategoryChange(event: Event): void {
    const target = event.target as HTMLSelectElement;
    const newCategory = target.value;

    // Update the filter state directly since we're using ngModel
    this.filterState.update(state => ({ ...state, category: newCategory }));

    // Clear search when category changes and refresh products
    if (this.filterState().searchTerm) {
      this.filterState.update(state => ({ ...state, searchTerm: '' }));
      this.store.dispatch(ProductActions.searchProducts({ query: '' }));
    }

    // Update URL params
    this.updateUrlParams(this.filterState());
  }

  onPriceRangeChange(type: 'min' | 'max', value: string): void {
    const numValue = value ? parseFloat(value) : null;
    this.updateFilter(type === 'min' ? 'minPrice' : 'maxPrice', numValue);
  }

  onSortOrderChange(): void {
    const currentOrder = this.filterState().sortOrder;
    this.updateFilter('sortOrder', currentOrder === 'asc' ? 'desc' : 'asc');
  }

  clearFilters(): void {
    // Reset filter state to defaults
    this.filterState.set({
      searchTerm: '',
      category: 'all',
      minPrice: null,
      maxPrice: null,
      minRating: null,
      sortBy: 'popularity',
      sortOrder: 'desc'
    });

    // Clear all URL parameters by navigating with empty queryParams
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {},
      queryParamsHandling: 'replace'
    });

    // Refresh products by dispatching search with empty query
    this.store.dispatch(ProductActions.searchProducts({ query: '' }));
  }

  // Utility methods
  getSelectCategoryClasses(): string {
    const baseClasses = 'w-full px-4 py-2 border rounded-lg focus:outline-none focus:ring-2 transition-colors';

    if (this.categoriesError()) {
      return `${baseClasses} border-red-500 focus:ring-red-500 focus:border-red-500 bg-red-50`;
    }

    if (this.categoriesLoading()) {
      return `${baseClasses} border-gray-300 focus:ring-blue-500 focus:border-transparent opacity-50 cursor-not-allowed`;
    }

    return `${baseClasses} border-gray-300 focus:ring-blue-500 focus:border-transparent`;
  }

  // Track by function for ngFor
  trackByProductId(index: number, product: Product): number {
    return product.id;
  }

  // Product interaction methods
  onProductClick(index: number): void {
    // Set focus on the clicked product
    this.focusProduct(index);
    console.log(`Product ${index} clicked and focused`);
  }

  onProductGridKeyDown(event: KeyboardEvent): void {
    // Handle keyboard navigation on product grid
    const currentFocusIndex = this.focusedProductIndex();
    const totalProducts = this.productsLoaded().length;

    switch (event.key) {
      case 'ArrowLeft':
        event.preventDefault();
        if (currentFocusIndex > 0) {
          this.focusProduct(currentFocusIndex - 1);
        } else if (currentFocusIndex === -1 && totalProducts > 0) {
          // If no product is focused, focus the last product
          this.focusProduct(totalProducts - 1);
        }
        break;
      case 'ArrowRight':
        event.preventDefault();
        if (currentFocusIndex >= 0 && currentFocusIndex < totalProducts - 1) {
          this.focusProduct(currentFocusIndex + 1);
        } else if (currentFocusIndex === -1 && totalProducts > 0) {
          // If no product is focused, focus the first product
          this.focusProduct(0);
        }
        break;
      case 'Enter':
        event.preventDefault();
        if (currentFocusIndex >= 0) {
          this.onProductClick(currentFocusIndex);
        } else if (totalProducts > 0) {
          // If no product is focused, focus and click the first product
          this.focusProduct(0);
          this.onProductClick(0);
        }
        break;
      case ' ':
      case 'Space':
        event.preventDefault();
        if (currentFocusIndex >= 0) {
          this.openProductDialog(currentFocusIndex);
        } else if (totalProducts > 0) {
          // If no product is focused, focus and open dialog for the first product
          this.focusProduct(0);
          this.openProductDialog(0);
        }
        break;
      case 'Escape':
        event.preventDefault();
        console.log('🔴 Escape key pressed, current focus index:', this.focusedProductIndex());
        // First try to close any open dialog, then clear focus if no dialog was closed
        const dialogClosed = this.closeAnyOpenDialog();
        console.log('🔴 Dialog closed:', dialogClosed);
        if (!dialogClosed) {
          console.log('🔴 No dialog was closed, clearing focus...');
          this.clearFocus();
        } else {
          console.log('🔴 Dialog was closed, keeping focus');
        }
        break;
    }
  }

  onProductGridBlur(): void {
    // Handle product grid blur
    console.log('Product grid blur');
  }

  // Focus management methods
  focusProduct(index: number): void {
    if (index >= 0 && index < this.productsLoaded().length) {
      this.focusedProductIndex.set(index);

      // Clear focus from all products first
      const productElements = this.productGrid?.nativeElement?.querySelectorAll('[data-product-index]');
      if (productElements) {
        productElements.forEach((element, i) => {
          const htmlElement = element as HTMLElement;
          htmlElement.setAttribute('tabindex', '-1');
          htmlElement.classList.remove('ring-2', 'ring-blue-500', 'ring-offset-2');
          htmlElement.setAttribute('aria-selected', 'false');
        });
      }

      // Focus the target product
      if (productElements && productElements[index]) {
        const element = productElements[index] as HTMLElement;
        element.setAttribute('tabindex', '0');
        element.classList.add('ring-2', 'ring-blue-500', 'ring-offset-2');
        element.setAttribute('aria-selected', 'true');
        element.focus();
      }
    }
  }

  clearFocus(): void {
    console.log('🗑️ Clearing focus from product:', this.focusedProductIndex());
    this.focusedProductIndex.set(-1);

    // Clear visual focus indicators from all products
    const productElements = this.productGrid?.nativeElement?.querySelectorAll('[data-product-index]');
    if (productElements) {
      productElements.forEach((element, i) => {
        const htmlElement = element as HTMLElement;
        htmlElement.classList.remove('ring-2', 'ring-blue-500', 'ring-offset-2');
        htmlElement.setAttribute('aria-selected', 'false');
        // Reset tabindex: first product gets 0, others get -1
        htmlElement.setAttribute('tabindex', i === 0 ? '0' : '-1');
        // Remove focus from the element
        htmlElement.blur();
      });
    }
    console.log('🗑️ Focus cleared, focusedProductIndex reset to:', this.focusedProductIndex());
  }

  // Open product dialog from ProductCard component
  openProductDialog(index: number): void {
    if (index >= 0 && this.productCards && this.productCards.length > index) {
      const productCard = this.productCards.get(index);
      if (productCard && typeof productCard.openDialog === 'function') {
        productCard.openDialog();
      }
    }
  }

  // Helper to close any open product dialog
  private closeAnyOpenDialog(): boolean {
    if (this.productCards && this.productCards.length > 0) {
      for (let i = 0; i < this.productCards.length; i++) {
        const productCard = this.productCards.get(i);
        if (productCard && typeof productCard.displayDialog === 'function' && typeof productCard.closeDialog === 'function') {
          // Check if this product card has an open dialog
          if (productCard.displayDialog()) {
            // Close the dialog
            productCard.closeDialog();
            return true; // Dialog was closed
          }
        }
      }
    }
    return false; // No dialog was open
  }

  // Helper to update product focusability without focusing
  private updateProductFocusability(): void {
    const productElements = this.productGrid?.nativeElement?.querySelectorAll('[data-product-index]');
    if (productElements) {
      productElements.forEach((element, i) => {
        const htmlElement = element as HTMLElement;
        // First product gets tabindex 0, others get -1
        htmlElement.setAttribute('tabindex', i === 0 ? '0' : '-1');
        htmlElement.classList.remove('ring-2', 'ring-blue-500', 'ring-offset-2');
        htmlElement.setAttribute('aria-selected', 'false');
      });
    }
  }
}
