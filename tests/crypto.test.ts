import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  GENESIS_HASH,
  canonicalJson,
  computeAuditRowHash,
  computePayloadHash,
  generateToken,
  timingSafeTokenEqual,
} from '../src/server/crypto.js';

describe('crypto & canonicalization', () => {
  it('produces identical canonical JSON regardless of object key insertion order', () => {
    const a = { z: 1, a: { d: true, b: [3, { y: 'y', x: 'x' }], c: undefined } };
    const b = { a: { b: [3, { x: 'x', y: 'y' }], d: true }, z: 1 };

    expect(canonicalJson(a)).toBe(canonicalJson(b));
    expect(canonicalJson(a)).toBe('{"a":{"b":[3,{"x":"x","y":"y"}],"d":true},"z":1}');
  });

  it('rejects circular JSON structures', () => {
    const node: Record<string, unknown> = { name: 'loop' };
    node.self = node;
    expect(() => canonicalJson(node)).toThrow(/circular/i);
  });

  it('computes deterministic argument-bound payload hash sensitive to action, target, and payload', () => {
    const h1 = computePayloadHash('git.push', 'origin/main', { force: true, ref: 'main' });
    const h2 = computePayloadHash('git.push', 'origin/main', { ref: 'main', force: true });
    const hAction = computePayloadHash('git.force_push', 'origin/main', { force: true, ref: 'main' });
    const hTarget = computePayloadHash('git.push', 'origin/staging', { force: true, ref: 'main' });
    const hPayload = computePayloadHash('git.push', 'origin/main', { force: false, ref: 'main' });

    expect(h1).toBe(h2);
    expect(h1).toMatch(/^[a-f0-9]{64}$/);
    expect(h1).not.toBe(hAction);
    expect(h1).not.toBe(hTarget);
    expect(h1).not.toBe(hPayload);
  });

  it('computes audit row hash matching the spec formula verbatim', () => {
    const prevHash = GENESIS_HASH;
    const timestamp = '2026-12-22T14:00:00.000Z';
    const requestId = 'req_123';
    const decision = 'APPROVED';
    const payloadHash = 'a'.repeat(64);

    const expected = createHash('sha256')
      .update(`${prevHash}${timestamp}${requestId}${decision}${payloadHash}`, 'utf8')
      .digest('hex');

    expect(
      computeAuditRowHash({ prevHash, timestamp, requestId, decision, payloadHash })
    ).toBe(expected);
  });

  it('generates high-entropy distinct tokens and verifies them in constant time', () => {
    const t1 = generateToken(32);
    const t2 = generateToken(32);
    expect(t1).not.toBe(t2);
    expect(t1.length).toBeGreaterThanOrEqual(40);
    expect(timingSafeTokenEqual(t1, t1)).toBe(true);
    expect(timingSafeTokenEqual(t1, t2)).toBe(false);
    expect(timingSafeTokenEqual(t1, 'short')).toBe(false);
    expect(timingSafeTokenEqual('', '')).toBe(false);
  });
});
