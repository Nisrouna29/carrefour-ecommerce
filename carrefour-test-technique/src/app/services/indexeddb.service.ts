import { Injectable } from '@angular/core';
import { Observable, from, of, throwError } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';

export interface IndexedDBConfig {
  name: string;
  version: number;
  stores: StoreConfig[];
}

export interface StoreConfig {
  name: string;
  keyPath: string;
  indexes?: IndexConfig[];
}

export interface IndexConfig {
  name: string;
  keyPath: string;
  options?: IDBIndexParameters;
}

@Injectable({
  providedIn: 'root'
})
export class IndexedDBService {
  private dbName = 'CarrefourAppDB';
  private dbVersion = 1;
  private db: IDBDatabase | null = null;
  private initPromise: Promise<boolean> | null = null;

  private readonly stores: StoreConfig[] = [
    {
      name: 'products',
      keyPath: 'id',
      indexes: [
        { name: 'category', keyPath: 'category' },
        { name: 'title', keyPath: 'title' },
        { name: 'price', keyPath: 'price' }
      ]
    },
    {
      name: 'categories',
      keyPath: 'name'
    },
    {
      name: 'cart',
      keyPath: 'id'
    }
  ];

  constructor() {
    // Automatically initialize IndexedDB when service is created
    this.initPromise = this.openDatabase();
    this.initPromise.then(success => {
      if (success) {
        console.log('[IndexedDB] Database initialized successfully in constructor');
      } else {
        console.error('[IndexedDB] Failed to initialize database in constructor');
      }
    }).catch(error => {
      console.error('[IndexedDB] Error initializing database in constructor:', error);
    });
  }

  /**
   * Initialize IndexedDB
   */
  initializeDB(): Observable<boolean> {
    if (this.initPromise) {
      return from(this.initPromise);
    }
    this.initPromise = this.openDatabase();
    return from(this.initPromise);
  }

