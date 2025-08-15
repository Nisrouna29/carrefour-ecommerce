import { Injectable, inject, signal, computed, effect, OnDestroy } from '@angular/core';
import { HttpClient, HttpParams, HttpHeaders } from '@angular/common/http';
import { Observable, of, throwError, BehaviorSubject, Subject, timer, combineLatest, merge, fromEvent } from 'rxjs';
import {
  catchError,
  retry,
  retryWhen,
  delay,
  take,
  switchMap,
  map,
  filter,
  debounceTime,
  distinctUntilChanged,
  shareReplay,
  tap,
  finalize,
  takeUntil,
  startWith,
  scan,
  mergeMap,
  concatMap,
  bufferTime,
  groupBy,
  mergeAll
} from 'rxjs/operators';
import { Product } from '../models/product.model';
import { PerformanceService } from './performance.service';
import { CacheManagementService } from './cache-management.service';
import { WorkerService } from './worker.service';
import { NetworkService } from './network.service';
import { IndexedDBService } from './indexeddb.service';

export interface ProductQueryParams {
  category?: string;
  search?: string;
  page?: number;
  limit?: number;
  sortBy?: 'price' | 'title' | 'rating';
  sortOrder?: 'asc' | 'desc';
  minPrice?: number;
  maxPrice?: number;
}

export interface ProductResponse {
  products: Product[];
  total: number;
  page: number;
  hasMore: boolean;
  cached: boolean;
  performanceMetrics: {
    loadTime: number;
    cacheHit: boolean;
    networkLatency: number;
  };
}

export interface ProductCacheEntry {
  data: ProductResponse;
  timestamp: number;
  ttl: number;
  etag?: string;
  lastModified?: string;
  accessCount: number;
  lastAccessed: number;
}

@Injectable({
  providedIn: 'root'
})
export class ProductService implements OnDestroy {
  private readonly http = inject(HttpClient);
  private readonly performanceService = inject(PerformanceService);
  private readonly cacheService = inject(CacheManagementService);
  private readonly workerService = inject(WorkerService);
  private readonly networkService = inject(NetworkService);
  private readonly indexedDBService = inject(IndexedDBService);

  // Single API endpoint for Fake Store API
  private readonly API_URL = 'https://fakestoreapi.com/products';
  private readonly MAX_RETRIES = 3;
  private readonly BASE_RETRY_DELAY = 1000; // 1 second

  // Performance tracking
  private readonly performanceId: string = 'product_service_performance';
  private readonly cacheKeyPrefix = 'products_';

  // Request deduplication
  private readonly pendingRequests = new Map<string, Observable<ProductResponse>>();
  private readonly requestQueue = new Subject<{ key: string; request: () => Observable<ProductResponse> }>();

  // Cache management - made mutable for network condition adjustments
  private readonly productCache = new Map<string, ProductCacheEntry>();
  private cacheTTL = 30 * 60 * 1000; // 30 minutes - increased for offline access
  private maxCacheSize = 200; // Increased cache size for offline scenarios
  private readonly cacheCleanupInterval = 5 * 60 * 1000; // 5 minutes - less frequent cleanup

  // Progressive loading - made mutable for optimization adjustments
  private readonly pageSize = 20;
  private prefetchThreshold = 0.8; // Prefetch when 80% through current page

  // Memory management
  private readonly memoryThreshold = 50 * 1024 * 1024; // 50MB
  private readonly gcThreshold = 100; // Cache entries before garbage collection

  // Performance signals
  private readonly loadTimes = signal<number[]>([]);
  private readonly cacheHits = signal<number>(0);
  private readonly cacheMisses = signal<number>(0);
  private readonly activeRequests = signal<number>(0);

  // Computed performance metrics
  readonly averageLoadTime = computed(() => {
    const times = this.loadTimes();
    return times.length > 0 ? times.reduce((sum, time) => sum + time, 0) / times.length : 0;
  });

