import { HttpInterceptorFn, HttpRequest, HttpHandlerFn, HttpEvent, HttpResponse, HttpErrorResponse } from '@angular/common/http';
import { Observable, of } from 'rxjs';
import { tap, catchError } from 'rxjs/operators';

interface CacheEntry {
  data: any;
  timestamp: number;
  ttl: number;
  etag?: string;
  lastModified?: string;
}

interface CacheConfig {
  ttl: number; // Time to live in milliseconds
  maxSize: number; // Maximum number of cache entries
  strategy: 'freshness' | 'performance'; // Cache strategy
}

// Cache storage (in a real app, this could be moved to a service)
const cache = new Map<string, CacheEntry>();

// Enhanced cache configuration for better offline support
const cacheConfigs: { [key: string]: CacheConfig } = {
  'products': {
    ttl: 30 * 60 * 1000, // 30 minutes - longer TTL for offline access
    maxSize: 200, // Larger cache for products
    strategy: 'performance' // Prioritize performance for offline scenarios
  },
  'categories': {
    ttl: 24 * 60 * 60 * 1000, // 24 hours - categories change less frequently
    maxSize: 100, // Larger cache for categories
    strategy: 'performance'
  },
  'cart': {
    ttl: 24 * 60 * 60 * 1000, // 1 day
    maxSize: 20, // Smaller cache for cart
    strategy: 'performance'
  }
};

// Default cache config
const defaultConfig: CacheConfig = {
  ttl: 15 * 60 * 1000, // 15 minutes - increased default TTL
  maxSize: 100, // Increased default cache size
  strategy: 'performance' // Default to performance strategy
};

export const cachingInterceptor: HttpInterceptorFn = (
  request: HttpRequest<unknown>,
  next: HttpHandlerFn
): Observable<HttpEvent<unknown>> => {
  // Only cache GET requests
  if (request.method !== 'GET') {
    return next(request);
  }

  const cacheKey = generateCacheKey(request);
  const config = getCacheConfig(request.url);

  // Check if we have a valid cached response
  const cachedResponse = getCachedResponse(cacheKey, config);
  if (cachedResponse) {
    console.log(`[Cache] Returning cached response for: ${request.url}`);
    return of(new HttpResponse({
      body: cachedResponse.data,
      status: 200,
      statusText: 'OK (Cached)'
    }));
  }

  // If no cache, proceed with the request and cache the response
  return next(request).pipe(
    tap((event) => {
      if (event instanceof HttpResponse) {
        cacheResponse(cacheKey, event, config);
      }
    }),
    catchError((error: HttpErrorResponse) => {
      // On error, try to return cached data if available (even if expired for offline scenarios)
      const cachedResponse = getCachedResponse(cacheKey, config, true); // Allow expired cache for offline
      if (cachedResponse) {
        console.log(`[Cache] Returning cached response due to error (offline fallback): ${request.url}`);
        return of(new HttpResponse({
          body: cachedResponse.data,
          status: 200,
          statusText: 'OK (Offline Cache)'
        }));
      }
      throw error;
    })
  );
};

function generateCacheKey(request: HttpRequest<unknown>): string {
  // Create a unique cache key based on URL and query parameters
  const url = request.url;
  const params = request.params.toString();
  return `${url}?${params}`;
}

function getCacheConfig(url: string): CacheConfig {
  // Determine cache configuration based on URL pattern
  if (url.includes('/products')) {
    return cacheConfigs['products'];
  } else if (url.includes('/categories')) {
    return cacheConfigs['categories'];
  } else if (url.includes('/cart')) {
    return cacheConfigs['cart'];
  }
  return defaultConfig;
}

function getCachedResponse(cacheKey: string, config: CacheConfig, allowExpired: boolean = false): any | null {
  const entry = cache.get(cacheKey);

  if (!entry) {
    return null;
  }

  const now = Date.now();
  const isExpired = (now - entry.timestamp) > config.ttl;

  if (isExpired && !allowExpired) {
    // Remove expired entry only if not allowing expired cache
    cache.delete(cacheKey);
    return null;
  }

  return entry;
}

function cacheResponse(cacheKey: string, response: HttpResponse<unknown>, config: CacheConfig): void {
  // Don't cache error responses
  if (response.status >= 400) {
    return;
  }

  // Check cache size limit
  if (cache.size >= config.maxSize) {
    evictOldestEntries();
  }

  const entry: CacheEntry = {
    data: response.body,
    timestamp: Date.now(),
    ttl: config.ttl,
    etag: response.headers.get('ETag') || undefined,
    lastModified: response.headers.get('Last-Modified') || undefined
  };

  cache.set(cacheKey, entry);
  console.log(`[Cache] Cached response for: ${cacheKey} with TTL: ${config.ttl}ms`);
}

function evictOldestEntries(): void {
  // Remove oldest entries when cache is full
  const entries = Array.from(cache.entries());
  entries.sort((a, b) => a[1].timestamp - b[1].timestamp);

  // Remove 20% of oldest entries
  const entriesToRemove = Math.ceil(entries.length * 0.2);
  for (let i = 0; i < entriesToRemove; i++) {
    cache.delete(entries[i][0]);
  }

  console.log(`[Cache] Evicted ${entriesToRemove} old entries`);
}

// Export cache management functions for external use
export function clearCache(): void {
  cache.clear();
  console.log('[Cache] Cache cleared');
}

export function clearCacheByPattern(pattern: string): void {
  const keysToDelete: string[] = [];

  for (const key of cache.keys()) {
    if (key.includes(pattern)) {
      keysToDelete.push(key);
    }
  }

  keysToDelete.forEach(key => cache.delete(key));
  console.log(`[Cache] Cleared ${keysToDelete.length} entries matching pattern: ${pattern}`);
}

export function getCacheStats(): { size: number; entries: Array<{ key: string; age: number; ttl: number }> } {
  const now = Date.now();
  const entries = Array.from(cache.entries()).map(([key, entry]) => ({
    key,
    age: now - entry.timestamp,
    ttl: entry.ttl
  }));

  return {
    size: cache.size,
    entries
  };
}

export function invalidateCache(url: string): void {
  const pattern = url.split('?')[0]; // Remove query parameters
  clearCacheByPattern(pattern);
}

export function preloadCache(url: string, data: any, ttl: number = 15 * 60 * 1000): void {
  const cacheKey = url;
  const entry: CacheEntry = {
    data,
    timestamp: Date.now(),
    ttl
  };

  cache.set(cacheKey, entry);
  console.log(`[Cache] Preloaded data for: ${url} with TTL: ${ttl}ms`);
}

// New function to check if we have cached data for offline scenarios
export function hasCachedData(pattern: string): boolean {
  for (const key of cache.keys()) {
    if (key.includes(pattern)) {
      const entry = cache.get(key);
      if (entry && entry.data) {
        return true;
      }
    }
  }
  return false;
}

// New function to get all cached products for offline scenarios
export function getCachedProducts(): any[] {
  const products: any[] = [];

  for (const [key, entry] of cache.entries()) {
    if (key.includes('/products') && entry.data) {
      if (Array.isArray(entry.data)) {
        products.push(...entry.data);
      } else if (entry.data.products && Array.isArray(entry.data.products)) {
        products.push(...entry.data.products);
      }
    }
  }

  return products;
}
