import {beforeEach, describe, expect, it, vi} from "vitest";
import {toActor} from "@/server/authorization/utils";
import {DenialReason, PrivacyType, RoleType, SocialState} from "@/shared/utils/enums";


const mocks = vi.hoisted(() => ({
    getFollowingStatus: vi.fn(),
}));


vi.mock("@/server/domain/social/social.reads", () => ({
    getFollowingStatus: mocks.getFollowingStatus,
}));


const {
    decideProfile,
    decideCollection,
    getCollectionCapabilities,
} = await import("@/server/authorization/authorization.service");


describe("authorization service", () => {
    beforeEach(() => {
        vi.resetAllMocks();
        mocks.getFollowingStatus.mockReturnValue(null);
    });

    it("allows an accepted follower to read a private profile", () => {
        mocks.getFollowingStatus.mockReturnValue({ status: SocialState.ACCEPTED });

        const actor = toActor({ id: 20, role: RoleType.USER });
        const decision = decideProfile(actor, { id: 10, privacy: PrivacyType.PRIVATE });

        expect(decision.allowed).toBe(true);
        expect(mocks.getFollowingStatus).toHaveBeenCalledWith(20, 10);
    });

    it("does not load a follower relationship for public profiles", () => {
        const actor = toActor({ id: 20, role: RoleType.USER });
        const decision = decideProfile(actor, { id: 10, privacy: PrivacyType.PUBLIC });

        expect(decision.allowed).toBe(true);
        expect(mocks.getFollowingStatus).not.toHaveBeenCalled();
    });

    it("denies requested and missing followers access to private profiles", () => {
        for (const status of [SocialState.REQUESTED, undefined]) {
            mocks.getFollowingStatus.mockReturnValue(status ? { status } : null);
            const actor = toActor({ id: 20, role: RoleType.USER });

            const decision = decideProfile(actor, { id: 10, privacy: PrivacyType.PRIVATE });

            expect(decision.allowed).toBe(false);
        }
    });

    it("does not load a relationship when the profile owner reads their profile", () => {
        const owner = toActor({ id: 10, role: RoleType.USER });

        const decision = decideProfile(owner, { id: 10, privacy: PrivacyType.PRIVATE });

        expect(decision.allowed).toBe(true);
        expect(mocks.getFollowingStatus).not.toHaveBeenCalled();
    });

    it("resolves follower-aware access for restricted collections on private profiles", () => {
        mocks.getFollowingStatus.mockReturnValue({ status: SocialState.ACCEPTED });
        const actor = toActor({ id: 20, role: RoleType.USER });
        const collection = {
            ownerId: 10,
            privacy: PrivacyType.RESTRICTED,
            ownerPrivacy: PrivacyType.PRIVATE,
        };

        for (const action of ["read", "like", "copy"] as const) {
            expect(decideCollection(actor, action, collection)).toEqual({ allowed: true });
        }

        expect(mocks.getFollowingStatus).toHaveBeenCalledTimes(3);
        expect(mocks.getFollowingStatus).toHaveBeenNthCalledWith(1, 20, 10);
    });

    it("denies non-followers follower-aware collection actions", () => {
        const actor = toActor({ id: 20, role: RoleType.USER });
        const collection = {
            ownerId: 10,
            privacy: PrivacyType.RESTRICTED,
            ownerPrivacy: PrivacyType.PRIVATE,
        };

        for (const action of ["read", "like", "copy"] as const) {
            const decision = decideCollection(actor, action, collection);
            expect(decision).toEqual({ allowed: false, reason: DenialReason.PROFILE_PRIVATE });
        }
    });

    it("hydrates follower-aware collection capabilities", () => {
        mocks.getFollowingStatus.mockReturnValue({ status: SocialState.ACCEPTED });
        const actor = toActor({ id: 20, role: RoleType.USER });
        const collection = {
            ownerId: 10,
            privacy: PrivacyType.RESTRICTED,
            ownerPrivacy: PrivacyType.PRIVATE,
        };

        const capabilities = getCollectionCapabilities(actor, collection);

        expect(capabilities).toMatchObject({
            like: true,
            copy: true,
            edit: false,
            delete: false,
        });
        expect(mocks.getFollowingStatus).toHaveBeenCalledOnce();
        expect(mocks.getFollowingStatus).toHaveBeenCalledWith(20, 10);
    });

    it("does not query relationships for collection actions that do not need them", () => {
        const actor = toActor({ id: 20, role: RoleType.USER });
        const collection = {
            ownerId: 10,
            privacy: PrivacyType.PUBLIC,
            ownerPrivacy: PrivacyType.PRIVATE,
        };

        expect(decideCollection(actor, "read", collection)).toEqual({ allowed: true });
        expect(mocks.getFollowingStatus).not.toHaveBeenCalled();
    });
});