  readonly cacheHitRate = computed(() => {
    const hits = this.cacheHits();
    const misses = this.cacheMisses();
    const total = hits + misses;
    return total > 0 ? (hits / total) * 100 : 0;
  });

  readonly isOverloaded = computed(() => this.activeRequests() > 10);

  // Background prefetching
  private readonly prefetchQueue = new Subject<string>();
  private readonly prefetchInProgress = new Set<string>();

  // Resource prioritization
  private readonly highPriorityRequests = new Set<string>();
  private readonly lowPriorityRequests = new Set<string>();

  // Cleanup
  private readonly destroy$ = new Subject<void>();

  constructor() {
    this.initializeService();
    this.setupPerformanceMonitoring();
    this.setupCacheCleanup();
    this.setupPrefetching();
    this.setupMemoryManagement();
  }

  /**
   * Initialize the service with performance optimizations
   */
  private initializeService(): void {
    // Initialize IndexedDB for offline storage
    this.indexedDBService.initializeDB().pipe(
      take(1),
      tap(success => {
        if (success) {
          console.log('[ProductService] IndexedDB initialized successfully');
          // Load cached products from IndexedDB on startup
          this.loadCachedProductsFromIndexedDB();
        }
      }),
      catchError(error => {
        console.error('[ProductService] Failed to initialize IndexedDB:', error);
        return of(false);
      })
    ).subscribe();

    // Process request queue with concurrency control
    this.requestQueue.pipe(
      mergeMap(({ key, request }) =>
        request().pipe(
          tap(() => this.activeRequests.update(count => count + 1)),
          finalize(() => this.activeRequests.update(count => count - 1)),
          map(result => ({ key, result }))
        )
      ),
      takeUntil(this.destroy$)
    ).subscribe(({ key, result }) => {
      this.pendingRequests.delete(key);
      this.cacheResponse(key, result);
    });

    // Monitor network conditions for adaptive performance
    this.monitorNetworkConditions();
  }

  /**
   * Load cached products from IndexedDB on startup
   */
  private loadCachedProductsFromIndexedDB(): void {
    this.indexedDBService.getProducts().pipe(
      take(1),
      tap(products => {
        if (products && products.length > 0) {
          console.log(`[ProductService] Loaded ${products.length} cached products from IndexedDB on startup`);

          // Create a default cache entry for the loaded products
          const defaultResponse: ProductResponse = {
            products: products,
            total: products.length,
            page: 1,
            hasMore: false,
            cached: true,
            performanceMetrics: {
              loadTime: 0,
              cacheHit: true,
              networkLatency: 0
            }
          };

          // Store in memory cache for immediate access
          const defaultKey = this.generateCacheKey({});
          this.productCache.set(defaultKey, {
            data: defaultResponse,
            timestamp: Date.now(),
            ttl: this.cacheTTL * 2, // Extended TTL for startup cache
            accessCount: 1,
            lastAccessed: Date.now()
          });

          // Also store in memory cache for category-based access
          const categoryKey = this.generateCacheKey({ category: 'all' });
          this.productCache.set(categoryKey, {
            data: defaultResponse,
            timestamp: Date.now(),
            ttl: this.cacheTTL * 2,
            accessCount: 1,
            lastAccessed: Date.now()
          });

          console.log('[ProductService] Products preloaded into memory cache for offline access');
        }
      }),
      catchError(error => {
        console.error('[ProductService] Error loading cached products from IndexedDB:', error);
        return of([]);
      })
    ).subscribe();
  }

