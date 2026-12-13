import test from 'node:test';
import assert from 'node:assert/strict';
import {
  decryptBytes,
  derivePasswordKey,
  encryptBytes,
  generateSaltBase64,
  generateVaultMasterKey,
  getPreviewMimeType,
  unwrapVaultKey,
  wrapVaultKey,
} from './crypto';

test('AES-GCM VLY1 encrypt/decrypt round-trip preserves exact bytes', async () => {
  const salt = generateSaltBase64();
  const passwordKey = await derivePasswordKey('correct-horse-battery', salt);
  const masterKey = await generateVaultMasterKey();
  const wrapped = await wrapVaultKey(masterKey, passwordKey);
  const unwrapped = await unwrapVaultKey(wrapped, passwordKey);

  const payload = new TextEncoder().encode('Confidential receipt #402 — ₹1,250.00');
  const encrypted = await encryptBytes(payload.buffer, unwrapped);

  // Verify VLY1 magic header
  assert.equal(String.fromCharCode(...encrypted.slice(0, 4)), 'VLY1');

  const decrypted = await decryptBytes(encrypted.buffer as ArrayBuffer, unwrapped);
  assert.equal(new TextDecoder().decode(decrypted), 'Confidential receipt #402 — ₹1,250.00');
});

test('wrapped vault master key can be re-wrapped for a new password without re-encrypting files', async () => {
  const salt1 = generateSaltBase64();
  const oldPasswordKey = await derivePasswordKey('old-password-123', salt1);
  const masterKey = await generateVaultMasterKey();

  const payload = new TextEncoder().encode('Tax return 2026');
  const encryptedFile = await encryptBytes(payload.buffer, masterKey);

  // User changes password: wrap existing masterKey with new passwordKey
  const salt2 = generateSaltBase64();
  const newPasswordKey = await derivePasswordKey('new-password-456', salt2);
  const rewrapped = await wrapVaultKey(masterKey, newPasswordKey);
  const unlockedWithNewPassword = await unwrapVaultKey(rewrapped, newPasswordKey);

  const decrypted = await decryptBytes(encryptedFile.buffer as ArrayBuffer, unlockedWithNewPassword);
  assert.equal(new TextDecoder().decode(decrypted), 'Tax return 2026');
});

test('getPreviewMimeType excludes unsafe types like svg/html and resolves vaultly suffixes', () => {
  assert.equal(getPreviewMimeType('uid/entries/123.png.vaultly'), 'image/png');
  assert.equal(getPreviewMimeType('Certificate.pdf'), 'application/pdf');
  assert.equal(getPreviewMimeType('payload.svg'), null);
  assert.equal(getPreviewMimeType('page.html'), null);
});
