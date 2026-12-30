// --- USERS ------------------------------------------------------------------------
export const RoleType = {
    ADMIN: "admin",
    MANAGER: "manager",
    USER: "user",
} as const;
export type RoleType = (typeof RoleType)[keyof typeof RoleType];


export const DenialReason = {
    AUTH_REQUIRED: "auth_required",
    PROFILE_PRIVATE: "profile_private",
    RESOURCE_PRIVATE: "resource_private",
    INSUFFICIENT_ROLE: "insufficient_role",
    PROFILE_RESTRICTED: "profile_restricted",
} as const;
export type DenialReason = (typeof DenialReason)[keyof typeof DenialReason];


export const PrivacyType = {
    PUBLIC: "public",
    PRIVATE: "private",
    RESTRICTED: "restricted",
} as const;
export type PrivacyType = (typeof PrivacyType)[keyof typeof PrivacyType];


export const SocialState = {
    ACCEPTED: "accepted",
    REQUESTED: "requested",
} as const;
export type SocialState = (typeof SocialState)[keyof typeof SocialState];


export const RatingSystemType = {
    SCORE: "score",
    FEELING: "feeling",
} as const;
export type RatingSystemType = (typeof RatingSystemType)[keyof typeof RatingSystemType];


// --- MEDIA ------------------------------------------------------------------------


export const MediaType = {
    SERIES: "series",
    ANIME: "anime",
    MOVIES: "movies",
    BOOKS: "books",
    GAMES: "games",
    MANGA: "manga",
} as const;
export type ImportMediaType = MediaType | "tv";
export type MediaType = (typeof MediaType)[keyof typeof MediaType];
export type TvMediaType = typeof MediaType.SERIES | typeof MediaType.ANIME;

export const isTvMediaType = (mediaType: MediaType): mediaType is TvMediaType => {
    return mediaType === MediaType.SERIES || mediaType === MediaType.ANIME;
};


export const ActivityKind = {
    ALL: "all",
    COMPLETED: "completed",
    PROGRESSED: "progressed",
    REDO: "redo",
} as const;
export type ActivityKind = (typeof ActivityKind)[keyof typeof ActivityKind];


export const Status = {
    PLANNED: "Planned",
    IN_PROGRESS: "In Progress",
    COMPLETED: "Completed",
    MULTIPLAYER: "Multiplayer",
    ENDLESS: "Endless",
    ON_HOLD: "On Hold",
    RANDOM: "Random",
    DROPPED: "Dropped",
} as const;
export type Status = (typeof Status)[keyof typeof Status];


export const TagAction = {
    ADD: "add",
    RENAME: "rename",
    DELETE_ONE: "deleteOne",
    DELETE_ALL: "deleteAll",
} as const;
export type TagAction = (typeof TagAction)[keyof typeof TagAction];


export const MediaCategory = {
    ACTOR: "actor",
    GENRE: "genre",
    ENGINE: "engine",
    CREATOR: "creator",
    COUNTRY: "country",
    PLATFORM: "platform",
    LANGUAGE: "language",
    PUBLISHER: "publisher",
    COMPOSITOR: "compositor",
    PERSPECTIVE: "perspective",
} as const;
export type MediaCategory = (typeof MediaCategory)[keyof typeof MediaCategory];


