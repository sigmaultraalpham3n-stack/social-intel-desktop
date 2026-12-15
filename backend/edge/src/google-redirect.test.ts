import { describe, expect, it } from "vitest";
import { googleRedirectUri } from "./google-redirect";

const SB = "https://ikcovmwyijzkafqzouqb.supabase.co";

describe("googleRedirectUri", () => {
  it("uses the function's own address when no override is set", () => {
    expect(googleRedirectUri(undefined, SB)).toBe(`${SB}/functions/v1/google-oauth`);
    expect(googleRedirectUri("  ", SB)).toBe(`${SB}/functions/v1/google-oauth`);
  });
  it("uses the website relay when set", () => {
    expect(googleRedirectUri(" https://trendscopeapp.github.io/oauth/google/ ", SB)).toBe("https://trendscopeapp.github.io/oauth/google/");
  });
  it("ignores overrides that aren't plain https addresses", () => {
    for (const bad of ["http://trendscopeapp.github.io/oauth/google/", "trendscopeapp.github.io/oauth/google/", "https://x.io/a?b=1", "https://x.io/#a"]) {
      expect(googleRedirectUri(bad, SB)).toBe(`${SB}/functions/v1/google-oauth`);
    }
  });
});
