import { Controller, Get } from '@nestjs/common';
import { AppService } from './app.service';
import { map, Observable, of } from 'rxjs';

const mockProducts = [
    { id: 1, name: 'Product A', price: 100 },
    { id: 2, name: 'Product B', price: 150 },
    { id: 3, name: 'Product C', price: 200 },
  ];

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get('products')
  getProducts(): Observable<any> {
    return of(mockProducts).pipe(
      map((products) => products.map((product) => ({ ...product, price: product.price * 1.1 })))
    );
  }

  @Get()
  getHello(): string {
    return this.appService.getHello();
  }
}
