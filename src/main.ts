import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { MetricsInterceptor } from './metrics.interceptor';
import { PrometheusService } from './prometheus.service';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // Get the PrometheusService instance from the application and register
  // a global interceptor to instrument all HTTP requests.
  const prometheusService = app.get(PrometheusService);
  app.useGlobalInterceptors(new MetricsInterceptor(prometheusService));

  await app.listen(process.env.PORT ?? 3005);
}

bootstrap();
