/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { classifySyncEntityForReview, type SyncEntityReviewCategory } from "./cloud/syncService.ts";

export interface LocalSyncInboxReviewSource {
  syncSeq: number;
  mutationId: string | null;
  deviceId: string | null;
  entityType: string;
  entityId: string;
  operation: "upsert" | "post" | "void" | "adjust" | "bootstrap";
  version: number;
  payload: Record<string, unknown>;
  occurredAt: string;
  receivedAt: string;
  status: "pending";
}

export interface LocalSyncInboxReviewItem {
  syncSeq: number;
  mutationId: string | null;
  deviceId: string | null;
  entityType: string;
  entityId: string;
  operation: LocalSyncInboxReviewSource["operation"];
  version: number;
  occurredAt: string;
  receivedAt: string;
  payloadFieldCount: number;
  reviewCategory: SyncEntityReviewCategory;
  reviewOnly: true;
  applyAllowed: false;
}

export interface LocalSyncInboxReviewPage {
  items: LocalSyncInboxReviewItem[];
  page: { afterSeq: number; nextAfterSeq: number; limit: number; hasMore: boolean };
  summary: { pendingCount: number; totalCount: number };
}

/**
 * Builds a metadata-only review page. Payload values and hashes are deliberately
 * excluded so customer, pricing, payment and stock data are not exposed in the UI.
 * This function is read-only and never changes the inbox or sync cursor.
 */
export function buildLocalSyncInboxReviewPage(
  entries: readonly LocalSyncInboxReviewSource[],
  afterSeq = 0,
  limit = 25
): LocalSyncInboxReviewPage {
  if (!Number.isSafeInteger(afterSeq) || afterSeq < 0) {
    throw new Error("afterSeq must be a non-negative safe integer.");
  }
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
    throw new Error("limit must be an integer between 1 and 100.");
  }

  const pending = entries.filter(entry => entry.status === "pending").slice().sort((a, b) => a.syncSeq - b.syncSeq);
  const seen = new Set<number>();
  for (const entry of pending) {
    if (!Number.isSafeInteger(entry.syncSeq) || entry.syncSeq < 1 || seen.has(entry.syncSeq)) {
      throw new Error("Local cloud sync inbox contains duplicate or invalid sequence numbers.");
    }
    seen.add(entry.syncSeq);
  }

  const remaining = pending.filter(entry => entry.syncSeq > afterSeq);
  const selected = remaining.slice(0, limit);
  const items: LocalSyncInboxReviewItem[] = selected.map(entry => ({
    syncSeq: entry.syncSeq,
    mutationId: entry.mutationId,
    deviceId: entry.deviceId,
    entityType: entry.entityType,
    entityId: entry.entityId,
    operation: entry.operation,
    version: entry.version,
    occurredAt: entry.occurredAt,
    receivedAt: entry.receivedAt,
    payloadFieldCount: Object.keys(entry.payload).length,
    reviewCategory: classifySyncEntityForReview(entry.entityType),
    reviewOnly: true,
    applyAllowed: false
  }));

  return {
    items,
    page: {
      afterSeq,
      nextAfterSeq: selected.length > 0 ? selected[selected.length - 1]!.syncSeq : afterSeq,
      limit,
      hasMore: remaining.length > selected.length
    },
    summary: {
      pendingCount: pending.length,
      totalCount: entries.length
    }
  };
}
