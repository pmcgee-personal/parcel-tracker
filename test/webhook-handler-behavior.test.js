// Characterization ("golden master") test for src/handlers/webhook/index.js.
//
// Runs the real handler through 20 scenarios with DynamoDB and ntfy stubbed,
// records everything it does (every DynamoDB command, every push, the HTTP
// response) and compares it to test/fixtures/webhook-behavior.golden.json,
// which was captured from the handler BEFORE it was split into steps. A
// refactor of the handler must keep every scenario byte-identical. Volatile
// values (timestamps, request ids, today's date) are normalized to
// placeholders.
//
// If you change webhook behavior ON PURPOSE (a fix or feature, never a
// refactor), regenerate the transcript with:
//   UPDATE_GOLDEN=1 node --test test/webhook-handler-behavior.test.js
process.env.AWS_REGION = "us-west-2";
process.env.NTFY_URL = "https://ntfy.sh/test";

const test = require("node:test");
const assert = require("node:assert/strict");

const Module = require("module");
const originalRequire = Module.prototype.require;

class GetCommand {
  constructor(params) {
    this.params = params;
  }
}
class PutCommand extends GetCommand {}
class UpdateCommand extends GetCommand {}

let scenario = null; // the scenario currently running
let commands = [];

const mockDocClient = {
  send: async (command) => {
    const type = command.constructor.name.replace("Command", "");
    commands.push({ type, params: command.params });
    return scenario.respond(type, command.params);
  },
};

Module.prototype.require = function (id) {
  if (id === "@aws-sdk/lib-dynamodb") {
    return { GetCommand, PutCommand, UpdateCommand };
  }
  if (id === "../../lib/ddb") {
    return {
      docClient: mockDocClient,
      SHIPMENTS_TABLE: "Shipments",
      EVENTS_TABLE: "Events",
      queryEventIdentities: async () => scenario.identities(),
    };
  }
  return originalRequire.apply(this, arguments);
};

const ntfyCalls = [];
global.fetch = async (url, options) => {
  ntfyCalls.push({
    body: options.body,
    title: options.headers.Title,
    priority: options.headers.Priority,
    tags: options.headers.Tags,
  });
  return { ok: true, status: 200 };
};

const { handler } = require("../src/handlers/webhook/index.js");
const { getLocalDateString } = require("../src/lib/dates");

const TODAY = getLocalDateString();

const ddbError = (name, httpStatusCode) => {
  const e = new Error(name);
  e.name = name;
  e.code = name;
  if (httpStatusCode) e.$metadata = { httpStatusCode };
  return e;
};

const ev = (n, extra = {}) => ({
  occurred_at: `2026-12-0${n}T10:00:00Z`,
  carrier_occurred_at: `2026-12-0${n}T02:00:00`,
  description: `Scan ${n}`,
  city_locality: "Austin",
  state_province: "TX",
  status_code: "IT",
  ...extra,
});

const payload = (overrides = {}) =>
  JSON.stringify({
    data: {
      tracking_number: "TRK1",
      status_code: "IT",
      status_description: "In Transit",
      carrier_status_code: "X",
      ship_date: "2026-12-01",
      estimated_delivery_date: "2026-12-11T17:00:00",
      // Deliberately newest-first-not-guaranteed: the handler must pick the newest.
      events: [ev(2), ev(5), ev(3)],
      ...overrides,
    },
  });

const ok = () => ({});
// Default responders. `item` is the existing Shipments row (or undefined).
const base = (item, overrides = {}) => ({
  verify: false,
  event: { body: payload() },
  identities: () => [],
  respond: (type) => (type === "Get" ? (item ? { Item: item } : {}) : ok()),
  ...overrides,
});

