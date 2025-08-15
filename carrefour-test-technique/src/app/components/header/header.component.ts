import { Component, signal, OnInit, inject, OnDestroy, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { Store } from '@ngrx/store';
import { AppState } from '../../store/app.state';
import { selectCartItemCount } from '../../store/cart/cart.selector';
import { Subscription } from 'rxjs';


@Component({
  selector: 'app-header',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './header.component.html',
  styleUrls: ['./header.component.css']
})
export class HeaderComponent implements OnInit, OnDestroy {
  private store = inject(Store<AppState>);
  private cartSubscription = new Subscription();

  @Output() cartToggle = new EventEmitter<void>();
  cartItemCount = signal(0);

  ngOnInit(): void {
    this.cartSubscription = this.store.select(selectCartItemCount).subscribe(count => {
      this.cartItemCount.set(count);
    });
  }
  toggleCart(): void {
    this.cartToggle.emit();
  }

  ngOnDestroy(): void {
    this.cartSubscription.unsubscribe();
  }
}