  /**
   * Open database connection
   */
  private openDatabase(): Promise<boolean> {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(this.dbName, this.dbVersion);

      request.onerror = () => {
        console.error('[IndexedDB] Failed to open database:', request.error);
        reject(request.error);
      };

      request.onsuccess = () => {
        this.db = request.result;
        console.log('[IndexedDB] Database opened successfully');
        resolve(true);
      };

      request.onupgradeneeded = (event) => {
        const db = (event.target as IDBOpenDBRequest).result;
        this.createStores(db);
      };
    });
  }

  /**
   * Create database stores
   */
  private createStores(db: IDBDatabase): void {
    this.stores.forEach(storeConfig => {
      if (!db.objectStoreNames.contains(storeConfig.name)) {
        const store = db.createObjectStore(storeConfig.name, { keyPath: storeConfig.keyPath });

        // Create indexes
        if (storeConfig.indexes) {
          storeConfig.indexes.forEach(indexConfig => {
            store.createIndex(indexConfig.name, indexConfig.keyPath, indexConfig.options);
          });
        }

        console.log(`[IndexedDB] Created store: ${storeConfig.name}`);
      }
    });
  }

  /**
   * Store products in IndexedDB
   */
  storeProducts(products: any[]): Observable<boolean> {
    if (!this.db) {
      return throwError(() => new Error('Database not initialized'));
    }

    return from(this.addProductsToStore(products));
  }

  /**
   * Add products to the store
   */
  private addProductsToStore(products: any[]): Promise<boolean> {
    return new Promise((resolve, reject) => {
      if (!this.db) {
        reject(new Error('Database not initialized'));
        return;
      }

      const transaction = this.db.transaction(['products'], 'readwrite');
      const store = transaction.objectStore('products');

      // Clear existing products first
      const clearRequest = store.clear();

      clearRequest.onsuccess = () => {
        let completed = 0;
        let hasError = false;

        products.forEach(product => {
          const addRequest = store.add(product);

          addRequest.onsuccess = () => {
            completed++;
            if (completed === products.length && !hasError) {
              console.log(`[IndexedDB] Stored ${products.length} products successfully`);
              resolve(true);
            }
          };

          addRequest.onerror = () => {
            hasError = true;
            console.error('[IndexedDB] Failed to store product:', addRequest.error);
            reject(addRequest.error);
          };
        });
      };

      clearRequest.onerror = () => {
        console.error('[IndexedDB] Failed to clear products store:', clearRequest.error);
        reject(clearRequest.error);
      };

      transaction.onerror = () => {
        console.error('[IndexedDB] Transaction failed:', transaction.error);
        reject(transaction.error);
      };
    });
  }

  /**
   * Get all products from IndexedDB
   */
  getProducts(): Observable<any[]> {
    if (!this.db && this.initPromise) {
      console.log('[IndexedDB] Database initializing, waiting for completion...');
      return from(this.initPromise).pipe(
        switchMap(success => {
          if (success) {
            return from(this.getAllProducts());
          } else {
            return throwError(() => new Error('Failed to initialize database'));
          }
        }),
        catchError(error => {
          console.error('[IndexedDB] Error waiting for database initialization:', error);
          return throwError(() => error);
        })
      );
    } else if (!this.db) {
      console.log('[IndexedDB] Database not initialized, attempting to initialize...');
      return this.initializeDB().pipe(
        switchMap(success => {
          if (success) {
            return from(this.getAllProducts());
          } else {
            return throwError(() => new Error('Failed to initialize database'));
          }
        }),
        catchError(error => {
          console.error('[IndexedDB] Error initializing database for getProducts:', error);
          return throwError(() => error);
        })
      );
    }

    return from(this.getAllProducts());
  }

  /**
   * Get all products from the store
   */
  private getAllProducts(): Promise<any[]> {
    return new Promise((resolve, reject) => {
      if (!this.db) {
        reject(new Error('Database not initialized'));
        return;
      }

      const transaction = this.db.transaction(['products'], 'readonly');
      const store = transaction.objectStore('products');
      const request = store.getAll();

      request.onsuccess = () => {
        console.log(`[IndexedDB] Retrieved ${request.result.length} products from cache`);
        resolve(request.result);
      };

      request.onerror = () => {
        console.error('[IndexedDB] Failed to get products:', request.error);
        reject(request.error);
      };
    });
  }

  /**
   * Get products by category from IndexedDB
   */
  getProductsByCategory(category: string): Observable<any[]> {
    if (!this.db) {
      return throwError(() => new Error('Database not initialized'));
    }

    return from(this.getProductsByCategoryFromStore(category));
  }

  /**
   * Get products by category from the store
   */
  private getProductsByCategoryFromStore(category: string): Promise<any[]> {
    return new Promise((resolve, reject) => {
      if (!this.db) {
        reject(new Error('Database not initialized'));
        return;
      }

      const transaction = this.db.transaction(['products'], 'readonly');
      const store = transaction.objectStore('products');
      const index = store.index('category');
      const request = index.getAll(category);

      request.onsuccess = () => {
        console.log(`[IndexedDB] Retrieved ${request.result.length} products for category: ${category}`);
        resolve(request.result);
      };

      request.onerror = () => {
        console.error('[IndexedDB] Failed to get products by category:', request.error);
        reject(request.error);
      };
    });
  }

  /**
   * Search products in IndexedDB
   */
  searchProducts(query: string): Observable<any[]> {
    if (!this.db) {
      return throwError(() => new Error('Database not initialized'));
    }

    return from(this.searchProductsInStore(query));
  }

  /**
   * Search products in the store
   */
  private searchProductsInStore(query: string): Promise<any[]> {
    return new Promise((resolve, reject) => {
      if (!this.db) {
        reject(new Error('Database not initialized'));
        return;
      }

      const transaction = this.db.transaction(['products'], 'readonly');
      const store = transaction.objectStore('products');
      const request = store.getAll();

      request.onsuccess = () => {
        const products = request.result;
        const searchTerm = query.toLowerCase().trim();

        const filteredProducts = products.filter(product =>
          product.title.toLowerCase().includes(searchTerm) ||
          product.description.toLowerCase().includes(searchTerm) ||
          product.category.toLowerCase().includes(searchTerm)
        );

        console.log(`[IndexedDB] Found ${filteredProducts.length} products matching: ${query}`);
        resolve(filteredProducts);
      };

      request.onerror = () => {
        console.error('[IndexedDB] Failed to search products:', request.error);
        reject(request.error);
      };
    });
  }

  /**
   * Store categories in IndexedDB
   */
  storeCategories(categories: string[]): Observable<boolean> {
    if (!this.db) {
      return throwError(() => new Error('Database not initialized'));
    }

    return from(this.addCategoriesToStore(categories));
  }

  /**
   * Add categories to the store
   */
  private addCategoriesToStore(categories: string[]): Promise<boolean> {
    return new Promise((resolve, reject) => {
      if (!this.db) {
        reject(new Error('Database not initialized'));
        return;
      }

      const transaction = this.db.transaction(['categories'], 'readwrite');
      const store = transaction.objectStore('categories');

      // Clear existing categories first
      const clearRequest = store.clear();

      clearRequest.onsuccess = () => {
        let completed = 0;
        let hasError = false;

        categories.forEach(category => {
          const addRequest = store.add({ name: category });

          addRequest.onsuccess = () => {
            completed++;
            if (completed === categories.length && !hasError) {
              console.log(`[IndexedDB] Stored ${categories.length} categories successfully`);
              resolve(true);
            }
          };

          addRequest.onerror = () => {
            hasError = true;
            console.error('[IndexedDB] Failed to store category:', addRequest.error);
            reject(addRequest.error);
          };
        });
      };

      clearRequest.onerror = () => {
        console.error('[IndexedDB] Failed to clear categories store:', clearRequest.error);
        reject(clearRequest.error);
      };
    });
  }

  /**
   * Get categories from IndexedDB
   */
  getCategories(): Observable<string[]> {
    if (!this.db) {
      return throwError(() => new Error('Database not initialized'));
    }

    return from(this.getAllCategories());
  }

  /**
   * Get all categories from the store
   */
  private getAllCategories(): Promise<string[]> {
    return new Promise((resolve, reject) => {
      if (!this.db) {
        reject(new Error('Database not initialized'));
        return;
      }

      const transaction = this.db.transaction(['categories'], 'readonly');
      const store = transaction.objectStore('categories');
      const request = store.getAll();

      request.onsuccess = () => {
        const categories = request.result.map(item => item.name);
        console.log(`[IndexedDB] Retrieved ${categories.length} categories from cache`);
        resolve(categories);
      };

      request.onerror = () => {
        console.error('[IndexedDB] Failed to get categories:', request.error);
        reject(request.error);
      };
    });
  }

  /**
   * Check if database has data
   */
  hasData(): Observable<boolean> {
    if (!this.db && this.initPromise) {
      console.log('[IndexedDB] Database initializing, waiting for completion...');
      return from(this.initPromise).pipe(
        switchMap(success => {
          if (success) {
            return from(this.checkDataExists());
          } else {
            return of(false);
          }
        }),
        catchError(error => {
          console.error('[IndexedDB] Error waiting for database initialization:', error);
          return of(false);
        })
      );
    } else if (!this.db) {
      console.log('[IndexedDB] Database not initialized, attempting to initialize...');
      return this.initializeDB().pipe(
        switchMap(success => {
          if (success) {
            return from(this.checkDataExists());
          } else {
            return of(false);
          }
        }),
        catchError(error => {
          console.error('[IndexedDB] Error initializing database for hasData check:', error);
          return of(false);
        })
      );
    }

    return from(this.checkDataExists());
  }

  /**
   * Check if data exists in the database
   */
  private checkDataExists(): Promise<boolean> {
    return new Promise((resolve) => {
      if (!this.db) {
        resolve(false);
        return;
      }

      const transaction = this.db.transaction(['products'], 'readonly');
      const store = transaction.objectStore('products');
      const request = store.count();

      request.onsuccess = () => {
        resolve(request.result > 0);
      };

      request.onerror = () => {
        resolve(false);
      };
    });
  }

  /**
   * Clear all data from IndexedDB
   */
  clearAllData(): Observable<boolean> {
    if (!this.db) {
      return of(false);
    }

    return from(this.clearDatabase());
  }

  /**
   * Clear the database
   */
  private clearDatabase(): Promise<boolean> {
    return new Promise((resolve, reject) => {
      if (!this.db) {
        resolve(false);
        return;
      }

      const transaction = this.db.transaction(this.stores.map(s => s.name), 'readwrite');
      let completed = 0;
      let hasError = false;

      this.stores.forEach(storeConfig => {
        const store = transaction.objectStore(storeConfig.name);
        const clearRequest = store.clear();

        clearRequest.onsuccess = () => {
          completed++;
          if (completed === this.stores.length && !hasError) {
            console.log('[IndexedDB] All data cleared successfully');
            resolve(true);
          }
        };

        clearRequest.onerror = () => {
          hasError = true;
          console.error(`[IndexedDB] Failed to clear store: ${storeConfig.name}`, clearRequest.error);
          reject(clearRequest.error);
        };
      });

      transaction.onerror = () => {
        console.error('[IndexedDB] Failed to clear database:', transaction.error);
        reject(transaction.error);
      };
    });
  }

  /**
   * Get database statistics
   */
  getStats(): Observable<{ products: number; categories: number; totalSize: number }> {
    if (!this.db && this.initPromise) {
      console.log('[IndexedDB] Database initializing, waiting for completion...');
      return from(this.initPromise).pipe(
        switchMap(success => {
          if (success) {
            return from(this.getDatabaseStats());
          } else {
            return of({ products: 0, categories: 0, totalSize: 0 });
          }
        }),
        catchError(error => {
          console.error('[IndexedDB] Error waiting for database initialization:', error);
          return of({ products: 0, categories: 0, totalSize: 0 });
        })
      );
    } else if (!this.db) {
      console.log('[IndexedDB] Database not initialized, attempting to initialize...');
      return this.initializeDB().pipe(
        switchMap(success => {
          if (success) {
            return from(this.getDatabaseStats());
          } else {
            return of({ products: 0, categories: 0, totalSize: 0 });
          }
        }),
        catchError(error => {
          console.error('[IndexedDB] Error initializing database for getStats:', error);
          return of({ products: 0, categories: 0, totalSize: 0 });
        })
      );
    }

    return from(this.getDatabaseStats());
  }

  /**
   * Get database statistics
   */
  private getDatabaseStats(): Promise<{ products: number; categories: number; totalSize: number }> {
    return new Promise((resolve) => {
      if (!this.db) {
        resolve({ products: 0, categories: 0, totalSize: 0 });
        return;
      }

      const transaction = this.db.transaction(['products', 'categories'], 'readonly');
      const productsStore = transaction.objectStore('products');
      const categoriesStore = transaction.objectStore('categories');

      const productsRequest = productsStore.count();
      const categoriesRequest = categoriesStore.count();

      let productsCount = 0;
      let categoriesCount = 0;

      productsRequest.onsuccess = () => {
        productsCount = productsRequest.result;
        if (categoriesCount !== undefined) {
          resolve({ products: productsCount, categories: categoriesCount, totalSize: productsCount + categoriesCount });
        }
      };

      categoriesRequest.onsuccess = () => {
        categoriesCount = categoriesRequest.result;
        if (productsCount !== undefined) {
          resolve({ products: productsCount, categories: categoriesCount, totalSize: productsCount + categoriesCount });
        }
      };
    });
  }
}