const SCENARIOS = {
  new_shipment_three_events: base(undefined),
  edd_changed_logs_history: base({
    estimatedDeliveryDate: "2026-12-09T17:00:00.000Z",
    direction: "Inbound",
    source: "Shop",
  }),
  edd_same_day_no_history: base({
    estimatedDeliveryDate: "2026-12-11T17:00:00.000Z",
  }),
  ofd_first_time_today: base(
    { direction: "Inbound", source: "Modern Toss", lastOfdDate: "2000-01-01" },
    {
      event: {
        body: payload({ status_detail_code: "OUT_FOR_DELIVERY" }),
      },
    },
  ),
  ofd_already_sent_today: base(
    { direction: "Inbound", source: "Modern Toss", lastOfdDate: TODAY },
    {
      event: {
        body: payload({ status_detail_code: "OUT_FOR_DELIVERY" }),
      },
    },
  ),
  ofd_concurrent_duplicate_race: base(
    { direction: "Inbound", source: "Modern Toss" },
    {
      event: {
        body: payload({ status_detail_code: "OUT_FOR_DELIVERY" }),
      },
      respond: (type) => {
        if (type === "Get") return { Item: { direction: "Inbound" } };
        if (type === "Update")
          throw ddbError("ConditionalCheckFailedException");
        return ok();
      },
    },
  ),
  delivered_outbound_pushes: base(
    { direction: "Outbound", source: "Etsy Shop" },
    { event: { body: payload({ status_code: "DE" }) } },
  ),
  exception_inbound_pushes: base(
    { direction: "Inbound", source: "Shop" },
    { event: { body: payload({ status_code: "EX" }) } },
  ),
  delivered_unknown_direction: base(undefined, {
    event: { body: payload({ status_code: "DE" }) },
  }),
  duplicate_events_known_and_conditional: base(
    { direction: "Inbound" },
    {
      identities: () => [
        { carrierOccurredAt: "2026-12-02T02:00:00", description: "Scan 2" },
      ],
      respond: (type, params) => {
        if (type === "Get") return { Item: { direction: "Inbound" } };
        if (type === "Put" && params.Item.description === "Scan 5") {
          throw ddbError("ConditionalCheckFailedException");
        }
        return ok();
      },
    },
  ),
  event_write_permanent_failure: base(undefined, {
    respond: (type, params) => {
      if (type === "Put" && params.Item.description === "Scan 3") {
        throw ddbError("ValidationException", 400);
      }
      return ok();
    },
  }),
  fetch_shipment_fails_continues: base(undefined, {
    respond: (type) => {
      if (type === "Get") throw ddbError("ValidationException", 400);
      return ok();
    },
  }),
  update_fails_permanent: base(undefined, {
    respond: (type) => {
      if (type === "Update") throw ddbError("ValidationException", 400);
      return ok();
    },
  }),
  update_fails_transient_503: base(undefined, {
    respond: (type) => {
      if (type === "Update") throw ddbError("ServiceUnavailable", 503);
      return ok();
    },
  }),
  identity_query_fails_writes_all: base(undefined, {
    identities: () => {
      throw ddbError("ResourceNotFoundException");
    },
  }),
  payload_without_events_uses_last_event: base(undefined, {
    event: {
      body: payload({
        events: undefined,
        last_event: { occurred_at: "2026-12-07T09:00:00Z" },
      }),
    },
  }),
  missing_body: base(undefined, { event: {} }),
  missing_data_object: base(undefined, {
    event: { body: JSON.stringify({ nope: 1 }) },
  }),
  missing_tracking_number: base(undefined, {
    event: { body: JSON.stringify({ data: { status_code: "IT" } }) },
  }),
  signature_headers_missing: base(undefined, { verify: true }),
};

// Replace values that change run to run with stable placeholders.
function normalize(value, requestId) {
  const walk = (v) => {
    if (v === TODAY) return "<TODAY>";
    if (typeof v === "string") {
      return v === requestId ? "<REQ>" : v.split(requestId).join("<REQ>");
    }
    if (Array.isArray(v)) return v.map((x) => walk(x));
    if (v && typeof v === "object") {
      const out = {};
      for (const [k, val] of Object.entries(v)) {
        out[k] = ["createdAt", "recordedAt", ":u"].includes(k)
          ? "<TS>"
          : walk(val);
      }
      return out;
    }
    return v;
  };
  return walk(value);
}

async function run(name) {
  scenario = SCENARIOS[name];
  commands = [];
  ntfyCalls.length = 0;
  if (scenario.verify) delete process.env.WEBHOOK_VERIFY_DISABLED;
  else process.env.WEBHOOK_VERIFY_DISABLED = "true";

  const res = await handler(scenario.event);
  const body = JSON.parse(res.body);
  const requestId = body.requestId;

  return normalize(
    {
      statusCode: res.statusCode,
      headers: res.headers || null,
      body,
      commands,
      ntfy: [...ntfyCalls],
    },
    requestId,
  );
}

const fs = require("fs");
const path = require("path");

// One line per DynamoDB command / push so the file stays reviewable in a diff.
function formatGolden(all) {
  const one = (v) => JSON.stringify(v);
  const list = (items) =>
    items.length
      ? `[\n${items.map((i) => `      ${one(i)}`).join(",\n")}\n    ]`
      : "[]";
  const blocks = Object.entries(all).map(
    ([name, r]) =>
      `  ${one(name)}: {\n` +
      `    "statusCode": ${one(r.statusCode)},\n` +
      `    "headers": ${one(r.headers)},\n` +
      `    "body": ${one(r.body)},\n` +
      `    "commands": ${list(r.commands)},\n` +
      `    "ntfy": ${list(r.ntfy)}\n` +
      `  }`,
  );
  return `{\n${blocks.join(",\n")}\n}\n`;
}

const GOLDEN_PATH = path.join(
  __dirname,
  "fixtures",
  "webhook-behavior.golden.json",
);

if (process.env.UPDATE_GOLDEN === "1") {
  test("regenerate webhook golden transcript", async () => {
    const out = {};
    for (const name of Object.keys(SCENARIOS)) out[name] = await run(name);
    fs.mkdirSync(path.dirname(GOLDEN_PATH), { recursive: true });
    fs.writeFileSync(GOLDEN_PATH, formatGolden(out));
  });
} else {
  const GOLDEN = JSON.parse(fs.readFileSync(GOLDEN_PATH, "utf8"));
  for (const name of Object.keys(SCENARIOS)) {
    test(`webhook handler behavior is unchanged: ${name}`, async () => {
      assert.deepEqual(await run(name), GOLDEN[name]);
    });
  }
}
