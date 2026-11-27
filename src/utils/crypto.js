const crypto = require('crypto');
const env = require('../config/env');

function getKey() {
  return crypto.createHash('sha256').update(String(env.tokenEncryptionKey)).digest();
}

function encryptToken(plainText) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getKey(), iv);
  let encrypted = cipher.update(plainText, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  const authTag = cipher.getAuthTag().toString('hex');
  return {
    encryptedAccessToken: encrypted,
    tokenIv: iv.toString('hex'),
    tokenAuthTag: authTag,
  };
}

function decryptToken(encryptedAccessToken, tokenIv, tokenAuthTag) {
  if (!encryptedAccessToken || !tokenIv || !tokenAuthTag) {
    return null;
  }
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    getKey(),
    Buffer.from(tokenIv, 'hex')
  );
  decipher.setAuthTag(Buffer.from(tokenAuthTag, 'hex'));
  let decrypted = decipher.update(encryptedAccessToken, 'hex', 'utf8');
  decrypted += decipher.final('utf8');
  return decrypted;
}

module.exports = { encryptToken, decryptToken };

