import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, throwError, of } from 'rxjs';
import { catchError, tap, switchMap } from 'rxjs/operators';
import { IndexedDBService } from './indexeddb.service';
import { NetworkService } from './network.service';

@Injectable({
  providedIn: 'root'
})
export class CategoryService {
  private readonly http = inject(HttpClient);
  private readonly indexedDBService = inject(IndexedDBService);
  private readonly networkService = inject(NetworkService);
  private readonly API_URL = 'https://fakestoreapi.com/products';

  getCategories(): Observable<string[]> {
    // Ensure IndexedDB is initialized first
    return this.indexedDBService.initializeDB().pipe(
      switchMap(dbInitialized => {
        if (!dbInitialized) {
          console.error('[CategoryService] Failed to initialize IndexedDB');
          return throwError(() => new Error('Failed to initialize IndexedDB'));
        }

        // If offline, try to get categories from IndexedDB
        if (this.networkService.isOffline) {
          console.log('[CategoryService] Offline detected, attempting to get categories from IndexedDB');
          return this.indexedDBService.getCategories().pipe(
            catchError(error => {
              console.error('[CategoryService] Failed to get categories from IndexedDB:', error);
              return of([]); // Return empty array if no cached categories
            })
          );
        }

            // If online, get from API and store in IndexedDB
        console.log('[CategoryService] Fetching categories from API...');
        return this.http.get<string[]>(`${this.API_URL}/categories`).pipe(
          tap(categories => {
            console.log(`[CategoryService] Received ${categories?.length || 0} categories from API:`, categories);

            // Store categories in IndexedDB for offline access
            if (categories && categories.length > 0) {
              console.log('[CategoryService] Storing categories in IndexedDB...');
              this.indexedDBService.storeCategories(categories).subscribe({
                next: (success) => {
                  if (success) {
                    console.log(`[CategoryService] Successfully stored ${categories.length} categories in IndexedDB`);
                  } else {
                    console.warn('[CategoryService] Failed to store categories in IndexedDB (success = false)');
                  }
                },
                error: (error) => {
                  console.error('[CategoryService] Failed to store categories in IndexedDB:', error);
                }
              });
            } else {
              console.warn('[CategoryService] No categories received from API or empty array');
            }
          }),
          catchError(error => {
            console.error('[CategoryService] Error fetching categories from API:', error);

            // If API fails, try to get from IndexedDB as fallback
            console.log('[CategoryService] Attempting to get categories from IndexedDB as fallback...');
            return this.indexedDBService.getCategories().pipe(
              tap(cachedCategories => {
                console.log(`[CategoryService] Retrieved ${cachedCategories?.length || 0} categories from IndexedDB fallback`);
              }),
              catchError(indexedDBError => {
                console.error('[CategoryService] Failed to get categories from IndexedDB as fallback:', indexedDBError);
                return throwError(() => new Error('Failed to fetch categories. Please try again later.'));
              })
            );
          })
        );
      })
    );
  }
}