  /**
   * Get products with advanced performance optimizations
   */
  getProducts(params: ProductQueryParams = {}): Observable<ProductResponse> {
    const cacheKey = this.generateCacheKey(params);

    // Check memory cache first
    const cachedResponse = this.getCachedResponse(cacheKey);
    if (cachedResponse) {
      this.recordCacheHit();
      this.performanceService.endMeasure(this.performanceId);
      return of(cachedResponse);
    }

    // If offline, immediately try IndexedDB without checking network conditions
    if (this.networkService.isOffline) {
      console.log('[ProductService] Offline detected, immediately checking IndexedDB for cached products');

      // Try to get data from IndexedDB for the specific request
      return this.getCachedResponseFromIndexedDB(cacheKey).pipe(
        switchMap(indexedDBResponse => {
          if (indexedDBResponse && indexedDBResponse.products.length > 0) {
            console.log('[ProductService] Retrieved specific data from IndexedDB for offline access');
            this.recordCacheHit();
            this.performanceService.endMeasure(this.performanceId);
            return of(indexedDBResponse);
          } else {
            // Try to find any available data in IndexedDB
            console.log('[ProductService] No specific data found, searching for any available cached products');
            return this.findAnyIndexedDBData();
          }
        }),
        catchError(error => {
          console.error('[ProductService] Error retrieving from IndexedDB:', error);
          return of({
            products: [],
            total: 0,
            page: 1,
            hasMore: false,
            cached: true,
            performanceMetrics: {
              loadTime: 0,
              cacheHit: true,
              networkLatency: 0
            }
          });
        })
      );
    }

    // Check if we should use cache (poor connection, etc.)
    if (this.networkService.shouldUseCache()) {
      console.log('[ProductService] Poor connection detected, attempting to use cached data');

      // Try to find any cached products (even with different parameters)
      const fallbackCacheKey = this.findFallbackCacheKey();
      if (fallbackCacheKey) {
        const fallbackResponse = this.getCachedResponse(fallbackCacheKey);
        if (fallbackResponse) {
          console.log('[ProductService] Using fallback cached data due to poor connection');
          this.recordCacheHit();
          this.performanceService.endMeasure(this.performanceId);
          return of({
            ...fallbackResponse,
            cached: true,
            performanceMetrics: {
              ...fallbackResponse.performanceMetrics,
              cacheHit: true,
              networkLatency: 0
            }
          });
        }
      }
    }

    // Check for pending request
    if (this.pendingRequests.has(cacheKey)) {
      return this.pendingRequests.get(cacheKey)!;
    }

    // Start performance measurement
    this.performanceService.startMeasure(this.performanceId, 'Product Loading', { params });

    // Create new request
    const request = this.createProductRequest(params);
    const request$ = request.pipe(
      this.applyRetryLogic(),
      this.applyPerformanceOptimizations(),
      tap(response => {
        // Explicitly cache the response when it comes from the network
        this.cacheResponse(cacheKey, response);
        console.log(`[ProductService] Cached products response for key: ${cacheKey}`);
      }),
      shareReplay(1)
    );

    // Store pending request
    this.pendingRequests.set(cacheKey, request$);

    // Queue the request
    this.requestQueue.next({ key: cacheKey, request: () => request$ });

    return request$;
  }

  /**
   * Get products by category with progressive loading
   */
  getProductsByCategory(category: string, page: number = 1): Observable<ProductResponse> {
    return this.getProducts({ category, page, limit: this.pageSize });
  }


  /**
   * Optimistic product updates for better UX
   */
  updateProductOptimistic(productId: number, updates: Partial<Product>): Observable<Product> {
    const currentProduct = this.findProductInCache(productId);

    if (!currentProduct) {
      return throwError(() => new Error('Product not found in cache'));
    }

    // Create optimistic update
    const optimisticProduct = { ...currentProduct, ...updates };

    // Update cache immediately
    this.updateProductInCache(productId, optimisticProduct);

    // Simulate API call (in real app, this would be actual HTTP request)
    return of(optimisticProduct).pipe(
      delay(100), // Simulate network delay
      tap(() => {
        // Trigger background sync
        this.syncProductWithServer(productId, updates);
      })
    );
  }

  /**
   * Background sync for optimistic updates
   */
  private syncProductWithServer(productId: number, updates: Partial<Product>): void {
    // This would be the actual API call in a real application
    // Sync product with server
  }

