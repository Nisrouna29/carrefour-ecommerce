import { Injectable } from '@angular/core';
import { Observable, Subject } from 'rxjs';

export interface WorkerMessage {
  type: string;
  payload?: any;
}

export interface WorkerResponse {
  type: string;
  result?: any;
  error?: any;
}

@Injectable({
  providedIn: 'root'
})
export class WorkerService {
  private worker: Worker | null = null;
  private messageSubject = new Subject<WorkerResponse>();

  constructor() {
    this.initializeWorker();
  }

  private initializeWorker(): void {
    if (typeof Worker !== 'undefined') {
      // Create worker using blob to avoid path resolution issues
      const workerCode = `
        // Handle messages from the main thread
        addEventListener('message', ({ data }) => {
          // Process the message data
          if (data && data.type) {
            // Handle different message types
          }
        });

        // Example data processing function
        function processData(data) {
          return {
            processed: true,
            timestamp: Date.now(),
            data: data
          };
        }

        // Example heavy computation function
        function performHeavyComputation(input) {
          let result = 0;
          for (let i = 0; i < 1000000; i++) {
            result += Math.sqrt(i) * Math.sin(i);
          }

          return {
            result: result,
            input: input,
            timestamp: Date.now()
          };
        }

        // Handle errors
        addEventListener('error', (error) => {
          console.error('Worker error:', error);
        });
      `;

      const blob = new Blob([workerCode], { type: 'application/javascript' });
      this.worker = new Worker(URL.createObjectURL(blob));

      this.worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
        this.messageSubject.next(event.data);
      };

      this.worker.onerror = (error: ErrorEvent) => {
        console.error('Worker error:', error);
        this.messageSubject.next({ type: 'error', error });
      };
    } else {
      console.warn('Web Workers are not supported in this browser');
    }
  }

  /**
   * Send a message to the web worker
   */
  postMessage(message: WorkerMessage): void {
    if (this.worker) {
      this.worker.postMessage(message);
    } else {
      console.warn('Worker not available');
    }
  }

  /**
   * Get an observable of worker responses
   */
  getMessages(): Observable<WorkerResponse> {
    return this.messageSubject.asObservable();
  }

  /**
   * Process data in background using web worker
   */
  processData(data: any): void {
    this.postMessage({ type: 'processData', payload: data });
  }

  /**
   * Perform heavy computation in background using web worker
   */
  performHeavyComputation(input: any): void {
    this.postMessage({ type: 'heavyComputation', payload: input });
  }

  /**
   * Terminate the worker
   */
  terminate(): void {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
  }

  /**
   * Check if worker is available
   */
  isWorkerAvailable(): boolean {
    return this.worker !== null;
  }
}
