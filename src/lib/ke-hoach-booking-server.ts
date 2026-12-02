// Kế hoạch bám mục tiêu của đội booking lưu trong kho sku-data: kehoach-booking/YYYY-MM.json (qua /api/ke-hoach-booking).

import { readJson, writeJson } from './storage-server';
import type { BkPlan } from './ke-hoach-booking';

const path = function(month: string): string { return 'kehoach-booking/' + month + '.json'; };

export const bkIsMonth = function(m: string): boolean { return /^\d{4}-(0[1-9]|1[0-2])$/.test(m); };

export async function bkGetPlan(month: string): Promise<BkPlan | null> {
  const j = await readJson<{ plan?: BkPlan }>(path(month));
  return (j && j.plan) || null;
}

export async function bkSavePlan(plan: BkPlan): Promise<void> {
  await writeJson(path(plan.month), { plan: plan });
}