  /**
   * Intelligent cache management with LRU eviction and IndexedDB persistence
   */
  private cacheResponse(key: string, response: ProductResponse): void {
    // Check cache size and evict if necessary
    if (this.productCache.size >= this.maxCacheSize) {
      this.evictLRUEntries();
    }

    // Use longer TTL for products to ensure offline availability
    const productTTL = this.cacheTTL * 2; // Double the TTL for products

    const entry: ProductCacheEntry = {
      data: response,
      timestamp: Date.now(),
      ttl: productTTL,
      accessCount: 1,
      lastAccessed: Date.now()
    };

    this.productCache.set(key, entry);

    // Also cache in the interceptor cache for HTTP-level caching
    this.cacheService.preloadData(key, response, productTTL);

    // Store in IndexedDB for offline persistence
    this.storeInIndexedDB(response.products);

    console.log(`[ProductService] Cached products with TTL: ${productTTL}ms for key: ${key}`);
  }

  /**
   * Store products in IndexedDB for offline access
   */
  private storeInIndexedDB(products: Product[]): void {
    this.indexedDBService.storeProducts(products).pipe(
      take(1),
      tap(success => {
        if (success) {
          console.log(`[ProductService] Successfully stored ${products.length} products in IndexedDB`);
        }
      }),
      catchError(error => {
        console.error('[ProductService] Failed to store products in IndexedDB:', error);
        return of(false);
      })
    ).subscribe();
  }

  /**
   * Get cached response from IndexedDB
   */
  private getCachedResponseFromIndexedDB(cacheKey: string): Observable<ProductResponse | null> {
    console.log(`[ProductService] Attempting to retrieve from IndexedDB for cache key: ${cacheKey}`);

    // Parse the cache key to extract query parameters
    const params = this.parseCacheKey(cacheKey);
    console.log(`[ProductService] Parsed params:`, params);

    if (params.category) {
      console.log(`[ProductService] Getting products by category: ${params.category}`);
      return this.indexedDBService.getProductsByCategory(params.category).pipe(
        tap(products => console.log(`[ProductService] IndexedDB returned ${products?.length || 0} products for category: ${params.category}`)),
        map(products => this.createProductResponseFromIndexedDB(products, params)),
        catchError(error => {
          console.error(`[ProductService] Error retrieving from IndexedDB for category: ${params.category}`, error);
          return of(null);
        })
      );
    } else if (params.search) {
      console.log(`[ProductService] Searching products for: ${params.search}`);
      return this.indexedDBService.searchProducts(params.search).pipe(
        tap(products => console.log(`[ProductService] IndexedDB returned ${products?.length || 0} products for search: ${params.search}`)),
        map(products => this.createProductResponseFromIndexedDB(products, params)),
        catchError(error => {
          console.error(`[ProductService] Error searching IndexedDB for: ${params.search}`, error);
          return of(null);
        })
      );
    } else {
      // Default case: get all products
      console.log(`[ProductService] Getting all products from IndexedDB`);
      return this.indexedDBService.getProducts().pipe(
        tap(products => console.log(`[ProductService] IndexedDB returned ${products?.length || 0} total products`)),
        map(products => this.createProductResponseFromIndexedDB(products, params)),
        catchError(error => {
          console.error('[ProductService] Error retrieving all products from IndexedDB', error);
          return of(null);
        })
      );
    }
  }

  /**
   * Create ProductResponse from IndexedDB products
   */
  private createProductResponseFromIndexedDB(products: any[], params: ProductQueryParams): ProductResponse {
    const page = params.page || 1;
    const limit = params.limit || this.pageSize;
    const total = products.length;

    return {
      products: products.slice((page - 1) * limit, page * limit),
      total,
      page,
      hasMore: page * limit < total,
      cached: true,
      performanceMetrics: {
        loadTime: 0,
        cacheHit: true,
        networkLatency: 0
      }
    };
  }

