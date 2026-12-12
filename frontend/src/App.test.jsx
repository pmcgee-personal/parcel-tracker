// Characterization tests for the new-shipment form as driven through <App />.
// They use only what a user sees (labels, buttons, messages) and the fetch
// calls the app makes, so they must keep passing, unchanged, while the form's
// state moves out of App.jsx.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "./App";

const API_URL = "https://api.test/shipments";
const API_KEY = "test-key";

const listResponse = () => ({
  ok: true,
  json: async () => ({
    shipments: [],
    pagination: { page: 1, totalPages: 1 },
  }),
});

let postResponse;
let fetchMock;

beforeEach(() => {
  vi.stubEnv("VITE_API_BASE_URL", API_URL);
  vi.stubEnv("VITE_API_KEY", API_KEY);
  postResponse = () => ({ ok: true, json: async () => ({}) });
  fetchMock = vi.fn(async (url, options = {}) =>
    options.method === "POST" ? postResponse() : listResponse(),
  );
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const field = {
  tracking: () => screen.getByLabelText("Tracking number (required)"),
  carrier: () => screen.getByLabelText("Carrier selection (required)"),
  serviceLevel: () => screen.getByLabelText("Service level (optional)"),
  source: () => screen.getByLabelText("Source (optional)"),
  direction: () => screen.getByLabelText("Shipment direction"),
  submit: () => screen.getByRole("button", { name: "Add tracking number" }),
  refresh: () => screen.getByRole("button", { name: "Refresh shipment list" }),
};

const postCalls = () =>
  fetchMock.mock.calls.filter(([, options]) => options?.method === "POST");
const getCalls = () =>
  fetchMock.mock.calls.filter(([, options]) => options?.method !== "POST");

async function renderApp() {
  render(<App />);
  await screen.findByText("No tracked shipments found.");
}

async function fillValidForm(user) {
  await user.type(field.tracking(), " 1Z-999 AA10 ");
  await user.selectOptions(field.carrier(), "ups");
  await user.selectOptions(field.direction(), "Outbound");
  await user.type(field.serviceLevel(), "Ground <b>Saver</b>");
  await user.type(field.source(), "Etsy Shop");
}

describe("new-shipment form", () => {
  it("loads page 1 on startup and starts with an empty, disabled form", async () => {
    await renderApp();

    expect(getCalls()).toHaveLength(1);
    const [url, options] = getCalls()[0];
    expect(url).toBe(`${API_URL}?page=1&pageSize=10`);
    expect(options).toEqual({ headers: { "x-api-key": API_KEY } });

    expect(field.tracking()).toHaveValue("");
    expect(field.carrier()).toHaveValue("");
    expect(field.serviceLevel()).toHaveValue("");
    expect(field.source()).toHaveValue("");
    expect(field.direction()).toHaveValue("Inbound");
    expect(field.submit()).toBeDisabled();
    expect(field.submit()).toHaveTextContent("Add Shipment");
  });

  it("offers exactly the expected carriers and directions", async () => {
    await renderApp();
    const carriers = Array.from(field.carrier().options).map((o) => [
      o.value,
      o.textContent,
    ]);
    expect(carriers).toEqual([
      ["", "Select Carrier"],
      ["fedex", "FedEx"],
      ["ups", "UPS"],
      ["stamps_com", "USPS"],
    ]);
    const directions = Array.from(field.direction().options).map(
      (o) => o.value,
    );
    expect(directions).toEqual(["Inbound", "Outbound"]);
  });

  it("enables Add only once tracking (3+ chars after cleanup) and carrier are valid", async () => {
    const user = userEvent.setup();
    await renderApp();

    await user.type(field.tracking(), "ab");
    await user.selectOptions(field.carrier(), "ups");
    expect(field.submit()).toBeDisabled(); // only 2 characters

    await user.type(field.tracking(), "c");
    expect(field.submit()).toBeEnabled();

    await user.clear(field.tracking());
    await user.type(field.tracking(), "--- ...");
    expect(field.submit()).toBeDisabled(); // nothing survives sanitising
  });

  it("keeps Add disabled without a carrier", async () => {
    const user = userEvent.setup();
    await renderApp();
    await user.type(field.tracking(), "ABC123");
    expect(field.submit()).toBeDisabled();
  });

  it("posts the sanitised shipment, confirms, clears the form and reloads page 1", async () => {
    const user = userEvent.setup();
    await renderApp();
    await fillValidForm(user);

    await user.click(field.submit());

    await screen.findByText("Successfully added 1Z999AA10");

    expect(postCalls()).toHaveLength(1);
    const [url, options] = postCalls()[0];
    expect(url).toBe(API_URL);
    expect(options.method).toBe("POST");
    expect(options.headers).toEqual({
      "Content-Type": "application/json",
      "x-api-key": API_KEY,
    });
    expect(options.body).toBe(
      JSON.stringify({
        trackingNumber: "1Z999AA10",
        carrier: "ups",
        direction: "Outbound",
        serviceLevel: "Ground Saver",
        source: "Etsy Shop",
      }),
    );

    expect(field.tracking()).toHaveValue("");
    expect(field.carrier()).toHaveValue("");
    expect(field.direction()).toHaveValue("Inbound");
    expect(field.serviceLevel()).toHaveValue("");
    expect(field.source()).toHaveValue("");

    // initial load + reload of page 1 after the add
    await waitFor(() => expect(getCalls()).toHaveLength(2));
    expect(getCalls()[1][0]).toBe(getCalls()[0][0]);
    expect(field.submit()).toHaveTextContent("Add Shipment");
  });

  it('shows "Adding..." and disables the button while the post is in flight', async () => {
    const user = userEvent.setup();
    let release;
    postResponse = () =>
      new Promise((resolve) => {
        release = () => resolve({ ok: true, json: async () => ({}) });
      });
    await renderApp();
    await user.type(field.tracking(), "ABC123");
    await user.selectOptions(field.carrier(), "fedex");

    await user.click(field.submit());

    await waitFor(() => expect(field.submit()).toHaveTextContent("Adding..."));
    expect(field.submit()).toBeDisabled();

    release();
    await screen.findByText("Successfully added ABC123");
    await waitFor(() =>
      expect(field.submit()).toHaveTextContent("Add Shipment"),
    );
  });

  it("shows an error and keeps what was typed when the API rejects the shipment", async () => {
    const user = userEvent.setup();
    postResponse = () => ({ ok: false, json: async () => ({}) });
    await renderApp();
    await fillValidForm(user);

    await user.click(field.submit());

    await screen.findByText("Failed to add tracking number");
    expect(field.tracking()).toHaveValue(" 1Z-999 AA10 ");
    expect(field.carrier()).toHaveValue("ups");
    expect(field.direction()).toHaveValue("Outbound");
    expect(field.serviceLevel()).toHaveValue("Ground <b>Saver</b>");
    expect(field.source()).toHaveValue("Etsy Shop");
    expect(getCalls()).toHaveLength(1); // no reload after a failure
    expect(field.submit()).toBeEnabled();
  });

  it("shows the network error message when the request itself fails", async () => {
    const user = userEvent.setup();
    fetchMock.mockImplementation(async (url, options = {}) => {
      if (options.method === "POST") throw new Error("boom");
      return listResponse();
    });
    await renderApp();
    await user.type(field.tracking(), "ABC123");
    await user.selectOptions(field.carrier(), "ups");

    await user.click(field.submit());

    await screen.findByText("boom");
    expect(field.tracking()).toHaveValue("ABC123");
  });

  it("clears the success message after 3 seconds", async () => {
    const user = userEvent.setup();
    await renderApp();
    await user.type(field.tracking(), "ABC123");
    await user.selectOptions(field.carrier(), "ups");
    vi.useFakeTimers({ shouldAdvanceTime: true });

    await user.click(field.submit());
    await screen.findByText("Successfully added ABC123");

    await vi.advanceTimersByTimeAsync(2900);
    expect(screen.getByText("Successfully added ABC123")).toBeInTheDocument();
    await vi.advanceTimersByTimeAsync(200);
    await waitFor(() =>
      expect(
        screen.queryByText("Successfully added ABC123"),
      ).not.toBeInTheDocument(),
    );
  });

  it("refreshes the current page from the Refresh button", async () => {
    const user = userEvent.setup();
    await renderApp();
    await user.click(field.refresh());
    await waitFor(() => expect(getCalls()).toHaveLength(2));
    expect(new URL(getCalls()[1][0]).searchParams.get("page")).toBe("1");
  });
});
