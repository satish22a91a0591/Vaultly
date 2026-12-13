import test from 'node:test';
import assert from 'node:assert/strict';
import type { ChatMessage } from '../types/vaultly';
import {
  countUnreadForPartner,
  deriveDeterministicVaultCode,
  encodeChatDocumentMessage,
  formatBytes,
  formatMessagePreview,
  generateRandomVaultCode,
  getInitials,
  groupConversations,
  isMessageUnread,
  isValidVaultCode,
  mergeUniqueMessages,
  normalizeVaultCode,
  parseChatMessageBody,
  validateProfileName,
} from './vaultId';

test('normalizeVaultCode and isValidVaultCode handle standard and custom editable IDs', () => {
  assert.equal(normalizeVaultCode('vlt8f2a91c4'), 'VLT-8F2A-91C4');
  assert.equal(normalizeVaultCode('  vlt-demo-1001  '), 'VLT-DEMO-1001');
  assert.equal(normalizeVaultCode('satish_91'), 'VLT-SATISH-91');
  assert.equal(normalizeVaultCode('vlt-ram-kumar'), 'VLT-RAM-KUMAR');
  assert.equal(isValidVaultCode('VLT-8F2A-91C4'), true);
  assert.equal(isValidVaultCode('VLT-SATISH-91'), true);
  assert.equal(isValidVaultCode('VLT-123'), true);
  assert.equal(isValidVaultCode('VLT-AB'), false);
  assert.equal(isValidVaultCode('VLT-'), false);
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
  list = mergeUniqueMessages(list, msg1);

  assert.equal(list.length, 2);
  assert.equal(list[0].id, 'm1');
  assert.equal(list[1].id, 'm2');
});

test('groupConversations groups stably by partnerId across Vault ID edits and computes unread counts', () => {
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
      sender_id: 'u2',
      sender_code: 'VLT-PART-NEW',
      recipient_id: 'u1',
      recipient_code: 'VLT-DEMO-1001',
      body: 'After partner changed Vault ID',
      created_at: '2026-12-06T08:30:00Z',
    },
    {
      id: 'm3',
      sender_id: 'u3',
      sender_code: 'VLT-ALIC-3003',
      recipient_id: 'u1',
      recipient_code: 'VLT-DEMO-1001',
      body: 'Newer unread ping',
      created_at: '2026-12-06T09:00:00Z',
    },
  ];

  const convos = groupConversations(
    messages,
    'u1',
    {
      u2: {
        id: 'u2',
        vault_code: 'VLT-PART-NEW',
        display_name: 'Partner Desk',
      },
      u3: {
        id: 'u3',
        vault_code: 'VLT-ALIC-3003',
        display_name: 'Alice',
      },
    },
    {
      u2: '2026-12-06T08:30:00Z',
    }
  );

  assert.equal(convos.length, 2);
  assert.equal(convos[0].partnerId, 'u3');
  assert.equal(convos[0].partnerName, 'Alice');
  assert.equal(convos[0].unreadCount, 1);

  // m1 and m2 merged into single u2 thread despite code rename, and marked read
  assert.equal(convos[1].partnerId, 'u2');
  assert.equal(convos[1].partnerCode, 'VLT-PART-NEW');
  assert.equal(convos[1].messages.length, 2);
  assert.equal(convos[1].unreadCount, 0);

  assert.equal(isMessageUnread(messages[0], 'u1', undefined), false); // outgoing is never unread
  assert.equal(isMessageUnread(messages[2], 'u1', undefined), true);
  assert.equal(countUnreadForPartner(messages, 'u1', 'u3', undefined), 1);
  assert.equal(countUnreadForPartner(messages, 'u1', 'u3', '2026-12-06T09:00:00Z'), 0);
});

test('encodeChatDocumentMessage and parseChatMessageBody handle attachments and length limits cleanly', () => {
  const encoded = encodeChatDocumentMessage(
    {
      id: 'att-1',
      name: 'Tax_Assessment_2026.pdf',
      mime: 'application/pdf',
      size: 2048,
    },
    'Please review page 2'
  );
  const parsed = parseChatMessageBody(encoded);
  assert.equal(parsed.text, 'Please review page 2');
  assert.equal(parsed.attachment?.name, 'Tax_Assessment_2026.pdf');
  assert.equal(parsed.attachment?.id, 'att-1');
  assert.equal(formatMessagePreview(encoded), '📎 Tax_Assessment_2026.pdf — Please review page 2');

  const noCaption = encodeChatDocumentMessage({
    name: 'Invoice.png',
    mime: 'image/png',
    size: 512,
  });
  assert.equal(formatMessagePreview(noCaption), '📎 Invoice.png');

  const plain = parseChatMessageBody('Regular chat text');
  assert.equal(plain.attachment, null);
  assert.equal(plain.text, 'Regular chat text');
  assert.equal(formatMessagePreview('Regular chat text'), 'Regular chat text');

  const hugeCaption = 'A'.repeat(2500);
  const bounded = encodeChatDocumentMessage(
    { name: 'doc.txt', mime: 'text/plain', size: 10, url: 'https://example.com/' + 'x'.repeat(250) },
    hugeCaption
  );
  assert.equal(bounded.length <= 2000, true);
  assert.equal(parseChatMessageBody(bounded).attachment?.name, 'doc.txt');

  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(2048), '2.0 KB');
  assert.equal(formatBytes(2 * 1024 * 1024), '2.0 MB');
});

test('validateProfileName and getInitials enforce required names and clean initials', () => {
  assert.equal(validateProfileName('').ok, false);
  assert.equal(validateProfileName('A').ok, false);
  assert.equal(validateProfileName('   Satish   Kumar  ').value, 'Satish Kumar');
  assert.equal(validateProfileName('   Satish   Kumar  ').ok, true);
  assert.equal(validateProfileName('X'.repeat(61)).ok, false);

  assert.equal(getInitials('Satish Kumar'), 'SK');
  assert.equal(getInitials('Ananya'), 'AN');
  assert.equal(getInitials(''), 'V');
});