  /**
   * Find any available data in IndexedDB
   */
  private findAnyIndexedDBData(): Observable<ProductResponse> {
    console.log('[ProductService] Searching for any available data in IndexedDB...');

    return this.indexedDBService.getProducts().pipe(
      take(1),
      tap(products => console.log(`[ProductService] IndexedDB returned ${products?.length || 0} products for fallback search`)),
      map(products => {
        if (products && products.length > 0) {
          console.log(`[ProductService] Found ${products.length} products in IndexedDB, returning first ${this.pageSize}`);
          return {
            products: products.slice(0, this.pageSize),
            total: products.length,
            page: 1,
            hasMore: products.length > this.pageSize,
            cached: true,
            performanceMetrics: {
              loadTime: 0,
              cacheHit: true,
              networkLatency: 0
            }
          };
        } else {
          console.log('[ProductService] No products found in IndexedDB for fallback');
          return {
            products: [],
            total: 0,
            page: 1,
            hasMore: false,
            cached: true,
            performanceMetrics: {
              loadTime: 0,
              cacheHit: true,
              networkLatency: 0
            }
          };
        }
      }),
      catchError(error => {
        console.error('[ProductService] Error finding IndexedDB data:', error);
        return of({
          products: [],
          total: 0,
          page: 1,
          hasMore: false,
          cached: true,
          performanceMetrics: {
            loadTime: 0,
            cacheHit: true,
            networkLatency: 0
          }
        });
      })
    );
  }

  /**
   * Find a fallback cache key when offline or poor connection
   */
  private findFallbackCacheKey(): string | null {
    // Look for any cached products data
    for (const [key, entry] of this.productCache.entries()) {
      if (key.startsWith(this.cacheKeyPrefix) && entry.data.products.length > 0) {
        return key;
      }
    }
    return null;
  }

  /**
   * Parse cache key to extract query parameters
   */
  private parseCacheKey(key: string): ProductQueryParams {
    const params: ProductQueryParams = {};

    if (key === this.cacheKeyPrefix + 'default') {
      return params;
    }

    const paramString = key.replace(this.cacheKeyPrefix, '');
    const paramPairs = paramString.split('&');

    paramPairs.forEach(pair => {
      const [key, value] = pair.split('=');
      if (key && value) {
        switch (key) {
          case 'category':
            params.category = value;
            break;
          case 'search':
            params.search = value;
            break;
          case 'page':
            params.page = parseInt(value, 10);
            break;
          case 'limit':
            params.limit = parseInt(value, 10);
            break;
        }
      }
    });

    return params;
  }

  /**
   * LRU cache eviction strategy
   */
  private evictLRUEntries(): void {
    const entries = Array.from(this.productCache.entries());

    // Sort by last accessed time and access count
    entries.sort((a, b) => {
      const aScore = a[1].lastAccessed + (a[1].accessCount * 1000);
      const bScore = b[1].lastAccessed + (b[1].accessCount * 1000);
      return aScore - bScore;
    });

    // Remove 20% of least recently used entries
    const entriesToRemove = Math.ceil(entries.length * 0.2);
    for (let i = 0; i < entriesToRemove; i++) {
      this.productCache.delete(entries[i][0]);
    }


  }

  /**
   * Smart retry logic with exponential backoff
   */
  private applyRetryLogic(): (source: Observable<ProductResponse>) => Observable<ProductResponse> {
    return (source: Observable<ProductResponse>) => source.pipe(
      retryWhen((errors: Observable<any>) =>
        errors.pipe(
          scan((retryCount: number, error: any) => {
            if (retryCount >= this.MAX_RETRIES) {
              throw error;
            }
            return retryCount + 1;
          }, 0),
          delay(this.BASE_RETRY_DELAY),
          tap((retryCount: number) => console.log(`[ProductService] Retry attempt ${retryCount}`))
        )
      )
    );
  }

  /**
   * Performance optimizations pipeline
   */
  private applyPerformanceOptimizations(): (source: Observable<ProductResponse>) => Observable<ProductResponse> {
    return (source: Observable<ProductResponse>): Observable<ProductResponse> => source.pipe(
      tap(() => {
        const loadTime = performance.now();
        this.loadTimes.update(times => [...times, loadTime]);
        this.performanceService.endMeasure(this.performanceId, { loadTime });
      }),
      catchError(error => {
        this.performanceService.endMeasure(this.performanceId, { error: error.message });
        return throwError(() => error);
      })
    );
  }

