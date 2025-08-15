import { Injectable } from '@angular/core';
import { environment } from '../../environments/environment';

export interface PerformanceMetadata {
  [key: string]: any;
}

export interface PerformanceMeasure {
  id: string;
  label: string;
  startTime: number;
  endTime?: number;
  duration?: number;
  metadata?: PerformanceMetadata;
}

@Injectable({
  providedIn: 'root'
})
export class PerformanceService {
  private readonly measures = new Map<string, PerformanceMeasure>();
  private readonly performanceMetrics: PerformanceMeasure[] = [];

  /**
   * Start measuring performance for a given operation
   * @param performanceId Unique identifier for the performance measurement
   * @param label Human-readable label for the measurement
   * @param metadata Optional metadata to associate with the measurement
   */
  startMeasure(performanceId: string, label: string, metadata?: PerformanceMetadata): void {
    // Create performance mark
    const markName = `${performanceId}_start`;
    performance.mark(markName);

    // Store measure information
    const measure: PerformanceMeasure = {
      id: performanceId,
      label,
      startTime: performance.now(),
      metadata
    };

    this.measures.set(performanceId, measure);

    // Log start of measurement in development
    if (this.isDevelopmentMode()) {
      console.log(`[Performance] Started measuring: ${label}`, { performanceId, metadata });
    }
  }

  /**
   * End measuring performance for a given operation
   * @param performanceId Unique identifier for the performance measurement
   * @param metadata Optional metadata to include when ending the measurement
   */
  endMeasure(performanceId: string, metadata?: PerformanceMetadata): void {
    const measure = this.measures.get(performanceId);

    if (!measure) {
      console.warn(`[Performance] No measure found for ID: ${performanceId}`);
      return;
    }

    // Create performance mark
    const endMarkName = `${performanceId}_end`;
    performance.mark(endMarkName);

    // Create performance measure
    const startMarkName = `${performanceId}_start`;
    try {
      performance.measure(performanceId, startMarkName, endMarkName);
    } catch (error) {
      console.warn(`[Performance] Could not create measure for ${performanceId}:`, error);
    }

    // Calculate duration and finalize measure
    const endTime = performance.now();
    const duration = endTime - measure.startTime;

    const finalMeasure: PerformanceMeasure = {
      ...measure,
      endTime,
      duration,
      metadata: { ...measure.metadata, ...metadata }
    };

    // Store completed measure
    this.measures.delete(performanceId);
    this.performanceMetrics.push(finalMeasure);

    // Log completion in development
    if (this.isDevelopmentMode()) {
      console.log(`[Performance] Completed: ${finalMeasure.label}`, {
        performanceId,
        duration: `${duration.toFixed(2)}ms`,
        metadata: finalMeasure.metadata
      });
    }

    // Clean up old metrics to prevent memory leaks
    this.cleanupOldMetrics();
  }

  /**
   * Get all performance metrics
   */
  getMetrics(): PerformanceMeasure[] {
    return [...this.performanceMetrics];
  }

  /**
   * Get metrics for a specific operation
   * @param performanceId The performance ID to filter by
   */
  getMetricsById(performanceId: string): PerformanceMeasure[] {
    return this.performanceMetrics.filter(metric => metric.id === performanceId);
  }

  /**
   * Get average duration for a specific operation
   * @param performanceId The performance ID to calculate average for
   */
  getAverageDuration(performanceId: string): number {
    const metrics = this.getMetricsById(performanceId);
    if (metrics.length === 0) return 0;

    const totalDuration = metrics.reduce((sum, metric) => sum + (metric.duration || 0), 0);
    return totalDuration / metrics.length;
  }

  /**
   * Get performance summary for all operations
   */
  getPerformanceSummary(): Record<string, { count: number; averageDuration: number; totalDuration: number }> {
    const summary: Record<string, { count: number; averageDuration: number; totalDuration: number }> = {};

    this.performanceMetrics.forEach(metric => {
      if (!summary[metric.id]) {
        summary[metric.id] = { count: 0, averageDuration: 0, totalDuration: 0 };
      }

      const entry = summary[metric.id];
      entry.count++;
      entry.totalDuration += metric.duration || 0;
      entry.averageDuration = entry.totalDuration / entry.count;
    });

    return summary;
  }

  /**
   * Clear all performance metrics
   */
  clearMetrics(): void {
    this.performanceMetrics.length = 0;
    this.measures.clear();

    // Clear performance marks and measures
    performance.clearMarks();
    performance.clearMeasures();
  }

  /**
   * Check if a measure is currently in progress
   * @param performanceId The performance ID to check
   */
  isMeasuring(performanceId: string): boolean {
    return this.measures.has(performanceId);
  }

  /**
   * Get current memory usage if available
   */
  getMemoryUsage(): { used: number; total: number; limit: number } | null {
    if ('memory' in performance) {
      const memory = (performance as any).memory;
      return {
        used: memory.usedJSHeapSize,
        total: memory.totalJSHeapSize,
        limit: memory.jsHeapSizeLimit
      };
    }
    return null;
  }

  /**
   * Get navigation timing information
   */
  getNavigationTiming(): PerformanceNavigationTiming | null {
    const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming;
    return navigation || null;
  }

  /**
   * Clean up old metrics to prevent memory leaks
   */
  private cleanupOldMetrics(): void {
    const maxMetrics = 1000; // Keep only last 1000 metrics
    if (this.performanceMetrics.length > maxMetrics) {
      this.performanceMetrics.splice(0, this.performanceMetrics.length - maxMetrics);
    }
  }

  /**
   * Check if running in development mode
   */
  private isDevelopmentMode(): boolean {
    return !environment.production;
  }
}
