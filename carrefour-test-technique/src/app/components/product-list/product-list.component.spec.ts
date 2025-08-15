import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideMockStore, MockStore } from '@ngrx/store/testing';
import * as ProductActions from '../../store/product/product.actions';
import * as CategoryActions from '../../store/category/category.actions';
import { selectAllProducts, selectProductsLoading, selectProductState, selectProductsError } from '../../store/product/product.selector';
import { selectAllCategories, selectCategoryState, selectCategoriesLoading, selectCategoriesError } from '../../store/category/category.selector';

import { ProductListComponent } from './product-list.component';

describe('ProductListComponent', () => {
  let component: ProductListComponent;
  let fixture: ComponentFixture<ProductListComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ProductListComponent],
      providers: [provideMockStore()]
    })
    .compileComponents();

    const store = TestBed.inject(MockStore);
    // Provide a mock state matching CategoryState shape
    const mockCategoryState = {
      categories: [],
      loading: false,
      error: null
    };
    store.overrideSelector(selectCategoryState, mockCategoryState);
    store.overrideSelector(selectAllCategories, []);
    store.overrideSelector(selectCategoriesLoading, false);
    store.overrideSelector(selectCategoriesError, null);
    // Provide a mock state matching ProductState shape
    const mockProductState = {
      products: [],
      loading: false,
      error: null
    };
    store.overrideSelector(selectProductState, mockProductState);
    store.overrideSelector(selectAllProducts, []);
    store.overrideSelector(selectProductsLoading, false);
    store.overrideSelector(selectProductsError, null);

    fixture = TestBed.createComponent(ProductListComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should dispatch loadProducts and loadCategories on ngOnInit', () => {
    const store = TestBed.inject(MockStore);
    spyOn(store, 'dispatch');
    component.ngOnInit();
    expect(store.dispatch).toHaveBeenCalledWith(ProductActions.loadProducts());
    expect(store.dispatch).toHaveBeenCalledWith(CategoryActions.loadCategories());
  });

  it('should update selectedCategory on onCategoryChange', () => {
    const event = { target: { value: 'electronics' } } as unknown as Event;
    component.onCategoryChange(event);
    expect(component.selectedCategory()).toBe('electronics');
  });
});