export const GamesPlatformsEnum = {
    PC: "PC",
    DOS: "DOS",
    IPHONE: "Iphone",
    ANDROID: "Android",
    VISIONOS: "visionOS",
    WINDOWS_PHONE: "Windows Phone",
    PLAYSTATION_5: "Playstation 5",
    PLAYSTATION_4: "Playstation 4",
    PLAYSTATION_3: "Playstation 3",
    PLAYSTATION_2: "Playstation 2",
    PLAYSTATION: "Playstation",
    PSP: "PSP",
    PS_VITA: "PS Vita",
    PLAYSTATION_VR: "Playstation VR",
    PLAYSTATION_VR2: "Playstation VR2",
    XBOX_SERIES: "Xbox Series",
    XBOX_ONE: "Xbox One",
    XBOX_360: "Xbox 360",
    XBOX: "Xbox",
    NINTENDO_SWITCH_2: "Switch 2",
    NINTENDO_SWITCH: "Switch",
    WII_U: "Wii U",
    WII: "Wii",
    GAMECUBE: "Gamecube",
    NINTENDO_64: "Nintendo 64",
    SNES: "SNES",
    NES: "NES",
    NINTENDO_3DS: "Nintendo 3DS",
    NINTENDO_DS: "Nintendo DS",
    GAME_BOY_ADVANCE: "GB Advance",
    GAME_BOY_COLOR: "GB Color",
    GAME_BOY: "Game Boy",
    GAME_AND_WATCH: "Game & Watch",
    DREAMCAST: "Dreamcast",
    SEGA_SATURN: "Sega Saturn",
    SEGA_GENESIS: "Sega Genesis",
    SEGA_GAME_GEAR: "Sega Game Gear",
    SEGA_MASTER_SYSTEM: "Sega Master System",
    NEO_GEO: "Neo Geo",
    ATARI_2600: "Atari 2600",
    ATARI_5200: "Atari 5200",
    ATARI_7800: "Atari 7800",
    ATARI_JAGUAR: "Atari Jaguar",
    ATARI_LYNX: "Atari Lynx",
    META_QUEST: "Meta Quest",
    OCULUS: "Oculus",
    ARCADE: "Arcade",
    RETRO_COMPUTER: "Retro Computer",
    OTHER_CONSOLE: "Other Console",
    OTHER_HANDHELD: "Other Handheld",
    OTHER_MOBILE: "Other Mobile",
    OTHER_VR: "Other VR",
    OLD_SEGA_CONSOLE: "Old Sega",
    OLD_ATARI_CONSOLE: "Old Atari",
    OTHER: "Other",
} as const;
export type GamesPlatformsEnum = (typeof GamesPlatformsEnum)[keyof typeof GamesPlatformsEnum];


// --- OTHER ------------------------------------------------------------------------

export const SocialNotifType = {
    NEW_FOLLOWER: "follow",
    FOLLOW_REQUESTED: "followRequested",
    FOLLOW_ACCEPTED: "follow_accepted",
    FOLLOW_DECLINED: "follow_declined",
    FEATURE_REQUEST_CREATED: "feature_request_created",
    FEATURE_REQUEST_UPDATED: "feature_request_updated",
} as const;
export type SocialNotifType = (typeof SocialNotifType)[keyof typeof SocialNotifType];


export const UpdateType = {
    TV: "tv",
    PAGE: "page",
    REDO: "redo",
    RATING: "rating",
    STATUS: "status",
    CHAPTER: "chapter",
    COMMENT: "comment",
    PLAYTIME: "playtime",
    FAVORITE: "favorite",
    PLATFORM: "platform",
    ACHIEVEMENTS: "achievements",
} as const;
export type UpdateType = (typeof UpdateType)[keyof typeof UpdateType];


export const AchievementCategory = {
    MOVIES: "movies",
    SERIES: "series",
    ANIME: "anime",
    GAMES: "games",
    BOOKS: "books",
    MANGA: "manga",
    GENERAL: "general",
    MINIGAMES: "minigames",
    COMMUNITY: "community",
    SECRETS: "secrets",
} as const;
export type AchievementCategory = (typeof AchievementCategory)[keyof typeof AchievementCategory];


export const ApiProviderType = {
    TMDB: "tmdb",
    BOOKS: "books",
    IGDB: "igdb",
    MANGA: "manga",
    USERS: "users",
} as const;
export type ApiProviderType = (typeof ApiProviderType)[keyof typeof ApiProviderType];


export const ImportJobStatus = {
    QUEUED: "queued",
    FAILED: "failed",
    PARSING: "parsing",
    CANCELLED: "cancelled",
    COMPLETED: "completed",
    PROCESSING: "processing",
    COMPLETED_WITH_ERRORS: "completed_with_errors",
} as const;
export type ImportJobStatus = (typeof ImportJobStatus)[keyof typeof ImportJobStatus];


export const ImportItemStatus = {
    FAILED: "failed",
    QUEUED: "queued",
    SKIPPED: "skipped",
    EXISTING: "existing",
    COMPLETED: "completed",
    PROCESSING: "processing",
} as const;
export type ImportItemStatus = (typeof ImportItemStatus)[keyof typeof ImportItemStatus];


export const FeatureStatus = {
    UNDER_CONSIDERATION: "Under Consideration",
    PLANNED: "Planned",
    IN_PROGRESS: "In Progress",
    REJECTED: "Rejected",
    COMPLETED: "Completed",
} as const;
export type FeatureStatus = (typeof FeatureStatus)[keyof typeof FeatureStatus];
