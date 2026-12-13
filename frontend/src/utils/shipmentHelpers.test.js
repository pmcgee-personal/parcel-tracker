import { describe, it, expect } from "vitest";
import { getCarrierName } from "./shipmentHelpers";

describe("getCarrierName", () => {
  it("shows the names of the carriers the add form offers", () => {
    expect(getCarrierName("fedex")).toBe("FedEx");
    expect(getCarrierName("ups")).toBe("UPS");
    expect(getCarrierName("stamps_com")).toBe("USPS");
  });

  it("shows any other carrier exactly as the API sent it", () => {
    expect(getCarrierName("dhl_express")).toBe("dhl_express");
  });
});
