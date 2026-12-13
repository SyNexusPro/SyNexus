import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { checkoutPolicyForPlatform, resolveCheckoutPlatform } from "./appleIap.js";

describe("appleIap platform policy", () => {
  it("routes iOS to Apple IAP", () => {
    const platform = resolveCheckoutPlatform({ capacitorPlatform: "ios" });
    assert.equal(platform, "ios");
    assert.equal(checkoutPolicyForPlatform(platform).digitalUnlock, "apple_iap");
    assert.equal(checkoutPolicyForPlatform(platform).preserveWebMembership, true);
  });

  it("keeps Android on web subscribe", () => {
    const platform = resolveCheckoutPlatform({ capacitorPlatform: "android" });
    assert.equal(checkoutPolicyForPlatform(platform).digitalUnlock, "web_subscribe");
  });

  it("keeps web complimentary-only while checkout disabled", () => {
    const platform = resolveCheckoutPlatform({ capacitorPlatform: null, userAgent: "Mozilla" });
    assert.equal(checkoutPolicyForPlatform(platform).digitalUnlock, "complimentary_only");
  });
});
