import type {IdNamePair} from "@/lib/types/media-common.types";
import {ApiProviderType, MediaType, PrivacyType, SocialState} from "@/lib/utils/enums";


export interface ProviderSearchResults {
    hasNextPage: boolean;
    data: ProviderSearchResult[];
}


export interface ProviderSearchResult {
    name: string;
    image: string;
    mediaId?: number;
    id: number | string;
    privacy?: PrivacyType;
    inCurrentUserList?: boolean;
    followStatus?: SocialState | null;
    date: string | number | undefined | null;
    itemType: MediaType | typeof ApiProviderType.USERS;
}


export interface TrendsMedia {
    apiId: number;
    overview: string;
    posterPath: string;
    displayName: string;
    mediaType: MediaType;
    releaseDate: string | number | undefined | null;
}


export interface SearchData<T> {
    rawData: T;
    page: number;
    resultsPerPage: number;
}


export interface GameAdvancedSearchOptions {
    genres: IdNamePair[];
    platforms: IdNamePair[];
}


// --- IGDB Provider Types --------------------------------------------------------------

export interface IgdbTokenResponse {
    expires_in: number;
    access_token?: string;
}


interface IgdbCover {
    image_id: string;
}


export interface IgdbSearchResultItem {
    id: number;
    name: string;
    cover?: IgdbCover;
    first_release_date?: number;
}


export type IgdbSearchResponse = {
    count: number;
    result: IgdbSearchResultItem[];
};


export type IgdbPopularityPrimitive = {
    value: number;
    game_id?: number;
};


export interface IgdbTrendingGame extends IgdbSearchResultItem {
    summary?: string;
}


export interface IgdbGameDetails extends IgdbTrendingGame {
    url: string;
    total_rating?: number;
    genres?: IdNamePair[];
    themes?: IdNamePair[];
    collections?: number[];
    platforms?: IdNamePair[];
    game_modes?: IdNamePair[];
    total_rating_count?: number;
    game_engines?: IdNamePair[];
    player_perspectives?: IdNamePair[];
    artworks?: {
        width: number;
        height: number;
        image_id: string;
    }[];
    external_games?: {
        uid: string;
        external_game_source: number; // 1 = Steam
    }[];
    involved_companies?: {
        developer: boolean;
        publisher: boolean;
        company: IdNamePair;
    }[];
}


// --- MyAnimeList Provider Types --------------------------------------------------------

interface MalPicture {
    medium: string;
    large?: string | null;
}


interface MalSearchNode {
    id: number;
    title: string;
    start_date?: string | null;
    main_picture?: MalPicture | null;
    alternative_titles?: { en?: string | null } | null;
}


export interface MalMangaDetails extends MalSearchNode {
    genres: IdNamePair[];
    mean?: number | null;
    end_date?: string | null;
    synopsis?: string | null;
    popularity?: number | null;
    num_volumes: number;
    num_chapters: number;
    num_scoring_users: number;
    authors: { node: { last_name: string; first_name: string } }[];
    serialization: { node: { name: string } }[];
    status: "finished" | "currently_publishing" | "not_yet_published";
}


interface MalListResponse<TNode> {
    data: { node: TNode }[];
    paging?: { next?: string };
}


export type MalAnimeSearchResponse = MalListResponse<MalSearchNode & { genres: IdNamePair[] }>;
export type MalMangaSearchResponse = MalListResponse<MalSearchNode>;


// --- TMDB Provider Types --------------------------------------------------------------

interface TmdbBaseSearchResult {
    id: number;
    overview: string;
    genre_ids: number[];
    original_language: string;
    poster_path: string | null;
}


interface TmdbPaginatedResponse<T> {
    results: T[];
    total_pages: number;
}


export interface TmdbMovieSearchResult extends TmdbBaseSearchResult {
    title: string;
    media_type: "movie";
    release_date: string;
    original_title: string;
}


export interface TmdbTvSearchResult extends TmdbBaseSearchResult {
    name: string;
    media_type: "tv";
    original_name: string;
    first_air_date: string;
    origin_country: string[];
}


export type TmdbTrendingTvResponse = TmdbPaginatedResponse<TmdbTvSearchResult>;
export type TmdbTrendingMoviesResponse = TmdbPaginatedResponse<TmdbMovieSearchResult>;
export type TmdbTvSearchResponse = TmdbPaginatedResponse<Omit<TmdbTvSearchResult, "media_type">>;
export type TmdbMovieSearchResponse = TmdbPaginatedResponse<Omit<TmdbMovieSearchResult, "media_type">>;
export type TmdbMultiSearchResponse = TmdbPaginatedResponse<TmdbMovieSearchResult | TmdbTvSearchResult | { media_type: "person" }>;
export type TmdbChangesResponse = TmdbPaginatedResponse<{ id: number }>;


export interface TmdbMovieDetails {
    id: number;
    title: string;
    budget: number;
    tagline: string;
    runtime: number;
    revenue: number;
    homepage: string;
    overview: string;
    vote_count: number;
    popularity: number;
    vote_average: number;
    genres: IdNamePair[];
    original_title: string;
    original_language: string;
    poster_path: string | null;
    release_date: string | null;
    backdrop_path: string | null;
    belongs_to_collection: { id: number } | null;
    credits: {
        cast: { name: string }[];
        crew: { name: string; job: "Director" | "Original Music Composer" }[];
    };
}


export const TMDB_APPENDED_TV_SEASONS = [
    "season/1",
    "season/2",
    "season/3",
    "season/4",
    "season/5",
] as const;


export type TmdbTvDetails = Partial<Record<(typeof TMDB_APPENDED_TV_SEASONS)[number], {
    episodes: { runtime: number | null }[];
}>> & {
    id: number;
    name: string;
    status: string;
    homepage: string;
    overview: string;
    vote_count: number;
    popularity: number;
    vote_average: number;
    last_air_date: string;
    original_name: string;
    first_air_date: string;
    origin_country: string[];
    number_of_seasons: number;
    original_language: string;
    episode_run_time: number[];
    poster_path: string | null;
    number_of_episodes: number;
    backdrop_path: string | null;
    seasons: { episode_count: number; season_number: number }[];
    networks: { name: string }[];
    genres: IdNamePair[];
    created_by: { name: string }[];
    next_episode_to_air: {
        air_date: string;
        season_number: number;
        episode_number: number;
    } | null;
    credits: {
        cast: { name: string }[];
        crew: {
            name: string;
            popularity: number;
            department: "Writing";
            known_for_department: "Writing";
        }[];
    };
};


// --- Google Books Provider ----------------------------------------------

export interface GBooksSearchResults {
    totalItems: number;
    items: {
        id: string;
        volumeInfo?: {
            title?: string;
            publishedDate?: string;
            imageLinks?: { thumbnail?: string };
        };
    }[];
}


export interface GBooksDetails {
    id: string;
    volumeInfo: {
        title?: string;
        authors?: string[];
        publisher?: string;
        publishedDate?: string;
        description?: string;
        pageCount?: number;
        language?: string;
        imageLinks?: {
            medium?: string;
            large?: string;
            extraLarge?: string;
        };
    };
}


// --- HLTB Games Time Provider -------------------------------------------

export type HltbApiResponse = {
    data: {
        game_name?: string;
        comp_main?: number;
        comp_plus?: number;
        comp_100?: number;
    }[];
};

export type HltbGameEntry = {
    name: string;
    mainStory: string | null;
    mainExtra: string | null;
    completionist: string | null;
};
