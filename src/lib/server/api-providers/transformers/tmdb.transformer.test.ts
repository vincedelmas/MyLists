import {MalAnimeSearchResponse, TmdbMovieDetails, TmdbTvDetails} from "@/lib/types/provider.types";
import {beforeEach, describe, expect, it, vi} from "vitest";
import {tmdbTransformer} from "@/lib/server/api-providers/transformers/tmdb.transformer";

import {seriesServerDefinition} from "@/lib/media-definitions/tv/series/series.definition.server";
import {moviesServerDefinition} from "@/lib/media-definitions/movies/movies.definition.server";


const imageMocks = vi.hoisted(() => ({
    saveImageFromUrl: vi.fn(),
}));


vi.mock("@/lib/server/core/images/image-saver", () => imageMocks);


const createTvDetails = (): TmdbTvDetails => ({
    id: 110492,
    name: "Peacemaker",
    overview: "",
    homepage: "",
    status: "Returning Series",
    vote_count: 1,
    popularity: 1,
    created_by: [],
    original_name: "Peacemaker",
    vote_average: 1,
    origin_country: ["US"],
    original_language: "en",
    number_of_seasons: 2,
    number_of_episodes: 16,
    last_air_date: "2025-08-21",
    first_air_date: "2022-01-13",
    episode_run_time: [45],
    next_episode_to_air: null,
    poster_path: null,
    backdrop_path: null,
    seasons: [
        { season_number: 1, episode_count: 8 },
        { season_number: 1, episode_count: 8 },
        { season_number: 2, episode_count: 8 },
    ],
    networks: [
        { id: 3186, name: "HBO Max", origin_country: "" },
        { id: 8304, name: "HBO Max", origin_country: "" },
        { id: 213, name: "Discovery", origin_country: "US" },
    ],
    credits: {
        cast: [
            { name: "John Cena" },
            { name: "John Cena" },
            { name: "Danielle Brooks" },
        ],
        crew: [],
    },
    genres: [
        { id: 1, name: "Action" },
        { id: 2, name: "Action" },
        { id: 3, name: "Comedy" },
    ],
} as unknown as TmdbTvDetails);


const seriesTransformOptions = {
    coverDirectory: seriesServerDefinition.identity.coverDirectory,
    defaultDuration: seriesServerDefinition.ingestion.defaultDuration,
    maxGenres: seriesServerDefinition.ingestion.limits.genres,
    maxActors: seriesServerDefinition.ingestion.limits.actors,
    maxNetworks: seriesServerDefinition.ingestion.limits.networks,
    maxWriters: seriesServerDefinition.ingestion.limits.writers,
};


describe("tmdbTransformer", () => {
    beforeEach(() => {
        imageMocks.saveImageFromUrl.mockReset();
        imageMocks.saveImageFromUrl.mockResolvedValue("series-covers/default.webp");
    });

    it.each(["/backdrop.jpg", null])("preserves the TMDB backdrop path %s for TV and movies without downloading it", async (backdropPath) => {
        const tvDetails = { ...createTvDetails(), backdrop_path: backdropPath };
        const movieDetails = {
            id: 11,
            title: "Star Wars",
            release_date: "1977-05-25",
            backdrop_path: backdropPath,
        } as TmdbMovieDetails;

        const tv = await tmdbTransformer.transformTvDetailsResults(tvDetails, seriesTransformOptions);
        const movie = await tmdbTransformer.transformMoviesDetailsResults(movieDetails, {
            ...seriesTransformOptions,
            coverDirectory: moviesServerDefinition.identity.coverDirectory,
        });

        expect(tv.mediaData.backdropPath).toBe(backdropPath);
        expect(tv.mediaData.originalLanguage).toBe("en");
        expect(movie.mediaData.backdropPath).toBe(backdropPath);
        expect(imageMocks.saveImageFromUrl).toHaveBeenCalledTimes(2);
    });

    it("deduplicates TV relation names before applying their limits", async () => {
        const result = await tmdbTransformer.transformTvDetailsResults(createTvDetails(), seriesTransformOptions);

        expect(result.networkData).toEqual([
            { name: "HBO Max" },
            { name: "Discovery" },
        ]);
        expect(result.actorsData).toEqual([
            { name: "John Cena" },
            { name: "Danielle Brooks" },
        ]);
        expect(result.genresData).toEqual([
            { name: "Action" },
            { name: "Comedy" },
        ]);
        expect(result.seasonsData).toEqual([
            { season: 1, episodes: 8 },
            { season: 2, episodes: 8 },
        ]);
    });

    it("ranks distinct writers using their first credit before applying the writer limit", async () => {
        const details = createTvDetails();
        details.credits.crew = [
            { name: "First", popularity: 5 },
            { name: "First", popularity: 100 },
            { name: "Second", popularity: 10 },
            { name: "Third", popularity: 1 },
        ].map(writer => ({ ...writer, department: "Writing", known_for_department: "Writing" })) as TmdbTvDetails["credits"]["crew"];

        const result = await tmdbTransformer.transformTvDetailsResults(details, { ...seriesTransformOptions, maxWriters: 2 });
        expect(result.mediaData.createdBy).toBe("Second, First");
    });

    it("uses the episode-weighted average when TMDB has no global TV runtime", async () => {
        const details = createTvDetails();
        details.episode_run_time = [];
        details["season/1"] = {
            episodes: [
                { runtime: 20 },
                { runtime: 20 },
            ],
        } as typeof details["season/1"];
        details["season/2"] = {
            episodes: [
                { runtime: 50 },
            ],
        } as typeof details["season/2"];

        const result = await tmdbTransformer.transformTvDetailsResults(details, seriesTransformOptions);

        expect(result.mediaData.duration).toBe(30);
    });

    it("prioritizes MAL demographic genres even when they appear after the genre limit", () => {
        const malData = {
            data: [{
                node: {
                    id: 1,
                    title: "Anime",
                    alternative_titles: { en: "Anime" },
                    genres: [
                        { id: 1, name: "Action" },
                        { id: 2, name: "Adventure" },
                        { id: 4, name: "Comedy" },
                        { id: 8, name: "Drama" },
                        { id: 10, name: "Fantasy" },
                        { id: 27, name: "Shounen" },
                    ],
                },
            }],
            paging: {},
        } satisfies MalAnimeSearchResponse;

        expect(tmdbTransformer.addAnimeSpecificGenres(malData, "Anime", [{ name: "Animation" }], 5)).toEqual([
            { name: "Action" },
            { name: "Adventure" },
            { name: "Comedy" },
            { name: "Drama" },
            { name: "Shounen" },
        ]);
    });

});
