import { TestWorkflowEnvironment } from '@temporalio/testing';
import { logger } from '../utils/logger';

async function main(): Promise<void> {
  const port = Number.parseInt(process.env.TEMPORAL_PORT ?? '7233', 10);
  const uiPort = Number.parseInt(process.env.TEMPORAL_UI_PORT ?? '8233', 10);

  logger.info('temporal_dev_server_starting', { port, uiPort });

  const env = await TestWorkflowEnvironment.createLocal({
    server: {
      port,
      ui: true,
      uiPort,
    },
  });

  logger.info('temporal_dev_server_ready', {
    address: `localhost:${port}`,
    uiUrl: `http://localhost:${uiPort}`,
  });

  const keepAlive = setInterval(() => undefined, 60_000);

  const shutdown = (): void => {
    logger.info('temporal_dev_server_stopping');
    clearInterval(keepAlive);
    env
      .teardown()
      .then(() => process.exit(0))
      .catch(() => process.exit(1));
  };

  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

main().catch((err: unknown) => {
  logger.error('temporal_dev_server_failed', {
    message: err instanceof Error ? err.message : String(err),
  });
  process.exit(1);
});
