import {MediaType} from "@/shared/utils/enums";
import {describe, expect, it} from "bun:test";
import {getActiveMediaSettings, getActiveMediaTypes, getPublishedMediaSettings, resolveMediaTypeActive,} from "@/shared/utils/media/list-activation";


const settings = [
    { mediaType: MediaType.MOVIES, active: true, label: "Movies" },
    { mediaType: MediaType.ANIME, active: false, label: "Anime" },
];


describe("media-list activation helpers", () => {
    it("uses one activation rule for filtering, media types, and individual lookups", () => {
        expect(getActiveMediaTypes(settings)).toEqual([MediaType.MOVIES]);
        expect(getActiveMediaSettings(settings)).toEqual([settings[0]]);
        expect(resolveMediaTypeActive(settings, MediaType.MOVIES)).toBe(true);
        expect(resolveMediaTypeActive(settings, MediaType.ANIME)).toBe(false);
    });

    it.each([
        { label: "undefined", value: undefined },
        { label: "null", value: null },
        { label: "empty array", value: [] },
    ])("treats missing settings ($label) as inactive", ({ value }) => {
        expect(getActiveMediaSettings(value)).toEqual([]);
        expect(getActiveMediaTypes(value)).toEqual([]);
        expect(resolveMediaTypeActive(value, MediaType.MOVIES)).toBe(false);
    });

    it("treats an absent media type as inactive", () => {
        expect(resolveMediaTypeActive(settings, MediaType.GAMES)).toBe(false);
    });

    it("redacts retained time from inactive settings published in profile headers", () => {
        expect(getPublishedMediaSettings([
            { mediaType: MediaType.MOVIES, active: true, timeSpent: 120 },
            { mediaType: MediaType.ANIME, active: false, timeSpent: 900 },
        ])).toEqual([
            { mediaType: MediaType.MOVIES, active: true, timeSpent: 120 },
            { mediaType: MediaType.ANIME, active: false, timeSpent: 0 },
        ]);
    });
});
