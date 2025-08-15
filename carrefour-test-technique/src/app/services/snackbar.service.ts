import { Injectable, signal, computed } from '@angular/core';

export interface SnackbarConfig {
  message: string;
  type: 'success' | 'warning';
  duration?: number;
  showIcon?: boolean;
}

export interface SnackbarState {
  isVisible: boolean;
  message: string;
  type: 'success' | 'warning';
  showIcon: boolean;
}

@Injectable({
  providedIn: 'root'
})
export class SnackbarService {
  private _snackbarState = signal<SnackbarState>({
    isVisible: false,
    message: '',
    type: 'success',
    showIcon: true
  });

  // Public signals
  snackbarState = this._snackbarState.asReadonly();

  // Computed properties for Tailwind classes
  snackbarClasses = computed(() => {
    const baseClasses = 'fixed bottom-4 right-4 z-50 max-w-sm w-full bg-white border rounded-lg shadow-lg transform transition-all duration-300 ease-in-out';
    const typeClasses = this.getTypeClasses(this._snackbarState().type);
    const visibilityClasses = this._snackbarState().isVisible
      ? 'translate-y-0 opacity-100'
      : 'translate-y-full opacity-0';

    return `${baseClasses} ${typeClasses} ${visibilityClasses}`;
  });

  iconClasses = computed(() => {
    const baseClasses = 'flex-shrink-0 w-5 h-5';
    const typeClasses = this.getIconClasses(this._snackbarState().type);
    return `${baseClasses} ${typeClasses}`;
  });

  private getTypeClasses(type: string): string {
    switch (type) {
      case 'success':
        return 'border-green-200 bg-green-50 text-green-800';
      case 'warning':
        return 'border-yellow-200 bg-yellow-50 text-yellow-800';
      default:
        throw new Error(`Unsupported type: ${type}`);
    }
  }

  private getIconClasses(type: string): string {
    switch (type) {
      case 'success':
        return 'text-green-600';
      case 'warning':
        return 'text-yellow-600';
      default:
        throw new Error(`Unsupported type: ${type}`);
    }
  }

  show(config: SnackbarConfig): void {
    const snackbarConfig: SnackbarState = {
      isVisible: true,
      message: config.message,
      type: config.type,
      showIcon: config.showIcon ?? true
    };

    this._snackbarState.set(snackbarConfig);

    // Auto-hide after duration (default: 4000ms)
    const duration = config.duration ?? 4000;
    setTimeout(() => {
      this.hide();
    }, duration);
  }

  hide(): void {
    this._snackbarState.update(state => ({
      ...state,
      isVisible: false
    }));
  }

  // Convenience methods
  showSuccess(message: string, duration?: number): void {
    this.show({ message, type: 'success', duration });
  }

  showWarning(message: string, duration?: number): void {
    this.show({ message, type: 'warning', duration });
  }


  // Offline-specific methods
  showOfflineStatus(isOffline: boolean): void {
    if (isOffline) {
      this.show({
        message: 'You are currently offline. Some features may be limited.',
        type: 'warning',
        duration: 5000,
        showIcon: true
      });
    } else {
      this.show({
        message: 'Connection restored! You are back online.',
        type: 'success',
        duration: 3000,
        showIcon: true
      });
    }
  }
}