  /**
   * Network condition monitoring for adaptive performance
   */
  private monitorNetworkConditions(): void {
    if ('connection' in navigator) {
      const connection = (navigator as any).connection;

      connection.addEventListener('change', () => {
        const { effectiveType, downlink, rtt } = connection;

        // Adjust cache TTL based on network conditions
        if (effectiveType === 'slow-2g' || effectiveType === '2g') {
          this.adjustCacheForSlowNetwork();
        } else if (effectiveType === '4g') {
          this.adjustCacheForFastNetwork();
        }

        console.log(`[ProductService] Network changed: ${effectiveType}, ${downlink}Mbps, ${rtt}ms`);
      });
    }
  }

  /**
   * Adjust cache strategy for slow networks
   */
  private adjustCacheForSlowNetwork(): void {
    // Increase cache TTL for slow networks
    this.cacheTTL = 15 * 60 * 1000; // 15 minutes
    this.maxCacheSize = 200; // Larger cache for slow networks
  }

  /**
   * Adjust cache strategy for fast networks
   */
  private adjustCacheForFastNetwork(): void {
    // Decrease cache TTL for fast networks to ensure freshness
    this.cacheTTL = 2 * 60 * 1000; // 2 minutes
    this.maxCacheSize = 50; // Smaller cache for fast networks
  }

  /**
   * Memory management and garbage collection
   */
  private setupMemoryManagement(): void {
    // Monitor memory usage
    if ('memory' in performance) {
      setInterval(() => {
        const memory = (performance as any).memory;
        if (memory && memory.usedJSHeapSize > this.memoryThreshold) {
          this.performGarbageCollection();
        }
      }, 30000); // Check every 30 seconds
    }

    // Cleanup cache when it gets too large
    effect(() => {
      if (this.productCache.size > this.gcThreshold) {
        this.performGarbageCollection();
      }
    });
  }

  /**
   * Perform garbage collection on cache
   */
  private performGarbageCollection(): void {
    console.log('[ProductService] Performing garbage collection');

    // Clear expired entries
    const now = Date.now();
    for (const [key, entry] of this.productCache.entries()) {
      if (now - entry.timestamp > entry.ttl) {
        this.productCache.delete(key);
      }
    }

    // Force garbage collection if available
    if ('gc' in window) {
      (window as any).gc();
    }
  }

  /**
   * Setup cache cleanup interval
   */
  private setupCacheCleanup(): void {
    timer(this.cacheCleanupInterval, this.cacheCleanupInterval).pipe(
      takeUntil(this.destroy$)
    ).subscribe(() => {
      this.cleanupExpiredCache();
    });
  }

  /**
   * Setup background prefetching
   */
  private setupPrefetching(): void {
    this.prefetchQueue.pipe(
      debounceTime(1000), // Debounce prefetch requests
      distinctUntilChanged(),
      takeUntil(this.destroy$)
    ).subscribe(key => {
      // Process prefetch requests in background
      this.workerService.postMessage({ type: 'prefetch', payload: key });
    });
  }

  /**
   * Setup performance monitoring
   */
  private setupPerformanceMonitoring(): void {
    // Monitor service performance
    effect(() => {
      const avgLoadTime = this.averageLoadTime();
      const cacheHitRate = this.cacheHitRate();

      if (avgLoadTime > 2000) { // 2 seconds
        console.warn('[ProductService] High average load time detected:', avgLoadTime);
        this.optimizePerformance();
      }

      if (cacheHitRate < 50) { // 50%
        console.warn('[ProductService] Low cache hit rate detected:', cacheHitRate);
        this.optimizeCacheStrategy();
      }
    });
  }

