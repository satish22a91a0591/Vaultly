import test from 'node:test';
import assert from 'node:assert/strict';
import type { ChatMessage } from '../types/vaultly';
import {
  deriveDeterministicVaultCode,
  generateRandomVaultCode,
  groupConversations,
  isValidVaultCode,
  mergeUniqueMessages,
  normalizeVaultCode,
} from './vaultId';

test('normalizeVaultCode and isValidVaultCode handle dashed and raw inputs', () => {
  assert.equal(normalizeVaultCode('vlt8f2a91c4'), 'VLT-8F2A-91C4');
  assert.equal(normalizeVaultCode('  vlt-demo-1001  '), 'VLT-DEMO-1001');
  assert.equal(isValidVaultCode('VLT-8F2A-91C4'), true);
  assert.equal(isValidVaultCode('VLT-123'), false);
});

test('deriveDeterministicVaultCode creates distinct valid codes per email', () => {
  const a = deriveDeterministicVaultCode('alice@example.com');
  const b = deriveDeterministicVaultCode('bob@example.com');
  assert.equal(isValidVaultCode(a), true);
  assert.equal(isValidVaultCode(b), true);
  assert.notEqual(a, b);
  assert.equal(a, deriveDeterministicVaultCode('ALICE@EXAMPLE.COM '));
  assert.equal(isValidVaultCode(generateRandomVaultCode()), true);
});

test('mergeUniqueMessages deduplicates repeated WebSocket events idempotently', () => {
  const msg1: ChatMessage = {
    id: 'm1',
    sender_id: 'u1',
    sender_code: 'VLT-DEMO-1001',
    recipient_id: 'u2',
    recipient_code: 'VLT-PART-2002',
    body: 'Hello there',
    created_at: '2026-12-06T08:00:00Z',
  };
  const msg2: ChatMessage = {
    id: 'm2',
    sender_id: 'u2',
    sender_code: 'VLT-PART-2002',
    recipient_id: 'u1',
    recipient_code: 'VLT-DEMO-1001',
    body: 'Hi back',
    created_at: '2026-12-06T08:01:00Z',
  };

  let list = mergeUniqueMessages([], msg2);
  list = mergeUniqueMessages(list, msg1);
  // Duplicate broadcast of msg1 must be ignored
  list = mergeUniqueMessages(list, msg1);

  assert.equal(list.length, 2);
  assert.equal(list[0].id, 'm1');
  assert.equal(list[1].id, 'm2');
});

test('groupConversations groups threads by partner and sorts by latest activity', () => {
  const messages: ChatMessage[] = [
    {
      id: 'm1',
      sender_id: 'u1',
      sender_code: 'VLT-DEMO-1001',
      recipient_id: 'u2',
      recipient_code: 'VLT-PART-2002',
      body: 'First',
      created_at: '2026-12-06T08:00:00Z',
    },
    {
      id: 'm2',
      sender_id: 'u3',
      sender_code: 'VLT-ALIC-3003',
      recipient_id: 'u1',
      recipient_code: 'VLT-DEMO-1001',
      body: 'Newer ping',
      created_at: '2026-12-06T09:00:00Z',
    },
  ];

  const convos = groupConversations(messages, 'VLT-DEMO-1001', {
    'VLT-PART-2002': {
      id: 'u2',
      vault_code: 'VLT-PART-2002',
      display_name: 'Partner Desk',
    },
    'VLT-ALIC-3003': {
      id: 'u3',
      vault_code: 'VLT-ALIC-3003',
      display_name: 'Alice',
    },
  });

  assert.equal(convos.length, 2);
  assert.equal(convos[0].partnerCode, 'VLT-ALIC-3003');
  assert.equal(convos[0].partnerName, 'Alice');
  assert.equal(convos[1].partnerCode, 'VLT-PART-2002');
});
