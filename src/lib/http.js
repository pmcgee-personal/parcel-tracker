// Shared per-request helpers used by every API Gateway-backed Lambda handler.
// COMMON_RESPONSE_HEADERS holds the headers every API route sends. Per-route
// CORS headers (Allow-Methods/-Headers) differ, so each handler spreads the
// common set and adds its own.

// The only browser origin allowed to call the API. It must match AllowOrigin
// under Globals > Api > Cors in template.yaml (test/cors-origin.test.js checks).
const ALLOWED_ORIGIN = "https://wismo.mcgeestudios.com";

const COMMON_RESPONSE_HEADERS = Object.freeze({
  "Content-Type": "application/json",
  "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
  "X-Robots-Tag": "noindex, nofollow",
});

function generateRequestId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
}

// Returns a jsonResponse(statusCode, body) function bound to a fixed set of
// response headers, so each handler only declares its headers object once.
function makeJsonResponse(headers) {
  return (statusCode, body) => ({
    statusCode,
    headers,
    body: JSON.stringify(body),
  });
}

module.exports = {
  ALLOWED_ORIGIN,
  COMMON_RESPONSE_HEADERS,
  generateRequestId,
  makeJsonResponse,
};