  /**
   * Performance optimization strategies
   */
  private optimizePerformance(): void {
    // Reduce cache TTL for faster updates
    this.cacheTTL = Math.max(this.cacheTTL * 0.8, 60000); // Minimum 1 minute

    // Increase prefetch threshold
    this.prefetchThreshold = Math.min(this.prefetchThreshold + 0.1, 0.9);

    console.log('[ProductService] Performance optimizations applied');
  }

  /**
   * Cache strategy optimization
   */
  private optimizeCacheStrategy(): void {
    // Increase cache size
    this.maxCacheSize = Math.min(this.maxCacheSize * 1.2, 200);

    // Increase cache TTL
    this.cacheTTL = Math.min(this.cacheTTL * 1.2, 10 * 60 * 1000); // Max 10 minutes

    console.log('[ProductService] Cache strategy optimized');
  }

  /**
   * Utility methods
   */
  private generateCacheKey(params: ProductQueryParams): string {
    const sortedParams = Object.keys(params)
      .sort()
      .map(key => `${key}=${params[key as keyof ProductQueryParams]}`)
      .join('&');

    return `${this.cacheKeyPrefix}${sortedParams || 'default'}`;
  }

  private getCachedResponse(key: string): ProductResponse | null {
    const entry = this.productCache.get(key);

    if (!entry) {
      this.recordCacheMiss();
      return null;
    }

    const now = Date.now();
    if (now - entry.timestamp > entry.ttl) {
      this.productCache.delete(key);
      this.recordCacheMiss();
      return null;
    }

    // Update access statistics
    entry.accessCount++;
    entry.lastAccessed = now;

    this.recordCacheHit();
    return entry.data;
  }

  private findProductInCache(productId: number): Product | null {
    for (const entry of this.productCache.values()) {
      const product = entry.data.products.find(p => p.id === productId);
      if (product) return product;
    }
    return null;
  }

  private updateProductInCache(productId: number, updatedProduct: Product): void {
    for (const [key, entry] of this.productCache.entries()) {
      const productIndex = entry.data.products.findIndex(p => p.id === productId);
      if (productIndex !== -1) {
        const updatedData = { ...entry.data };
        updatedData.products[productIndex] = updatedProduct;
        this.productCache.set(key, { ...entry, data: updatedData });
        break;
      }
    }
  }

  private createProductRequest(params: ProductQueryParams): Observable<ProductResponse> {
    // Check if offline before making request
    if (this.networkService.isOffline) {
      console.log('[ProductService] Offline detected, cannot make HTTP request');
      return throwError(() => new Error('No internet connection available'));
    }

    // Simulate API request with query parameters
    // In real app, this would construct actual HTTP request
    const queryParams = new HttpParams();

    if (params.category) {
      queryParams.set('category', params.category);
    }

    return this.http.get<Product[]>(`${this.API_URL}`, { params: queryParams }).pipe(
      map(products => {
        // Apply search filter on the client side since Fake Store API doesn't support search
        let filteredProducts = products;

        if (params.search && params.search.trim()) {
          const searchTerm = params.search.toLowerCase().trim();
          filteredProducts = products.filter(product =>
            product.title.toLowerCase().includes(searchTerm) ||
            product.description.toLowerCase().includes(searchTerm) ||
            product.category.toLowerCase().includes(searchTerm)
          );
        }

        const response = this.transformToProductResponse(filteredProducts, params);
        
        // Store products in IndexedDB for offline access
        this.storeInIndexedDB(response.products);
        
        return response;
      }),
      catchError(error => {
        console.error('[ProductService] Request failed:', error);
        
        // If offline and we have cached data, try to return it
        if (this.networkService.isOffline) {
          const fallbackCacheKey = this.findFallbackCacheKey();
          if (fallbackCacheKey) {
            const fallbackResponse = this.getCachedResponse(fallbackCacheKey);
            if (fallbackResponse) {
              console.log('[ProductService] Returning cached data due to offline status');
              return of({
                ...fallbackResponse,
                cached: true,
                performanceMetrics: {
                  ...fallbackResponse.performanceMetrics,
                  cacheHit: true,
                  networkLatency: 0
                }
              });
            }
          }
        }
        
        return throwError(() => error);
      })
    );
  }

