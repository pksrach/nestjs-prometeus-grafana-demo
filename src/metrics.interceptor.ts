import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  Logger,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { finalize } from 'rxjs/operators';
import * as client from 'prom-client';
import { PrometheusService } from './prometheus.service';
import { Request, Response } from 'express';

@Injectable()
export class MetricsInterceptor implements NestInterceptor {
  private readonly register: client.Registry;
  private readonly requestCounter: client.Counter<string>;
  private readonly requestHistogram: client.Histogram<string>;

  constructor(private readonly prometheusService: PrometheusService) {
    this.register = this.prometheusService.getRegister();

    const counterName = 'http_requests_total';
    const histogramName = 'http_request_duration_seconds';

    // Avoid registering duplicate metrics if already present in the registry
    const existingCounter = this.register.getSingleMetric(counterName) as
      | client.Counter<string>
      | undefined;
    const existingHistogram = this.register.getSingleMetric(histogramName) as
      | client.Histogram<string>
      | undefined;

    this.requestCounter =
      existingCounter ??
      new client.Counter({
        name: counterName,
        help: 'Total number of HTTP requests',
        labelNames: ['method', 'route', 'status_code'],
        registers: [this.register],
      });

    this.requestHistogram =
      existingHistogram ??
      new client.Histogram({
        name: histogramName,
        help: 'HTTP request duration in seconds',
        labelNames: ['method', 'route', 'status_code'],
        // sensible buckets for request durations (seconds)
        buckets: [0.005, 0.01, 0.05, 0.1, 0.3, 1, 2, 5],
        registers: [this.register],
      });
  }

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const now = process.hrtime();
    const logger = new Logger('MetricsInterceptor');

    return next.handle().pipe(
      finalize(() => {
        try {
          const http = context.switchToHttp();
          const req = http.getRequest<Request>();
          const res = http.getResponse<Response>();

          const method = (req.method || 'UNKNOWN').toUpperCase();

          // Try to get the route pattern (e.g. /users/:id) when available.
          const route = (req as any).route?.path || req.path || req.url || 'unknown';

          // Skip recording metrics for the metrics endpoint itself to avoid recursion
          // and self-instrumentation noise. Match common variants like '/metrics',
          // 'metrics', and query-stringed paths like '/metrics?X'.
          try {
            const routeStr = String(route || '').toLowerCase();
            if (
              routeStr === '/metrics' ||
              routeStr === 'metrics' ||
              routeStr.startsWith('/metrics')
            ) {
              return;
            }
          } catch (e) {
            // ignore and continue if route coercion fails
          }

          const status = String((res as any)?.statusCode ?? 'unknown');

          const delta = process.hrtime(now);
          const durationSeconds = delta[0] + delta[1] / 1e9;

          // Build a stable route label for tracing/logging: prefer route pattern
          // when available, otherwise fall back to Controller.method
          let routeLabel = String(route || 'unknown');
          try {
            const routeStr = routeLabel.toLowerCase();
            // if the route looks like a raw path with an id or query, prefer controller.method
            const looksHighCardinality = /\d|:\w+/.test(routeStr) && !routeStr.includes(':');
            if (!routeLabel || routeLabel === 'unknown' || looksHighCardinality) {
              const controllerName = context.getClass()?.name ?? 'UnknownController';
              const handlerName = context.getHandler()?.name ?? 'unknownHandler';
              routeLabel = `${controllerName}.${handlerName}`;
            }
          } catch (e) {
            // ignore and keep routeLabel as-is
          }

          // Log/trace the endpoint (this is lightweight and avoids adding new deps).
          // Use debug level so it can be enabled in development without noise in prod.
          logger.debug(
            `traced request method=${method} route=${routeLabel} status=${status} duration_s=${durationSeconds.toFixed(6)}`,
          );

          // Metrics collection still occurs (counter + histogram)
          this.requestCounter.inc({ method, route, status_code: status }, 1);
          this.requestHistogram.observe({ method, route, status_code: status }, durationSeconds);
        } catch (err) {
          // keep request flow stable even if metrics recording fails
          // silently ignore
        }
      }),
    );
  }
}
