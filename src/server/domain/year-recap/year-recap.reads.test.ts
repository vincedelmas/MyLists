import {describe, expect, it, vi} from "vitest";
import {MediaType} from "@/shared/utils/enums";
import {YEAR_RECAP_FIRST_YEAR} from "@/shared/types/year-recap.types";


const year = YEAR_RECAP_FIRST_YEAR;
const activities = [
    {
        mediaId: 1,
        mediaType: MediaType.BOOKS,
        monthBucket: `${year}-01`,
        progressGained: 100,
        redoGained: 0,
        hadCompletion: true,
    },
    {
        mediaId: 1,
        mediaType: MediaType.BOOKS,
        monthBucket: `${year}-02`,
        progressGained: 50,
        redoGained: 1,
        hadCompletion: false,
    },
    {
        mediaId: 2,
        mediaType: MediaType.MOVIES,
        monthBucket: `${year}-02`,
        progressGained: 1,
        redoGained: 0,
        hadCompletion: true,
    },
];


vi.mock("@/server/domain/tracking/monthly-activity.reads", () => ({
    getYearRecapActivities: vi.fn((_userId: number, _year: number, mediaType?: MediaType) => {
        return activities.filter((activity) => !mediaType || activity.mediaType === mediaType);
    }),
    getYearRecapMediaTypes: vi.fn(() => [MediaType.BOOKS, MediaType.MOVIES]),
}));

const getMediaByIds = (mediaType: MediaType, ids: number[]) => ids.map((id) => ({
    id,
    rating: null,
    favorite: null,
    releaseDate: null,
    duration: mediaType === MediaType.MOVIES ? 120 : null,
    name: mediaType === MediaType.BOOKS ? "The Book" : "The Movie",
    imageCover: `cover-${id}.jpg`,
}));

vi.mock("@/server/domain/media/media.registries", () => ({
    getMediaModule: (mediaType: MediaType) => ({
        monthlyActivity: {
            progressToMinutes: (progress: number, duration?: number | null) => {
                return mediaType === MediaType.BOOKS ? progress * 1.7 : progress * (duration ?? 100);
            },
            getMediaByIds: (ids: number[]) => getMediaByIds(mediaType, ids),
        },
    }),
    resolveMonthlyActivityMedia: (refs: Array<{ mediaId: number; mediaType: MediaType }>) => {
        const result = new Map<MediaType, Map<number, ReturnType<typeof getMediaByIds>[number]>>();
        for (const mediaType of new Set(refs.map((ref) => ref.mediaType))) {
            const ids = refs.filter((ref) => ref.mediaType === mediaType).map((ref) => ref.mediaId);
            result.set(mediaType, new Map(getMediaByIds(mediaType, ids).map((media) => [media.id, media])));
        }
        return result;
    },
}));


const { getYearRecap } = await import("@/server/domain/year-recap/year-recap.reads");


describe("year recap reads", () => {
    it("aggregates mixed media using time while preserving native progress", () => {
        const recap = getYearRecap(1, year, { isAvailable: true });

        expect(recap.scope).toBe("all");
        expect(recap.totals).toMatchObject({
            hours: 6.25,
            titleCount: 2,
            completions: 2,
            repeats: 1,
            activeMonths: 2,
            longestActiveStreak: 2,
        });
        expect(recap.topTitles.find(({ name }) => name === "The Book")).toMatchObject({
            progress: 150,
            hours: 4.25,
        });
        expect(recap.busiestMonth?.month).toBe(`${year}-02`);
        expect(recap.media.map((item) => item.mediaType)).toEqual([MediaType.BOOKS, MediaType.MOVIES]);
        expect(recap.topTitlesByMedia).toMatchObject([
            { mediaType: MediaType.BOOKS, name: "The Book", hours: 4.25 },
            { mediaType: MediaType.MOVIES, name: "The Movie", hours: 2 },
        ]);
    });
});
