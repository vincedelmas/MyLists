import {describe, expect, it} from "bun:test";
import {addUsernameSuffix, checkOAuthUsername, getOAuthErrorMessage, isVerificationError} from "@/shared/utils/auth";


describe("OAuth usernames", () => {
    it("normalizes a provider profile name to the username rules", () => {
        expect(checkOAuthUsername("  François Dupont  ")).toBe("francois-dupont");
    });

    it("falls back when no meaningful valid username can be derived", () => {
        expect(checkOAuthUsername("李 雷")).toBeUndefined();
        expect(checkOAuthUsername("__a__")).toBeUndefined();
    });

    it("keeps a collision suffix inside the username limit", () => {
        expect(addUsernameSuffix("a-very-long-profile-name", "a3f9c2")).toBe("a-very-l-a3f9c2");
    });

});


describe("auth error messages", () => {
    it("keeps email verification errors out of OAuth feedback", () => {
        expect(isVerificationError("TOKEN_EXPIRED")).toBe(true);
        expect(getOAuthErrorMessage("TOKEN_EXPIRED")).toBeUndefined();
    });

    it("explains provider cancellation", () => {
        expect(getOAuthErrorMessage("access_denied")).toContain("cancelled");
    });

    it("uses safe generic feedback for unknown OAuth errors", () => {
        expect(getOAuthErrorMessage("provider_specific_failure")).toBe("We couldn’t complete social sign-in. Please try again.");
    });
});
