import {MediaType} from "@/shared/utils/enums";
import {uniqueBy} from "@/shared/utils/arrays-objects";
import {getImageUrl} from "@/server/core/images/image-url";
import {isLatin1} from "@/shared/utils/formatting/text";
import {CoverType} from "@/shared/types/media-common.types";
import {saveImageFromUrl} from "@/server/core/images/image-saver";
import {formatDateForDb} from "@/shared/utils/formatting/date";
import {
    MalAnimeSearchResponse,
    ProviderSearchResult,
    SearchData,
    TMDB_APPENDED_TV_SEASONS,
    TmdbMovieDetails,
    TmdbMovieSearchResult,
    TmdbMultiSearchResponse,
    TmdbTrendingMoviesResponse,
    TmdbTrendingTvResponse,
    TmdbTvDetails,
    TmdbTvSearchResult,
    TrendsMedia
} from "@/shared/types/provider.types";


export type TmdbMediaIdentities = {
    [MediaType.SERIES]: { mediaType: typeof MediaType.SERIES; coverDirectory: CoverType };
    [MediaType.ANIME]: { mediaType: typeof MediaType.ANIME; coverDirectory: CoverType };
    [MediaType.MOVIES]: { mediaType: typeof MediaType.MOVIES; coverDirectory: CoverType };
};


type TmdbMovieTransformOptions = {
    maxGenres: number;
    maxActors: number;
    defaultDuration: number;
    coverDirectory: CoverType;
}


type TmdbTvTransformOptions = TmdbMovieTransformOptions & {
    maxWriters: number;
    maxNetworks: number;
};


const IMAGE_BASE_URL = "https://image.tmdb.org/t/p/w300";
const MAL_DEMOGRAPHIC_GENRE_NAMES = new Set(["Josei", "Kids", "Seinen", "Shoujo", "Shounen"]);


const toUniqueNamedData = (items: { name: string }[] | null | undefined, limit: number) => {
    if (!items) return;

    return uniqueBy(items, (item) => item.name, limit)
        .map(({ name }) => ({ name }));
};


const getTvDuration = (rawData: TmdbTvDetails, defaultDuration: number) => {
    const globalDuration = rawData.episode_run_time?.[0];
    if (globalDuration) {
        return globalDuration;
    }

    const episodeRuntimes = TMDB_APPENDED_TV_SEASONS
        .flatMap((season) => rawData[season]?.episodes ?? [])
        .map((episode) => episode.runtime)
        .filter((runtime): runtime is number => !!runtime);

    if (episodeRuntimes.length === 0) {
        return defaultDuration;
    }

    return Math.round(episodeRuntimes.reduce((total, runtime) => total + runtime, 0) / episodeRuntimes.length);
};


