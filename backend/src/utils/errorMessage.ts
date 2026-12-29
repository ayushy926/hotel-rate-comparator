import { WorkflowFailedError } from '@temporalio/client';

export function extractErrorMessage(err: unknown): string {
  if (err instanceof WorkflowFailedError) {
    if (err.cause instanceof Error && err.cause.message) {
      return err.cause.message;
    }
    return err.message;
  }
  if (err instanceof Error) {
    return err.message;
  }
  return 'Unexpected server error';
}