  private transformToProductResponse(products: Product[], params: ProductQueryParams): ProductResponse {
    const page = params.page || 1;
    const limit = params.limit || this.pageSize;
    const total = products.length;

    return {
      products: products.slice((page - 1) * limit, page * limit),
      total,
      page,
      hasMore: page * limit < total,
      cached: false,
      performanceMetrics: {
        loadTime: performance.now(),
        cacheHit: false,
        networkLatency: 0
      }
    };
  }

  private recordCacheHit(): void {
    this.cacheHits.update(hits => hits + 1);
    this.cacheService.recordCacheHit();
  }

  private recordCacheMiss(): void {
    this.cacheMisses.update(misses => misses + 1);
    this.cacheService.recordCacheMiss();
  }

  private cleanupExpiredCache(): void {
    const now = Date.now();
    let cleanedCount = 0;

    for (const [key, entry] of this.productCache.entries()) {
      if (now - entry.timestamp > entry.ttl) {
        this.productCache.delete(key);
        cleanedCount++;
      }
    }

    if (cleanedCount > 0) {
      console.log(`[ProductService] Cleaned up ${cleanedCount} expired cache entries`);
    }
  }

  /**
   * Public cache management methods
   */
  clearCache(): void {
    this.productCache.clear();
    this.cacheService.clearAllCache();
    console.log('[ProductService] Cache cleared');
  }

  getCacheStats(): { size: number; hitRate: number; averageLoadTime: number } {
    return {
      size: this.productCache.size,
      hitRate: this.cacheHitRate(),
      averageLoadTime: this.averageLoadTime()
    };
  }

  /**
   * Get products from service worker cache when offline
   */
  private getProductsFromServiceWorker(params: ProductQueryParams): Observable<ProductResponse> {
    return new Observable(observer => {
      if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
        // Try to get data from service worker cache
        navigator.serviceWorker.controller.postMessage({
          type: 'GET_CACHED_PRODUCTS',
          payload: params
        });

        // Listen for response from service worker
        const messageHandler = (event: MessageEvent) => {
          if (event.data && event.data.type === 'CACHED_PRODUCTS_RESPONSE') {
            if (event.data.payload && event.data.payload.products) {
              const response = this.transformToProductResponse(event.data.payload.products, params);
              response.cached = true;
              response.performanceMetrics = {
                loadTime: 0,
                cacheHit: true,
                networkLatency: 0
              };
              observer.next(response);
              observer.complete();
            } else {
              // No cached data in service worker
              observer.next({
                products: [],
                total: 0,
                page: 1,
                hasMore: false,
                cached: true,
                performanceMetrics: {
                  loadTime: 0,
                  cacheHit: true,
                  networkLatency: 0
                }
              });
              observer.complete();
            }
            navigator.serviceWorker.removeEventListener('message', messageHandler);
          }
        };

        navigator.serviceWorker.addEventListener('message', messageHandler);

        // Timeout after 2 seconds
        setTimeout(() => {
          navigator.serviceWorker.removeEventListener('message', messageHandler);
          observer.next({
            products: [],
            total: 0,
            page: 1,
            hasMore: false,
            cached: true,
            performanceMetrics: {
              loadTime: 0,
              cacheHit: true,
              networkLatency: 0
            }
          });
          observer.complete();
        }, 2000);
      } else {
        // No service worker available
        observer.next({
          products: [],
          total: 0,
          page: 1,
          hasMore: false,
          cached: true,
          performanceMetrics: {
            loadTime: 0,
            cacheHit: true,
            networkLatency: 0
          }
        });
        observer.complete();
      }
    });
  }





  /**
   * Cleanup on service destruction
   */
  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
    this.workerService.terminate();

    // Clear all pending requests
    this.pendingRequests.clear();

    // Clear cache
    this.productCache.clear();

    console.log('[ProductService] Service destroyed and cleaned up');
  }
}
