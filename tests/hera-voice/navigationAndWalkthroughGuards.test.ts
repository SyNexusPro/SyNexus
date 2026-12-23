import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { armPostRedirectLogin, consumePostRedirectLogin } from "../../src/lib/openOracleLogin";

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

describe("Emergency repair navigation, auth gate, and walkthrough guards", () => {
  it("uses an atomic one-shot post-redirect login flag between AuthGuard and TitanShellContext", () => {
    assert.equal(consumePostRedirectLogin(), false);
    armPostRedirectLogin();
    assert.equal(consumePostRedirectLogin(), true);
    assert.equal(consumePostRedirectLogin(), false);

    const authGuard = read("src/security/AuthGuard.tsx");
    const shellCtx = read("src/context/TitanShellContext.tsx");
    assert.match(authGuard, /function SignInRedirect[\s\S]*?armPostRedirectLogin\(\)/);
    assert.match(shellCtx, /if \(consumePostRedirectLogin\(\)\)/);
    assert.match(shellCtx, /setSheetMode\("login"\);\s*setSheetOpen\(true\);/);
  });

  it("scrolls to #synscan on React Router hash/key changes when already on HomeFeed", () => {
    const home = read("src/pages/HomeFeed.tsx");

    assert.match(home, /useLocation/);
    assert.match(home, /const hash = location\.hash \|\| window\.location\.hash/);
    assert.match(home, /\[location\.hash, location\.key, searchParams\]/);
  });

  it("honors forced manual replay in HeraSignupWalkthrough without blocking on /security or racing setTimeout", () => {
    const sw = read("src/components/HeraSignupWalkthrough.tsx");
    const sec = read("src/pages/security/SecuritySettings.tsx");

    assert.match(sw, /const \[forced, setForced\] = useState\(false\)/);
    assert.match(sw, /const isForced = Boolean\(detail\?\.force\)/);
    assert.match(sw, /if \(!open \|\| \(blockedRoute && !forced\) \|\| typeof document === "undefined"\) return null/);
    assert.match(sec, /startHeraSignupWalkthrough\(\);\s*navigate\("\/"\);/);
    assert.doesNotMatch(sec, /setTimeout\(\(\) => startHeraSignupWalkthrough\(\)/);
  });
});
