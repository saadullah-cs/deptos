import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  LoginAttemptGuard,
  SlidingWindowRateLimiter,
  sanitizeUntrustedText,
  stripDangerousKeys,
} from './rateLimiter.ts';
import { SharedFormStore } from './sharedFormStore.ts';
import type { DeptForm } from '../types.ts';

test('SlidingWindowRateLimiter allows bursts up to limit, blocks floods, and recovers after window', () => {
  const limiter = new SlidingWindowRateLimiter({ maxRequests: 3, windowMs: 10_000 });
  const t0 = 1_000_000;

  assert.equal(limiter.check('10.0.0.1', t0).allowed, true);
  assert.equal(limiter.check('10.0.0.1', t0 + 100).allowed, true);
  assert.equal(limiter.check('10.0.0.1', t0 + 200).allowed, true);

  const blocked = limiter.check('10.0.0.1', t0 + 300);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSec >= 9);

  // Different IP is unaffected
  assert.equal(limiter.check('10.0.0.2', t0 + 300).allowed, true);

  // After window expires, IP is allowed again
  assert.equal(limiter.check('10.0.0.1', t0 + 10_500).allowed, true);
});

test('LoginAttemptGuard locks out after 5 failures for 15 minutes and resets on success', () => {
  const guard = new LoginAttemptGuard({ maxFailures: 5, lockoutMs: 15 * 60 * 1000 });
  const t0 = 2_000_000;

  for (let i = 0; i < 4; i++) {
    const res = guard.recordFailure('192.168.1.5', 'dept@uetm.edu.pk', t0 + i * 1000);
    assert.equal(res.blocked, false);
  }
  assert.equal(guard.check('192.168.1.5', 'dept@uetm.edu.pk', t0 + 4000).blocked, false);

  const fifth = guard.recordFailure('192.168.1.5', 'dept@uetm.edu.pk', t0 + 5000);
  assert.equal(fifth.blocked, true);
  assert.equal(fifth.retryAfterSec, 900);

  // Blocks both same IP with different account AND same account from a different IP
  assert.equal(guard.check('192.168.1.5', 'other@uetm.edu.pk', t0 + 6000).blocked, true);
  assert.equal(guard.check('10.20.30.40', 'dept@uetm.edu.pk', t0 + 6000).blocked, true);

  // Success clears both IP and account locks
  guard.recordSuccess('192.168.1.5', 'dept@uetm.edu.pk');
  assert.equal(guard.check('192.168.1.5', 'dept@uetm.edu.pk', t0 + 7000).blocked, false);
});

test('stripDangerousKeys removes prototype-pollution keys recursively', () => {
  const malicious = JSON.parse(
    '{"name":"Ali","__proto__":{"isAdmin":true},"nested":{"constructor":{"x":1},"prototype":{"y":2},"ok":"yes"}}'
  );
  const cleaned = stripDangerousKeys(malicious) as Record<string, unknown>;
  assert.equal(cleaned.name, 'Ali');
  assert.equal(Object.prototype.hasOwnProperty.call(cleaned, '__proto__'), false);
  const nested = cleaned.nested as Record<string, unknown>;
  assert.equal(nested.ok, 'yes');
  assert.equal(Object.prototype.hasOwnProperty.call(nested, 'constructor'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(nested, 'prototype'), false);
});

test('sanitizeUntrustedText strips XSS vectors while preserving valid student inputs', () => {
  assert.equal(
    sanitizeUntrustedText('  <script>alert(1)</script><b>Muhammad Ali</b>  '),
    'Muhammad Ali'
  );
  assert.equal(sanitizeUntrustedText('javascript:alert(1)'), 'alert(1)');
  assert.equal(sanitizeUntrustedText('23-MDBCS-468'), '23-MDBCS-468');
  assert.equal(sanitizeUntrustedText('ali.khan@uetmardan.edu.pk'), 'ali.khan@uetmardan.edu.pk');
});

test('SharedFormStore.submitPublicEntry deduplicates double-tap retries via clientSubmissionId', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'deptos-idem-'));
  try {
    const store = new SharedFormStore(tmpDir);
    const form: DeptForm = {
      id: 'form-idem-1',
      title: 'Tech Summit',
      description: 'Test',
      category: 'Event',
      status: 'Active',
      deadline: '2026-12-31',
      venue: 'Main Hall',
      maxResponses: 50,
      preventDuplicates: true,
      createdAt: '2026-12-01T00:00:00.000Z',
      announcements: { formal: '', friendly: '', urgent: '' },
      fields: [
        { id: 'fullName', label: 'Full Name', type: 'text', required: true },
        { id: 'regNo', label: 'Registration No', type: 'text', required: true },
        { id: 'email', label: 'Email Address', type: 'email', required: true },
      ],
    };
    store.upsertPublicForm({
      workspaceId: 'ws-uetm',
      form,
      branding: {
        universityName: 'UET Mardan',
        departmentName: 'CS',
        tagline: 'Live',
        address: '',
        refPrefix: 'UETM/2026',
        logoDataUrl: '',
        universityLogoDataUrl: '',
        accentColor: '#1B3B8C',
      },
    });

    const first = store.submitPublicEntry({
      formId: form.id,
      orgId: 'ws-uetm',
      data: { fullName: 'Sara Khan', regNo: '23-MDBCS-101', email: 'sara@uetmardan.edu.pk' },
      clientSubmissionId: 'sub-idem-xyz123',
    });
    assert.equal(first.ok, true);

    const retry = store.submitPublicEntry({
      formId: form.id,
      orgId: 'ws-uetm',
      data: { fullName: 'Sara Khan', regNo: '23-MDBCS-101', email: 'sara@uetmardan.edu.pk' },
      clientSubmissionId: 'sub-idem-xyz123',
    });
    assert.equal(retry.ok, true);
    if (first.ok && retry.ok) {
      assert.equal(retry.record.id, first.record.id);
      assert.equal(retry.submissionCount, 1);
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
