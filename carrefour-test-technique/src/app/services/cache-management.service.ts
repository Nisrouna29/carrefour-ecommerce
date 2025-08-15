import { Injectable, inject } from '@angular/core';
import { clearCache, clearCacheByPattern, getCacheStats, invalidateCache, preloadCache } from '../interceptors/caching.interceptor';

export interface CacheStats {
  size: number;
  entries: Array<{
    key: string;
    age: number;
    ttl: number;
  }>;
}

export interface CacheMetrics {
  hitRate: number;
  missRate: number;
  totalRequests: number;
  cachedResponses: number;
  averageResponseTime: number;
}

@Injectable({
  providedIn: 'root'
})
export class CacheManagementService {
  private requestCount = 0;
  private cacheHits = 0;
  private cacheMisses = 0;
  private responseTimes: number[] = [];

  /**
   * Clear entire cache
   */
  clearAllCache(): void {
    clearCache();
    this.resetMetrics();
  }

  /**
   * Clear cache by URL pattern
   */
  clearCacheByPattern(pattern: string): void {
    clearCacheByPattern(pattern);
  }

  /**
   * Get cache statistics
   */
  getCacheStats(): CacheStats {
    return getCacheStats();
  }

  /**
   * Invalidate cache for specific URL
   */
  invalidateCache(url: string): void {
    invalidateCache(url);
  }

  /**
   * Preload data into cache
   */
  preloadData(url: string, data: any, ttl: number = 5 * 60 * 1000): void {
    preloadCache(url, data, ttl);
  }

  /**
   * Get cache performance metrics
   */
  getCacheMetrics(): CacheMetrics {
    const totalRequests = this.requestCount;
    const hitRate = totalRequests > 0 ? (this.cacheHits / totalRequests) * 100 : 0;
    const missRate = totalRequests > 0 ? (this.cacheMisses / totalRequests) * 100 : 0;
    const averageResponseTime = this.responseTimes.length > 0
      ? this.responseTimes.reduce((sum, time) => sum + time, 0) / this.responseTimes.length
      : 0;

    return {
      hitRate: Math.round(hitRate * 100) / 100,
      missRate: Math.round(missRate * 100) / 100,
      totalRequests,
      cachedResponses: this.cacheHits,
      averageResponseTime: Math.round(averageResponseTime * 100) / 100
    };
  }

  /**
   * Record cache hit
   */
  recordCacheHit(): void {
    this.cacheHits++;
    this.requestCount++;
  }

  /**
   * Record cache miss
   */
  recordCacheMiss(): void {
    this.cacheMisses++;
    this.requestCount++;
  }

  /**
   * Record response time
   */
  recordResponseTime(responseTime: number): void {
    this.responseTimes.push(responseTime);

    // Keep only last 100 response times for performance
    if (this.responseTimes.length > 100) {
      this.responseTimes.shift();
    }
  }

  /**
   * Reset performance metrics
   */
  resetMetrics(): void {
    this.requestCount = 0;
    this.cacheHits = 0;
    this.cacheMisses = 0;
    this.responseTimes = [];
  }

  /**
   * Get cache health status
   */
  getCacheHealth(): { status: 'healthy' | 'warning' | 'critical'; message: string } {
    const stats = this.getCacheStats();
    const metrics = this.getCacheMetrics();

    if (stats.size === 0) {
      return { status: 'warning', message: 'Cache is empty' };
    }

    if (metrics.hitRate < 50) {
      return { status: 'warning', message: 'Low cache hit rate' };
    }

    if (stats.size > 100) {
      return { status: 'warning', message: 'Cache size is large' };
    }

    if (metrics.averageResponseTime > 1000) {
      return { status: 'critical', message: 'High response time detected' };
    }

    return { status: 'healthy', message: 'Cache is performing well' };
  }

  /**
   * Optimize cache based on current performance
   */
  optimizeCache(): void {
    const stats = this.getCacheStats();
    const metrics = this.getCacheMetrics();

    // If hit rate is low, clear old entries
    if (metrics.hitRate < 30) {
      this.clearAllCache();
    }

    // If cache is too large, clear by pattern
    if (stats.size > 80) {
      this.clearCacheByPattern('/products');
    }
  }

  /**
   * Export cache data for debugging
   */
  exportCacheData(): string {
    const stats = this.getCacheStats();
    const metrics = this.getCacheMetrics();
    const health = this.getCacheHealth();

    return JSON.stringify({
      timestamp: new Date().toISOString(),
      stats,
      metrics,
      health,
      userAgent: navigator.userAgent,
      url: window.location.href
    }, null, 2);
  }


}
