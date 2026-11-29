const crypto = require('crypto');

function keyFor(filePath) {
  return crypto.createHash('sha1').update(filePath).digest('hex');
}

module.exports = { keyFor };
