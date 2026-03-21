const crypto = require("crypto");

const PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/;

function isStrongPassword(password) {
  return typeof password === "string" && PASSWORD_REGEX.test(password);
}

function generateTemporaryPassword(length = 14) {
  // Exclude ambiguous chars. Include upper/lower/number/special sets.
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const lower = "abcdefghijkmnopqrstuvwxyz";
  const nums = "23456789";
  const special = "!@#$%^&*";
  const all = upper + lower + nums + special;

  const bytes = crypto.randomBytes(length);
  const chars = [];
  for (let i = 0; i < length; i += 1) {
    chars.push(all[bytes[i] % all.length]);
  }

  // Ensure policy requirements are always present.
  chars[0] = upper[bytes[0] % upper.length];
  chars[1] = lower[bytes[1] % lower.length];
  chars[2] = nums[bytes[2] % nums.length];
  chars[3] = special[bytes[3] % special.length];

  return chars.join("");
}

module.exports = {
  isStrongPassword,
  generateTemporaryPassword,
};

