const crypto = require("crypto");

/**
 * UUID v4 generator.
 * Node's crypto.randomUUID() generates RFC4122 v4 UUIDs.
 */
function uuidV4() {
  return crypto.randomUUID();
}

module.exports = { uuidV4 };

