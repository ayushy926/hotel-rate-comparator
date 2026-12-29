import type { Request, Response } from 'express';
import type { createMockSupplierRouter } from '../suppliers/mockSupplierRouter';
import { UpdateSupplierConfigSchema } from '../types/hotel';

export type MockSupplier = ReturnType<typeof createMockSupplierRouter>;

export function createSupplierController(supplierA: MockSupplier, supplierB: MockSupplier) {
  const getConfig = (_req: Request, res: Response) => {
    res.json({
      supplierA: supplierA.getConfig().mode,
      supplierB: supplierB.getConfig().mode,
    });
  };

  const updateConfig = (req: Request, res: Response) => {
    const parsed = UpdateSupplierConfigSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? 'Invalid supplier configuration',
      });
      return;
    }

    if (parsed.data.supplierA) {
      const mode = parsed.data.supplierA;
      supplierA.setConfig({
        mode,
        delayMs: mode === 'timeout' ? 7000 : mode === 'delay' ? 1500 : 120,
        failCount: mode === 'flaky' ? 2 : undefined,
      });
      supplierA.resetFlakyCounters();
    }

    if (parsed.data.supplierB) {
      const mode = parsed.data.supplierB;
      supplierB.setConfig({
        mode,
        delayMs: mode === 'timeout' ? 7000 : mode === 'delay' ? 1500 : 180,
        failCount: mode === 'flaky' ? 2 : undefined,
      });
      supplierB.resetFlakyCounters();
    }

    res.json({
      supplierA: supplierA.getConfig().mode,
      supplierB: supplierB.getConfig().mode,
    });
  };

  return { getConfig, updateConfig };
}