const transformTvDetailsResults = async (rawData: TmdbTvDetails, options: TmdbTvTransformOptions) => {
    const { coverDirectory, defaultDuration, maxActors, maxGenres, maxNetworks, maxWriters } = options;

    const processCreatedBy = (rawData: TmdbTvDetails) => {
        const creators = rawData?.created_by;
        if (creators?.length) {
            return creators.map((creator) => creator.name).join(", ");
        }

        const writers = rawData?.credits?.crew?.filter((m) => m.department === "Writing" && m.known_for_department === "Writing");
        if (!writers?.length) return;

        return uniqueBy(writers, writer => writer.name)
            .sort((a, b) => (b.popularity || 0) - (a.popularity || 0))
            .slice(0, maxWriters)
            .map(writer => writer.name)
            .join(", ");
    };

    const mediaData = {
        apiId: rawData.id,
        name: rawData?.name,
        synopsis: rawData?.overview,
        homepage: rawData?.homepage,
        prodStatus: rawData?.status,
        voteCount: rawData?.vote_count ?? 0,
        backdropPath: rawData.backdrop_path,
        popularity: rawData?.popularity ?? 0,
        createdBy: processCreatedBy(rawData),
        originalName: rawData?.original_name,
        voteAverage: rawData?.vote_average ?? 0,
        originCountry: rawData?.origin_country?.[0],
        totalSeasons: rawData?.number_of_seasons ?? 1,
        totalEpisodes: rawData?.number_of_episodes ?? 1,
        duration: getTvDuration(rawData, defaultDuration),
        lastAirDate: formatDateForDb(rawData.last_air_date),
        releaseDate: formatDateForDb(rawData.first_air_date),
        originalLanguage: rawData?.original_language?.trim() || null,
        seasonToAir: rawData?.next_episode_to_air?.season_number ?? null,
        episodeToAir: rawData?.next_episode_to_air?.episode_number ?? null,
        nextEpisodeToAir: formatDateForDb(rawData?.next_episode_to_air?.air_date),
        imageCover: await saveImageFromUrl({
            dirSaveName: coverDirectory,
            imageUrl: `${IMAGE_BASE_URL}${rawData?.poster_path}`,
        }),
    };

    const seasonsData = uniqueBy(
        rawData?.seasons?.filter((s) => s.season_number && s.season_number > 0)
            .map((s) => ({ season: s.season_number, episodes: s.episode_count }))
            .filter((s) => s.episodes > 0) || [],
        (season) => season.season,
    );

    if (seasonsData.length === 0) {
        seasonsData.push({ season: 1, episodes: 1 });
    }

    const genresData = toUniqueNamedData(rawData?.genres, maxGenres);
    const networkData = toUniqueNamedData(rawData?.networks, maxNetworks);
    const actorsData = toUniqueNamedData(rawData?.credits?.cast, maxActors);

    return { mediaData, seasonsData, networkData, actorsData, genresData };
};


const transformSearchResults = (searchData: SearchData<TmdbMultiSearchResponse>, identities: TmdbMediaIdentities) => {
    const results = searchData?.rawData?.results ?? [];
    const hasNextPage = searchData?.rawData?.total_pages > searchData.page;

    const fResults = results.filter((i): i is TmdbTvSearchResult | TmdbMovieSearchResult => {
        return i.media_type === "tv" || i.media_type === "movie";
    });

    const processSearchTv = (item: TmdbTvSearchResult) => {
        const date = item.first_air_date;
        const itemType = classifyTmdbTvMediaType(item);

        const name = isLatin1(item.original_name)
            ? item.original_name
            : item.name;

        return { name, date, itemType };
    };

    const processSearchMovie = (item: TmdbMovieSearchResult) => {
        const date = item.release_date;
        const itemType = MediaType.MOVIES;
        const name = isLatin1(item.original_title) ? item.original_title : item.title;

        return { name, date, itemType };
    };

    const transformedResults = fResults.map((item) => {
        let details;
        if (item.media_type === "tv") {
            details = processSearchTv(item);
        }
        else {
            details = processSearchMovie(item);
        }

        const identity = identities[details.itemType];
        const baseInfo = {
            id: item.id,
            image: item.poster_path
                ? `${IMAGE_BASE_URL}${item.poster_path}`
                : getImageUrl(identity.coverDirectory),
        };

        return { ...baseInfo, ...details } as ProviderSearchResult;
    });

    return { hasNextPage, data: transformedResults };
};


const transformMoviesDetailsResults = async (rawData: TmdbMovieDetails, options: TmdbMovieTransformOptions) => {
    const { coverDirectory, defaultDuration, maxActors, maxGenres } = options;

    const mediaData = {
        apiId: rawData.id,
        name: rawData?.title,
        tagline: rawData?.tagline,
        synopsis: rawData?.overview,
        homepage: rawData?.homepage,
        budget: rawData?.budget ?? 0,
        revenue: rawData?.revenue ?? 0,
        voteCount: rawData?.vote_count ?? 0,
        backdropPath: rawData.backdrop_path,
        popularity: rawData?.popularity ?? 0,
        originalName: rawData?.original_title,
        voteAverage: rawData?.vote_average ?? 0,
        originalLanguage: rawData?.original_language,
        collectionId: rawData?.belongs_to_collection?.id,
        releaseDate: formatDateForDb(rawData.release_date),
        duration: rawData?.runtime || defaultDuration,
        directorName: rawData?.credits?.crew?.find((crew) => crew.job === "Director")?.name,
        compositorName: rawData?.credits?.crew?.find((crew) => crew.job === "Original Music Composer")?.name,
        imageCover: await saveImageFromUrl({
            dirSaveName: coverDirectory,
            imageUrl: `${IMAGE_BASE_URL}${rawData?.poster_path}`,
        }),
    }

    const genresData = toUniqueNamedData(rawData?.genres, maxGenres);
    const actorsData = toUniqueNamedData(rawData?.credits?.cast, maxActors);

    return { mediaData, actorsData, genresData };
};


