import { Injectable } from '@nestjs/common';
import * as client from 'prom-client';

@Injectable()
export class PrometheusService {
  private readonly register: client.Registry;

  constructor() {
    this.register = new client.Registry();
    this.register.setDefaultLabels({ app: 'nestjs-prometheus' });
    client.collectDefaultMetrics({ register: this.register });
  }

  // Expose the registry so other parts of the app (interceptors/middleware)
  // can register custom metrics on the same registry that the `/metrics`
  // endpoint exposes.
  getRegister(): client.Registry {
    return this.register;
  }

  getMetrics(): Promise<string> {
    return this.register.metrics();
  }
}
