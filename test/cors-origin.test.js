const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const { ALLOWED_ORIGIN, COMMON_RESPONSE_HEADERS } = require("../src/lib/http");

test("CORS - the API only allows the dashboard origin, never a wildcard", () => {
  assert.equal(ALLOWED_ORIGIN, "https://wismo.mcgeestudios.com");
  assert.equal(
    COMMON_RESPONSE_HEADERS["Access-Control-Allow-Origin"],
    ALLOWED_ORIGIN,
  );
});

test("CORS - template.yaml AllowOrigin matches the origin the handlers send", () => {
  const template = fs.readFileSync(
    path.join(__dirname, "..", "template.yaml"),
    "utf8",
  );
  const match = template.match(/^\s*AllowOrigin:\s*"'([^']+)'"\s*$/m);
  assert.ok(match, "AllowOrigin not found in template.yaml");
  assert.equal(match[1], ALLOWED_ORIGIN);
});
