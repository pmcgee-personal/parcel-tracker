// Characterization tests for the shipment list as driven through <App />:
// loading, error state, pagination, refresh, row expansion and delete.
// They use only what a user sees and the fetch calls the app makes, so they
// must keep passing, unchanged, while fetch/pagination/delete logic moves
// out of App.jsx into a hook.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "./App";

const API_URL = "https://api.test/shipments";
const API_KEY = "test-key";

// The list endpoint tells the UI whether a shipment can be deleted. Mocked
// responses carry canDelete the way the backend rule (NY, AC, IT) sets it.
const DELETABLE_STATUSES = new Set(["NY", "AC", "IT"]);

const shipment = (trackingNumber, statusCode = "IT") => ({
  trackingNumber,
  carrier: "ups",
  direction: "Inbound",
  statusCode,
  statusDescription: `Status of ${trackingNumber}`,
  canDelete: DELETABLE_STATUSES.has(statusCode),
  events: [],
});

const pageBody = (shipments, page, totalPages) => ({
  ok: true,
  json: async () => ({ shipments, pagination: { page, totalPages } }),
});

let fetchMock;
let alertMock;
// Per-test routing: pages maps page number -> response factory.
let pages;
let deleteResponse;

beforeEach(() => {
  vi.stubEnv("VITE_API_BASE_URL", API_URL);
  vi.stubEnv("VITE_API_KEY", API_KEY);
  vi.spyOn(console, "error").mockImplementation(() => {});
  alertMock = vi.fn();
  vi.stubGlobal("alert", alertMock);
  pages = {};
  deleteResponse = () => ({ ok: true, json: async () => ({}) });
  fetchMock = vi.fn(async (url, options = {}) => {
    if (options.method === "DELETE") return deleteResponse();
    const page = Number(new URL(url).searchParams.get("page"));
    return pages[page]();
  });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const getCalls = () =>
  fetchMock.mock.calls.filter(([, options]) => options?.method !== "DELETE");
const getPages = () =>
  getCalls().map(([url]) => new URL(url).searchParams.get("page"));
const deleteCalls = () =>
  fetchMock.mock.calls.filter(([, options]) => options?.method === "DELETE");

const next = () => screen.getByRole("button", { name: "Next" });
const previous = () => screen.getByRole("button", { name: "Previous" });
const refresh = () =>
  screen.getByRole("button", { name: "Refresh shipment list" });
const deleteButton = (tn) =>
  screen.getByRole("button", { name: `Delete shipment ${tn}` });
const modalDelete = () => screen.getByRole("button", { name: "Delete" });

describe("shipment list", () => {
  it('shows the rows and "Page 1 of N" from the first response', async () => {
    pages[1] = () => pageBody([shipment("AAA111"), shipment("BBB222")], 1, 3);
    render(<App />);

    await screen.findByText("AAA111");
    expect(screen.getByText("BBB222")).toBeInTheDocument();
    expect(screen.getByText("Page 1 of 3")).toBeInTheDocument();
    expect(previous()).toBeDisabled();
    expect(next()).toBeEnabled();
  });

  it("shows an error message when the API answers with a failure", async () => {
    pages[1] = () => ({ ok: false, statusText: "Server Error" });
    render(<App />);

    await screen.findByText(
      "Could not load shipments. Please check your API deployment.",
    );
    expect(screen.queryByText("No tracked shipments found.")).toBeNull();
    expect(screen.queryByRole("button", { name: "Next" })).toBeNull();
  });

  it("shows the same error message when the request itself fails", async () => {
    pages[1] = () => {
      throw new Error("offline");
    };
    render(<App />);

    await screen.findByText(
      "Could not load shipments. Please check your API deployment.",
    );
  });

  it("clears the error after a later successful load", async () => {
    const user = userEvent.setup();
    pages[1] = () => ({ ok: false, statusText: "Server Error" });
    render(<App />);
    await screen.findByText(/Could not load shipments/);

    pages[1] = () => pageBody([shipment("AAA111")], 1, 1);
    await user.click(refresh());

    await screen.findByText("AAA111");
    expect(screen.queryByText(/Could not load shipments/)).toBeNull();
  });

  it("falls back to page 1 of 1 when the response has no pagination", async () => {
    pages[1] = () => ({
      ok: true,
      json: async () => ({ shipments: [shipment("AAA111")] }),
    });
    render(<App />);

    await screen.findByText("Page 1 of 1");
    expect(previous()).toBeDisabled();
    expect(next()).toBeDisabled();
  });

  it("asks for 10 per page with the API key header", async () => {
    pages[1] = () => pageBody([shipment("AAA111")], 1, 1);
    render(<App />);
    await screen.findByText("AAA111");

    const [url, options] = getCalls()[0];
    expect(url).toBe(`${API_URL}?page=1&pageSize=10`);
    expect(options).toEqual({ headers: { "x-api-key": API_KEY } });
  });

  it("moves forward and back with Next and Previous", async () => {
    const user = userEvent.setup();
    pages[1] = () => pageBody([shipment("AAA111")], 1, 3);
    pages[2] = () => pageBody([shipment("BBB222")], 2, 3);
    render(<App />);
    await screen.findByText("AAA111");

    await user.click(next());
    await screen.findByText("BBB222");
    expect(screen.getByText("Page 2 of 3")).toBeInTheDocument();
    expect(screen.queryByText("AAA111")).toBeNull();
    expect(previous()).toBeEnabled();

    await user.click(previous());
    await screen.findByText("AAA111");
    expect(screen.getByText("Page 1 of 3")).toBeInTheDocument();
    expect(getPages()).toEqual(["1", "2", "1"]);
  });

  it("disables Next on the last page", async () => {
    const user = userEvent.setup();
    pages[1] = () => pageBody([shipment("AAA111")], 1, 2);
    pages[2] = () => pageBody([shipment("BBB222")], 2, 2);
    render(<App />);
    await screen.findByText("AAA111");

    await user.click(next());
    await screen.findByText("BBB222");
    expect(next()).toBeDisabled();
  });

  it("Refresh reloads the page you are on, not page 1", async () => {
    const user = userEvent.setup();
    pages[1] = () => pageBody([shipment("AAA111")], 1, 3);
    pages[2] = () => pageBody([shipment("BBB222")], 2, 3);
    render(<App />);
    await screen.findByText("AAA111");
    await user.click(next());
    await screen.findByText("BBB222");

    await user.click(refresh());

    await waitFor(() => expect(getPages()).toEqual(["1", "2", "2"]));
    await screen.findByText("BBB222");
  });

  it("shows the empty message when there are no shipments", async () => {
    pages[1] = () => pageBody([], 1, 1);
    render(<App />);

    await screen.findByText("No tracked shipments found.");
    expect(screen.queryByRole("button", { name: "Next" })).toBeNull();
  });

  it("expands and collapses a row, and keeps it expanded across a refresh", async () => {
    const user = userEvent.setup();
    pages[1] = () => pageBody([shipment("AAA111")], 1, 1);
    render(<App />);
    await screen.findByText("AAA111");

    await user.click(
      screen.getByRole("button", { name: "Expand shipment details" }),
    );
    expect(
      screen.getByRole("button", { name: "Collapse shipment details" }),
    ).toHaveAttribute("aria-expanded", "true");

    await user.click(refresh());
    await screen.findByRole("button", { name: "Collapse shipment details" });

    await user.click(
      screen.getByRole("button", { name: "Collapse shipment details" }),
    );
    expect(
      screen.getByRole("button", { name: "Expand shipment details" }),
    ).toHaveAttribute("aria-expanded", "false");
  });
});

describe("deleting a shipment", () => {
  it("offers Delete only for not-yet-delivered statuses (NY, AC, IT)", async () => {
    pages[1] = () =>
      pageBody(
        [
          shipment("NY1", "NY"),
          shipment("AC1", "AC"),
          shipment("IT1", "IT"),
          shipment("DE1", "DE"),
          shipment("OFD1", "OFD"),
        ],
        1,
        1,
      );
    render(<App />);
    await screen.findByText("DE1");

    expect(deleteButton("NY1")).toBeInTheDocument();
    expect(deleteButton("AC1")).toBeInTheDocument();
    expect(deleteButton("IT1")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Delete shipment DE1" }),
    ).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Delete shipment OFD1" }),
    ).toBeNull();
  });

  it("trusts canDelete from the API, not the status", async () => {
    pages[1] = () =>
      pageBody(
        [
          { ...shipment("DEL1", "DE"), canDelete: true },
          { ...shipment("ITX1", "IT"), canDelete: false },
        ],
        1,
        1,
      );
    render(<App />);
    await screen.findByText("DEL1");

    expect(deleteButton("DEL1")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Delete shipment ITX1" }),
    ).toBeNull();
  });

  it("hides Delete when the API response has no canDelete field", async () => {
    const { canDelete, ...withoutFlag } = shipment("OLD1", "IT");
    expect(canDelete).toBe(true);
    pages[1] = () => pageBody([withoutFlag], 1, 1);
    render(<App />);
    await screen.findByText("OLD1");

    expect(
      screen.queryByRole("button", { name: "Delete shipment OLD1" }),
    ).toBeNull();
  });

  it("asks for confirmation, showing the shipment, and Cancel deletes nothing", async () => {
    const user = userEvent.setup();
    pages[1] = () => pageBody([shipment("AAA111")], 1, 1);
    render(<App />);
    await screen.findByText("AAA111");

    await user.click(deleteButton("AAA111"));

    const dialog = screen.getByText("Delete shipment?").parentElement;
    expect(within(dialog).getByText("AAA111")).toBeInTheDocument();
    expect(
      within(dialog).getByText(/This action cannot be undone/),
    ).toBeInTheDocument();
    expect(within(dialog).getByText("Status of AAA111")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(screen.queryByText("Delete shipment?")).toBeNull();
    expect(deleteCalls()).toHaveLength(0);
    expect(alertMock).not.toHaveBeenCalled();
  });

  it("confirming sends DELETE, alerts, closes the dialog and reloads the same page", async () => {
    const user = userEvent.setup();
    pages[1] = () => pageBody([shipment("AAA111")], 1, 3);
    pages[2] = () => pageBody([shipment("BBB222"), shipment("CCC333")], 2, 3);
    render(<App />);
    await screen.findByText("AAA111");
    await user.click(next());
    await screen.findByText("BBB222");

    await user.click(deleteButton("BBB222"));
    pages[2] = () => pageBody([shipment("CCC333")], 2, 3);
    await user.click(modalDelete());

    await waitFor(() =>
      expect(alertMock).toHaveBeenCalledWith("Shipment deleted successfully"),
    );
    expect(deleteCalls()).toHaveLength(1);
    const [url, options] = deleteCalls()[0];
    expect(url).toBe(`${API_URL}/BBB222`);
    expect(options).toEqual({
      method: "DELETE",
      headers: { "x-api-key": API_KEY },
    });

    await waitFor(() => expect(screen.queryByText("BBB222")).toBeNull());
    expect(screen.getByText("CCC333")).toBeInTheDocument();
    expect(screen.queryByText("Delete shipment?")).toBeNull();
    expect(screen.getByText("Page 2 of 3")).toBeInTheDocument();
    expect(getPages()).toEqual(["1", "2", "2"]);
  });

  it("steps back a page when the last shipment on a later page is deleted", async () => {
    const user = userEvent.setup();
    pages[1] = () => pageBody([shipment("AAA111")], 1, 2);
    pages[2] = () => pageBody([shipment("BBB222")], 2, 2);
    render(<App />);
    await screen.findByText("AAA111");
    await user.click(next());
    await screen.findByText("BBB222");

    await user.click(deleteButton("BBB222"));
    pages[1] = () => pageBody([shipment("AAA111")], 1, 1);
    await user.click(modalDelete());

    await screen.findByText("Page 1 of 1");
    expect(getPages()).toEqual(["1", "2", "1"]);
  });

  it("stays on page 1 when the only shipment on page 1 is deleted", async () => {
    const user = userEvent.setup();
    pages[1] = () => pageBody([shipment("AAA111")], 1, 1);
    render(<App />);
    await screen.findByText("AAA111");

    await user.click(deleteButton("AAA111"));
    pages[1] = () => pageBody([], 1, 1);
    await user.click(modalDelete());

    await screen.findByText("No tracked shipments found.");
    expect(getPages()).toEqual(["1", "1"]);
  });

  it('shows "Deleting..." and disables both buttons while the request is in flight', async () => {
    const user = userEvent.setup();
    pages[1] = () => pageBody([shipment("AAA111")], 1, 1);
    render(<App />);
    await screen.findByText("AAA111");

    let finish;
    deleteResponse = () =>
      new Promise((resolve) => {
        finish = () => resolve({ ok: true, json: async () => ({}) });
      });
    await user.click(deleteButton("AAA111"));
    await user.click(modalDelete());

    const busy = await screen.findByRole("button", { name: "Deleting..." });
    expect(busy).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();

    pages[1] = () => pageBody([], 1, 1);
    finish();
    await screen.findByText("No tracked shipments found.");
  });

  it("on a failed delete: alerts the API message, keeps the dialog, does not reload", async () => {
    const user = userEvent.setup();
    pages[1] = () => pageBody([shipment("AAA111")], 1, 1);
    render(<App />);
    await screen.findByText("AAA111");

    deleteResponse = () => ({
      ok: false,
      json: async () => ({ message: "Carrier says no" }),
    });
    await user.click(deleteButton("AAA111"));
    await user.click(modalDelete());

    await waitFor(() =>
      expect(alertMock).toHaveBeenCalledWith(
        "Error deleting shipment: Carrier says no",
      ),
    );
    expect(screen.getByText("Delete shipment?")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delete" })).toBeEnabled();
    expect(getPages()).toEqual(["1"]);
  });

  it("uses a default message when the failed delete has no message", async () => {
    const user = userEvent.setup();
    pages[1] = () => pageBody([shipment("AAA111")], 1, 1);
    render(<App />);
    await screen.findByText("AAA111");

    deleteResponse = () => ({ ok: false, json: async () => ({}) });
    await user.click(deleteButton("AAA111"));
    await user.click(modalDelete());

    await waitFor(() =>
      expect(alertMock).toHaveBeenCalledWith(
        "Error deleting shipment: Failed to delete shipment",
      ),
    );
  });

  it("alerts the error when the delete request itself fails", async () => {
    const user = userEvent.setup();
    pages[1] = () => pageBody([shipment("AAA111")], 1, 1);
    render(<App />);
    await screen.findByText("AAA111");

    deleteResponse = () => {
      throw new Error("offline");
    };
    await user.click(deleteButton("AAA111"));
    await user.click(modalDelete());

    await waitFor(() =>
      expect(alertMock).toHaveBeenCalledWith(
        "Error deleting shipment: offline",
      ),
    );
  });
});
