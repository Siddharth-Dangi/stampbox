import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

export const GENESIS_HASH = '0'.repeat(64);

/**
 * Deterministic canonical JSON serialization with recursively sorted object keys.
 * Ensures equivalent payloads always produce the exact same SHA-256 digest
 * regardless of property insertion order.
 */
export function canonicalJson(value: unknown, seen: WeakSet<object> = new WeakSet()): string {
  if (value === null || typeof value === 'boolean') {
    return JSON.stringify(value);
  }

  if (typeof value === 'number') {
    return Number.isFinite(value) ? JSON.stringify(value) : 'null';
  }

  if (typeof value === 'string') {
    return JSON.stringify(value);
  }

  if (typeof value === 'bigint') {
    throw new TypeError('BigInt values cannot be canonically serialized to JSON');
  }

  if (typeof value === 'undefined' || typeof value === 'function' || typeof value === 'symbol') {
    return 'null';
  }

  if (typeof value === 'object') {
    if (seen.has(value)) {
      throw new TypeError('Cannot canonically serialize circular JSON structure');
    }
    seen.add(value);

    try {
      if (Array.isArray(value)) {
        const items = value.map((item) => canonicalJson(item, seen));
        return `[${items.join(',')}]`;
      }

      if (typeof (value as { toJSON?: unknown }).toJSON === 'function') {
        return canonicalJson((value as { toJSON: () => unknown }).toJSON(), seen);
      }

      const record = value as Record<string, unknown>;
      const keys = Object.keys(record).sort();
      const entries: string[] = [];

      for (const key of keys) {
        const prop = record[key];
        if (typeof prop === 'undefined' || typeof prop === 'function' || typeof prop === 'symbol') {
          continue;
        }
        entries.push(`${JSON.stringify(key)}:${canonicalJson(prop, seen)}`);
      }

      return `{${entries.join(',')}}`;
    } finally {
      seen.delete(value);
    }
  }

  return 'null';
}

export function sha256Hex(input: string): string {
  return createHash('sha256').update(input, 'utf8').digest('hex');
}

/**
 * Argument-bound approval digest:
 *   payload_hash = SHA-256(canonical_json({ action, target, payload }))
 */
export function computePayloadHash(action: string, target: string, payload: unknown): string {
  return sha256Hex(canonicalJson({ action, target, payload }));
}

/**
 * Tamper-evident audit ledger row hash:
 *   row_hash = SHA-256(prev_hash + timestamp + request_id + decision + payload_hash)
 */
export function computeAuditRowHash(params: {
  prevHash: string;
  timestamp: string;
  requestId: string;
  decision: string;
  payloadHash: string;
}): string {
  const material = `${params.prevHash}${params.timestamp}${params.requestId}${params.decision}${params.payloadHash}`;
  return sha256Hex(material);
}

/**
 * Generate a cryptographically strong bearer token (default 32 bytes = 256 bits).
 */
export function generateToken(byteLength = 32): string {
  return randomBytes(byteLength).toString('base64url');
}

/**
 * Constant-time token comparison. Hashes both inputs first so differing
 * lengths never leak timing information.
 */
export function timingSafeTokenEqual(provided: string, expected: string): boolean {
  if (!provided || !expected) {
    return false;
  }
  const digestA = createHash('sha256').update(provided, 'utf8').digest();
  const digestB = createHash('sha256').update(expected, 'utf8').digest();
  return timingSafeEqual(digestA, digestB);
}
