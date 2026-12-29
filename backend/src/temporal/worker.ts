import { NativeConnection, Worker } from '@temporalio/worker';
import { loadConfig } from '../config';
import { logger } from '../utils/logger';
import { createSupplierActivities } from './activities';

async function runWorker(): Promise<void> {
  const config = loadConfig();
  const connection = await NativeConnection.connect({
    address: config.temporalAddress,
  });

  try {
    const worker = await Worker.create({
      connection,
      namespace: config.temporalNamespace,
      taskQueue: config.taskQueue,
      workflowsPath: require.resolve('./workflows'),
      activities: createSupplierActivities({
        supplierAUrl: config.supplierAUrl,
        supplierBUrl: config.supplierBUrl,
      }),
    });

    logger.info('temporal_worker_started', {
      temporalAddress: config.temporalAddress,
      namespace: config.temporalNamespace,
      taskQueue: config.taskQueue,
      supplierAUrl: config.supplierAUrl,
      supplierBUrl: config.supplierBUrl,
    });

    const shutdown = (): void => {
      logger.info('temporal_worker_shutdown_signal');
      worker.shutdown();
    };
    process.once('SIGINT', shutdown);
    process.once('SIGTERM', shutdown);

    await worker.run();
  } finally {
    await connection.close();
  }
}

runWorker().catch((err: unknown) => {
  logger.error('temporal_worker_fatal', {
    message: err instanceof Error ? err.message : String(err),
  });
  process.exit(1);
});
