import {MediaType} from "@/shared/utils/enums";
import {uniqueBy} from "@/shared/utils/arrays-objects";
import {getImageUrl} from "@/server/core/images/image-url";
import {CoverType} from "@/shared/types/media-common.types";
import {formatDateForDb} from "@/shared/utils/formatting/date";
import {saveImageFromUrl} from "@/server/core/images/image-saver";
import {UpsertGameWithDetails} from "@/server/domain/media/games/games.types";
import type {ProviderSearchResult, TrendsMedia} from "@/shared/types/provider.types";
import type {HltbGameEntry, IgdbGameDetails, IgdbSearchResponse, IgdbTrendingGame, SearchData} from "@/server/api-providers/api/provider.types";


type IgdbTransformOptions = {
    maxGenres: number;
    coverDirectory: CoverType;
    mediaType: typeof MediaType.GAMES;
};


const imageBaseUrl = "https://images.igdb.com/igdb/image/upload/t_1080p/";


const transformSearchResults = (searchData: SearchData<IgdbSearchResponse>, options: IgdbTransformOptions) => {
    const results = searchData.rawData?.result ?? [];
    const hasNextPage = (searchData.rawData?.count ?? 0) > (searchData.page * searchData.resultsPerPage);

    const transformedResults = results.map((item): ProviderSearchResult => {
        return {
            id: item.id,
            name: item?.name,
            itemType: options.mediaType,
            date: item?.first_release_date,
            image: item?.cover?.image_id ? `${imageBaseUrl}${item?.cover?.image_id}.jpg` : getImageUrl(options.coverDirectory),
        };
    });

    return { data: transformedResults, hasNextPage };
};


const transformGamesDetailsResults = async (rawData: IgdbGameDetails, options: IgdbTransformOptions) => {
    const mediaData = {
        apiId: rawData.id,
        name: rawData?.name,
        igdbUrl: rawData?.url,
        synopsis: rawData?.summary,
        voteAverage: rawData?.total_rating ?? 0,
        voteCount: rawData?.total_rating_count ?? 0,
        gameEngine: rawData?.game_engines?.[0]?.name,
        collectionId: rawData?.collections?.[0] ?? null,
        releaseDate: formatDateForDb(rawData.first_release_date),
        playerPerspective: rawData?.player_perspectives?.[0]?.name,
        gameModes: rawData?.game_modes?.map((mode) => mode?.name).join(","),
        backdropImageId: rawData.artworks?.find(art => art.width > art.height)?.image_id ?? null,
        steamApiId: rawData.external_games?.find((source) => source.external_game_source === 1)?.uid,
        imageCover: await saveImageFromUrl({
            dirSaveName: options.coverDirectory,
            imageUrl: `${imageBaseUrl}${rawData?.cover?.image_id}.jpg`,
        }),
    }

    const part1GenreData = rawData?.genres?.map((genre) => ({ name: genre.name })) || [];
    const part2GenreData = rawData?.themes?.map((theme) => ({ name: theme.name })) || [];

    let genresData = [...part1GenreData, ...part2GenreData];
    const renameGenresMap: Record<string, string> = {
        "4X (explore, expand, exploit, and exterminate)": "4X",
        "Hack and slash/Beat 'em up": "Hack and Slash",
        "Card & Board Game": "Card Game",
        "Quiz/Trivia": "Quiz",
    }
    for (const genre of genresData) {
        if (renameGenresMap[genre.name]) {
            genre.name = renameGenresMap[genre.name];
        }
    }

    genresData = uniqueBy(genresData, (genre) => genre.name, options.maxGenres);

    const companies = rawData?.involved_companies
        ?.filter(company => company.developer || company.publisher)
        .map(company => ({
            name: company.company.name,
            developer: company.developer,
            publisher: company.publisher,
        }));

    const companiesData = companies
        ? uniqueBy(companies, (company) => JSON.stringify([company.name, company.publisher, company.developer]))
        : undefined;

    const platforms = rawData?.platforms?.map((platform) => ({ name: platform.name }));

    const platformsData = platforms
        ? uniqueBy(platforms, (platform) => platform.name)
        : undefined;

    return { mediaData, companiesData, platformsData, genresData };
};


const addHLTBDataToMainDetails = <T extends Partial<UpsertGameWithDetails["mediaData"]>>(hltbData: HltbGameEntry, mediaData: T) => {
    const mainTime = Number(hltbData.mainStory);
    mediaData.hltbMainTime = hltbData.mainStory == null || isNaN(mainTime) ? null : mainTime;

    const mainExtraTime = Number(hltbData.mainExtra);
    mediaData.hltbMainAndExtraTime = hltbData.mainExtra == null || isNaN(mainExtraTime) ? null : mainExtraTime;

    const completionistTime = Number(hltbData.completionist);
    mediaData.hltbTotalCompleteTime = hltbData.completionist == null || isNaN(completionistTime) ? null : completionistTime;

    mediaData.hltbLastCheckedAt = new Date().toISOString();

    return mediaData;
};


const transformGamesTrends = (rawData: IgdbTrendingGame[], options: IgdbTransformOptions): TrendsMedia[] => {
    return rawData.map((item, idx) => ({
        apiId: item.id,
        displayName: item.name,
        mediaType: options.mediaType,
        releaseDate: item.first_release_date,
        ...(idx === 0 ? { overview: item.summary ?? "" } : {}),
        posterPath: item.cover?.image_id ? `${imageBaseUrl}${item.cover.image_id}.jpg` : "",
    }));
};


export const igdbTransformer = {
    transformGamesTrends,
    transformSearchResults,
    addHLTBDataToMainDetails,
    transformDetailsResults: transformGamesDetailsResults,
};
