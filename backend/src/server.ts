import { createApp } from './app';
import { loadConfig } from './config';
import type { SupplierSimulationMode } from './suppliers/mockSupplierRouter';
import { TemporalHotelSearchExecutor } from './temporal/client';
import { logger } from './utils/logger';

function parseEnvMode(raw: string | undefined): SupplierSimulationMode {
  switch (raw) {
    case 'normal':
    case 'delay':
    case 'timeout':
    case 'empty':
    case 'error':
    case 'flaky':
    case 'random':
      return raw;
    default:
      return 'normal';
  }
}

const config = loadConfig();

const executor = new TemporalHotelSearchExecutor(
  config.temporalAddress,
  config.temporalNamespace,
  config.taskQueue,
  config.supplierTimeoutMs,
);

const { app } = createApp({
  executor,
  supplierAConfig: { mode: parseEnvMode(process.env.SUPPLIER_A_MODE), delayMs: 120 },
  supplierBConfig: { mode: parseEnvMode(process.env.SUPPLIER_B_MODE), delayMs: 180 },
});

const server = app.listen(config.port, () => {
  logger.info('backend_server_started', {
    port: config.port,
    temporalAddress: config.temporalAddress,
    taskQueue: config.taskQueue,
  });
});

const shutdown = (): void => {
  logger.info('backend_server_shutdown');
  server.close(() => {
    executor
      .close()
      .then(() => process.exit(0))
      .catch(() => process.exit(1));
  });
};

process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