const transformMoviesTrends = (
    rawData: TmdbTrendingMoviesResponse,
    identity: { mediaType: typeof MediaType.MOVIES; coverDirectory: CoverType },
): TrendsMedia[] => {
    return (rawData?.results ?? []).slice(0, 18).map((result) => ({
        apiId: result.id,
        overview: result?.overview,
        displayName: result?.title,
        mediaType: identity.mediaType,
        releaseDate: result?.release_date,
        posterPath: result?.poster_path ? `${IMAGE_BASE_URL}${result.poster_path}` : getImageUrl(identity.coverDirectory),
    }));
};


const transformTvTrends = (
    rawData: TmdbTrendingTvResponse,
    identities: TmdbMediaIdentities,
): TrendsMedia[] => {
    const seriesIdentity = identities[MediaType.SERIES];
    const animeIdentity = identities[MediaType.ANIME];

    return (rawData?.results ?? []).slice(0, 18).map((result) => {
        const isJap = result?.origin_country.some((c) => c.toLowerCase() === "jp" || c.toLowerCase() === "ja") ?? false;
        const isAnimation = result?.genre_ids.includes(16) ?? false;
        const identity = isJap && isAnimation ? animeIdentity : seriesIdentity;

        return {
            apiId: result.id,
            displayName: result?.name,
            overview: result?.overview,
            mediaType: identity.mediaType,
            releaseDate: result?.first_air_date,
            posterPath: result?.poster_path ? `${IMAGE_BASE_URL}${result.poster_path}` : getImageUrl(identity.coverDirectory),
        };
    });
};


const addAnimeSpecificGenres = (
    malData: MalAnimeSearchResponse,
    animeName: string,
    genresData: { name: string }[] | null | undefined,
    maxGenres: number,
) => {
    const lowTrimAnimeName = animeName.trim().toLowerCase();
    const matchingAnime = malData?.data?.find(({ node }) => node.alternative_titles?.en?.trim().toLowerCase() === lowTrimAnimeName);

    const genres = matchingAnime?.node.genres ?? [];

    const genreList = toUniqueNamedData(genres, genres.length) ?? [];
    const demographicsList = genreList.filter((genre) => MAL_DEMOGRAPHIC_GENRE_NAMES.has(genre.name));
    const nonDemographicGenres = genreList.filter((genre) => !MAL_DEMOGRAPHIC_GENRE_NAMES.has(genre.name));

    const combinedGenres = demographicsList.length >= maxGenres
        ? demographicsList
        : [...nonDemographicGenres.slice(0, maxGenres - demographicsList.length), ...demographicsList];

    const newGenres = toUniqueNamedData(combinedGenres, maxGenres) ?? [];

    return newGenres.length
        ? newGenres
        : genresData
            ? toUniqueNamedData(genresData, maxGenres)
            : genresData;
};


export const classifyTmdbTvMediaType = (item: {
    original_language?: string;
    origin_country?: string[] | string;
    genre_ids?: number[];
    genres?: { id: number }[];
}): typeof MediaType.SERIES | typeof MediaType.ANIME => {
    const isJapanese = item.original_language === "ja" ||
        (Array.isArray(item.origin_country)
            ? item.origin_country.includes("JP")
            : item.origin_country === "JP");

    const isAnimationGenre = item.genre_ids?.includes(16)
        ?? item.genres?.some(genre => genre.id === 16)
        ?? false;

    return isJapanese && isAnimationGenre ? MediaType.ANIME : MediaType.SERIES;
};


export const tmdbTransformer = {
    transformTvTrends,
    classifyTmdbTvMediaType,
    transformMoviesTrends,
    transformSearchResults,
    addAnimeSpecificGenres,
    transformMoviesDetailsResults,
    transformTvDetailsResults,
}
