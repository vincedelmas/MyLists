import {beforeEach, describe, expect, it, vi} from "vitest";
import {MediaType, PrivacyType, RoleType, SocialState} from "@/shared/utils/enums";


const mocks = vi.hoisted(() => ({
    getSharedFavMedia: vi.fn(),
    getCandidateProfiles: vi.fn(),
    findCandidateAggregates: vi.fn(),
}));


vi.mock("@/server/domain/social/taste-similarity.reads", () => ({
    getSharedFavMedia: mocks.getSharedFavMedia,
    getCandidateProfiles: mocks.getCandidateProfiles,
    findCandidateAggregates: mocks.findCandidateAggregates,
}));


const { getTasteMatches } = await import("@/server/domain/social/taste-similarity.service");


const aggregate = {
    count: 5,
    sumMine: 35,
    sumTheirs: 35,
    sumProduct: 255,
    sumMineSquared: 255,
    sumTheirsSquared: 255,
    sumAbsoluteDifference: 0,
    mediaType: MediaType.MOVIES,
};


const actor = (role: RoleType = RoleType.USER) => ({
    id: 99,
    role,
    kind: "user" as const,
});


describe("getTasteMatches", () => {
    beforeEach(() => {
        vi.resetAllMocks();
        mocks.getSharedFavMedia.mockReturnValue([]);
        mocks.findCandidateAggregates.mockReturnValue([
            { ...aggregate, candidateId: 1 },
            { ...aggregate, candidateId: 2, sumAbsoluteDifference: 5 },
        ]);
        mocks.getCandidateProfiles.mockReturnValue([
            {
                id: 1,
                image: null,
                totalRatings: 20,
                name: "FollowedUser",
                privacy: PrivacyType.PUBLIC,
                followStatus: SocialState.ACCEPTED,
            },
            {
                id: 2,
                image: null,
                totalRatings: 15,
                followStatus: null,
                name: "AvailableUser",
                privacy: PrivacyType.PUBLIC,
            },
        ]);
    });

    it("keeps search results in the regular grid instead of featuring the first result", () => {
        const result = getTasteMatches(actor(), {
            activeTab: "all",
            sorting: "match",
            search: "Followed",
            hideFollowed: false,
        });

        expect(result.items).toHaveLength(1);
        expect(result.featuredMatch).toBeNull();
        expect(result.items[0].name).toBe("FollowedUser");
    });

    it("removes accepted follows when requested", () => {
        const result = getTasteMatches(actor(), {
            activeTab: "all",
            sorting: "match",
            hideFollowed: true,
        });

        expect(result.total).toBe(1);
        expect(result.featuredMatch?.name).toBe("AvailableUser");
    });

    it("excludes inaccessible private profiles while keeping restricted profiles", () => {
        mocks.findCandidateAggregates.mockReturnValue([
            { ...aggregate, candidateId: 3 },
            { ...aggregate, candidateId: 4 },
        ]);
        mocks.getCandidateProfiles.mockReturnValue([
            {
                id: 3,
                name: "PrivateUser",
                image: null,
                privacy: PrivacyType.PRIVATE,
                totalRatings: 20,
                followStatus: null,
            },
            {
                id: 4,
                name: "RestrictedUser",
                image: null,
                privacy: PrivacyType.RESTRICTED,
                totalRatings: 20,
                followStatus: null,
            },
        ]);

        const result = getTasteMatches(actor(), {
            activeTab: "all",
            hideFollowed: false,
            sorting: "match",
        });

        expect(result.total).toBe(1);
        expect(result.featuredMatch?.name).toBe("RestrictedUser");
    });

    it("includes a private candidate only when the viewer is its accepted follower", () => {
        mocks.findCandidateAggregates.mockReturnValue([
            { ...aggregate, candidateId: 3 },
        ]);
        const filters = {
            activeTab: "all" as const,
            hideFollowed: false,
            sorting: "match" as const,
        };

        mocks.getCandidateProfiles.mockReturnValue([{
            id: 3,
            name: "PrivateUser",
            image: null,
            privacy: PrivacyType.PRIVATE,
            totalRatings: 20,
            followStatus: SocialState.REQUESTED,
        }]);
        const requestedResult = getTasteMatches(actor(), filters);

        mocks.getCandidateProfiles.mockReturnValue([{
            id: 3,
            name: "PrivateUser",
            image: null,
            privacy: PrivacyType.PRIVATE,
            totalRatings: 20,
            followStatus: SocialState.ACCEPTED,
        }]);
        const acceptedResult = getTasteMatches(actor(), filters);

        expect(requestedResult.total).toBe(0);
        expect(acceptedResult.total).toBe(1);
        expect(acceptedResult.featuredMatch?.name).toBe("PrivateUser");
    });

    it("lets admins but not managers match with private candidates without following them", () => {
        mocks.findCandidateAggregates.mockReturnValue([
            { ...aggregate, candidateId: 3 },
        ]);
        mocks.getCandidateProfiles.mockReturnValue([
            {
                id: 3,
                name: "PrivateUser",
                image: null,
                privacy: PrivacyType.PRIVATE,
                totalRatings: 20,
                followStatus: null,
            },
        ]);
        const filters = {
            activeTab: "all" as const,
            hideFollowed: false,
            sorting: "match" as const,
        };

        const managerResult = getTasteMatches(actor(RoleType.MANAGER), filters);
        const adminResult = getTasteMatches(actor(RoleType.ADMIN), filters);

        expect(managerResult.total).toBe(0);
        expect(adminResult.total).toBe(1);
        expect(adminResult.featuredMatch?.name).toBe("PrivateUser");
    });

    it("only queries active media types and falls back from an inactive tab", () => {
        mocks.findCandidateAggregates.mockReturnValue([]);
        mocks.getCandidateProfiles.mockReturnValue([]);

        getTasteMatches(actor(), {
            activeTab: MediaType.MANGA,
            hideFollowed: false,
            sorting: "match",
        }, [MediaType.MOVIES, MediaType.GAMES]);

        expect(mocks.findCandidateAggregates).toHaveBeenCalledWith(99, [
            MediaType.MOVIES,
            MediaType.GAMES,
        ]);
    });
});
