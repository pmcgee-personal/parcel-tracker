// Pins the exact response headers of the API handlers so refactors of how
// they are built can't change what goes over the wire.
process.env.AWS_REGION = "us-west-2";

const test = require("node:test");
const assert = require("node:assert/strict");

const Module = require("module");
const originalRequire = Module.prototype.require;

class FakeCommand {
  constructor(params) {
    this.params = params;
  }
}

Module.prototype.require = function (id) {
  if (id === "@aws-sdk/lib-dynamodb") {
    return {
      GetCommand: FakeCommand,
      PutCommand: FakeCommand,
      DeleteCommand: FakeCommand,
      QueryCommand: FakeCommand,
    };
  }
  if (id === "@aws-sdk/client-secrets-manager") {
    return {
      SecretsManagerClient: function () {
        return { send: async () => ({}) };
      },
      GetSecretValueCommand: FakeCommand,
    };
  }
  if (id === "../../lib/ddb") {
    return {
      docClient: { send: async () => ({}) },
      SHIPMENTS_TABLE: "Shipments",
      EVENTS_TABLE: "Events",
      scanAll: async () => [],
      queryEventsForTracking: async () => [],
      batchWrite: async () => {},
      queryEventIdentities: async () => [],
    };
  }
  return originalRequire.apply(this, arguments);
};

const { handler: deleteHandler } = require("../src/handlers/delete/index.js");
const { handler: listHandler } = require("../src/handlers/list/index.js");
const { handler: trackHandler } = require("../src/handlers/track/index.js");

test("delete handler response headers are unchanged", async () => {
  const res = await deleteHandler({ pathParameters: {} });
  assert.equal(res.statusCode, 400);
  assert.deepEqual(res.headers, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "https://wismo.mcgeestudios.com",
    "Access-Control-Allow-Methods": "DELETE,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type,X-Api-Key",
    "X-Robots-Tag": "noindex, nofollow",
  });
});

test("list handler response headers are unchanged", async () => {
  const res = await listHandler({});
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.headers, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "https://wismo.mcgeestudios.com",
    "X-Robots-Tag": "noindex, nofollow",
  });
});

test("track handler response headers are unchanged", async () => {
  const res = await trackHandler({ body: "not json" });
  assert.equal(res.statusCode, 400);
  assert.deepEqual(res.headers, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "https://wismo.mcgeestudios.com",
    "Access-Control-Allow-Methods": "POST,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "X-Robots-Tag": "noindex, nofollow",
  });
});
