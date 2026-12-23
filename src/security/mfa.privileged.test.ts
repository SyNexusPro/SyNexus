import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  ownerGrantBypassesInteractiveMfaPolicy,
  privilegedTotpRequired,
} from "./mfaPolicy.ts";

describe("privilegedTotpRequired", () => {
  test("requires TOTP for synexus.pro operator emails", () => {
    assert.equal(
      privilegedTotpRequired({
        email: "ops@synexus.pro",
        hasOwnerGrant: false,
        companionShell: false,
        policyExempt: false,
      }),
      true,
    );
  });

  test("requires TOTP for admin role metadata", () => {
    assert.equal(
      privilegedTotpRequired({
        email: "admin@example.com",
        role: "admin",
        hasOwnerGrant: false,
        companionShell: false,
        policyExempt: false,
      }),
      true,
    );
  });

  test("does not force TOTP for ordinary customers", () => {
    assert.equal(
      privilegedTotpRequired({
        email: "member@example.com",
        hasOwnerGrant: false,
        companionShell: false,
        policyExempt: false,
      }),
      false,
    );
  });

  test("companion shell skips interactive TOTP when device-bound grant is present", () => {
    assert.equal(
      privilegedTotpRequired({
        email: "owner@synexus.pro",
        hasOwnerGrant: true,
        companionShell: true,
        policyExempt: false,
      }),
      false,
    );
    assert.equal(
      ownerGrantBypassesInteractiveMfaPolicy({ companionShell: true, hasOwnerGrant: true }),
      true,
    );
    assert.equal(
      ownerGrantBypassesInteractiveMfaPolicy({ companionShell: false, hasOwnerGrant: true }),
      false,
    );
  });
});
