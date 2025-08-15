import { Injectable, signal, OnDestroy } from '@angular/core';
import { Observable, Subject } from 'rxjs';

export interface NetworkInfo {
  isOnline: boolean;
  effectiveType?: string;
  downlink?: number;
  rtt?: number;
  saveData?: boolean;
}

@Injectable({
  providedIn: 'root'
})
export class NetworkService implements OnDestroy {
  private onlineStatus = signal<boolean>(navigator.onLine);
  private networkInfo = signal<NetworkInfo>({ isOnline: navigator.onLine });
  private networkStatusSubject = new Subject<boolean>();

  constructor() {
    this.initializeNetworkMonitoring();
  }

  /**
   * Get current online status
   */
  get isOnline(): boolean {
    return this.onlineStatus();
  }

  /**
   * Get current network information
   */
  get networkState(): NetworkInfo {
    return this.networkInfo();
  }

  /**
   * Observable for online status changes
   */
  get onlineStatus$() {
    return this.onlineStatus.asReadonly();
  }

  /**
   * Observable for network info changes
   */
  get networkInfo$() {
    return this.networkInfo.asReadonly();
  }

  /**
   * Observable for network status changes (online/offline)
   */
  get networkStatusChanges$(): Observable<boolean> {
    return this.networkStatusSubject.asObservable();
  }

  /**
   * Check if currently offline
   */
  get isOffline(): boolean {
    return !this.onlineStatus();
  }

  /**
   * Initialize network monitoring
   */
  private initializeNetworkMonitoring(): void {
    // Listen for online/offline events
    window.addEventListener('online', this.handleOnline.bind(this));
    window.addEventListener('offline', this.handleOffline.bind(this));

    // Monitor network information if available
    if ('connection' in navigator) {
      const connection = (navigator as any).connection;

      connection.addEventListener('change', this.handleNetworkChange.bind(this));

      // Set initial network info
      this.updateNetworkInfo();
    }
  }

  /**
   * Handle online event
   */
  private handleOnline(): void {
    this.onlineStatus.set(true);
    this.networkInfo.set({ isOnline: true });
    this.networkStatusSubject.next(true);
    console.log('[NetworkService] Connection restored');
  }

  /**
   * Handle offline event
   */
  private handleOffline(): void {
    this.onlineStatus.set(false);
    this.networkInfo.set({ isOnline: false });
    this.networkStatusSubject.next(false);
    console.log('[NetworkService] Connection lost');
  }

  /**
   * Handle network information changes
   */
  private handleNetworkChange(): void {
    this.updateNetworkInfo();
  }

  /**
   * Update network information
   */
  private updateNetworkInfo(): void {
    if ('connection' in navigator) {
      const connection = (navigator as any).connection;

      this.networkInfo.set({
        isOnline: this.onlineStatus(),
        effectiveType: connection.effectiveType,
        downlink: connection.downlink,
        rtt: connection.rtt,
        saveData: connection.saveData
      });
    } else {
      this.networkInfo.set({
        isOnline: this.onlineStatus()
      });
    }
  }

  /**
   * Check if we should use cached data (offline or slow connection)
   */
  shouldUseCache(): boolean {
    if (this.isOffline) {
      return true;
    }

    const info = this.networkInfo();
    if (info.effectiveType === 'slow-2g' || info.effectiveType === '2g') {
      return true;
    }

    if (info.downlink && info.downlink < 1) { // Less than 1 Mbps
      return true;
    }

    // Also check if we're in a poor network condition
    if (info.rtt && info.rtt > 200) { // More than 200ms RTT
      return true;
    }

    return false;
  }


  isPoorNetwork(): boolean {
    if (this.isOffline) {
      return true;
    }

    const info = this.networkInfo();

    // Check for slow network types
    if (info.effectiveType === 'slow-2g' || info.effectiveType === '2g' || info.effectiveType === '3g') {
      return true;
    }

    // Check for low bandwidth
    if (info.downlink && info.downlink < 2) { // Less than 2 Mbps
      return true;
    }

    // Check for high latency
    if (info.rtt && info.rtt > 150) { // More than 150ms RTT
      return true;
    }

    return false;
  }


  /**
   * Get network quality indicator
   */
  getNetworkQuality(): 'excellent' | 'good' | 'fair' | 'poor' {
    if (this.isOffline) {
      return 'poor';
    }

    const info = this.networkInfo();

    if (info.effectiveType === '4g' && info.downlink && info.downlink > 10) {
      return 'excellent';
    }

    if (info.effectiveType === '4g' || (info.downlink && info.downlink > 5)) {
      return 'good';
    }

    if (info.effectiveType === '3g' || (info.downlink && info.downlink > 1)) {
      return 'fair';
    }

    return 'poor';
  }

  ngOnDestroy(): void {
    window.removeEventListener('online', this.handleOnline.bind(this));
    window.removeEventListener('offline', this.handleOffline.bind(this));

    if ('connection' in navigator) {
      const connection = (navigator as any).connection;
      connection.removeEventListener('change', this.handleNetworkChange.bind(this));
    }

    // Clean up the subject
    this.networkStatusSubject.complete();
  }
}

