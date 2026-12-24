import type {DeltaStats} from "@/shared/types/stats.types";
import type {NameObj} from "@/shared/types/media-common.types";
import type {LogPayload} from "@/shared/types/user-updates.types";
import type {RatingSystemType, UpdateType} from "@/shared/utils/enums";
import type {userMediaSettings} from "@/server/database/schema/user.schema";
import type {UpdateUserMedia} from "@/shared/schemas/user-media.schema";


type UserMediaPayload = UpdateUserMedia["payload"];
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
type PayloadFields<T extends UpdateType> = DistributiveOmit<Extract<UserMediaPayload, { type: T }>, "type" | "loggedAt">;

export type UpdatePayload = { payload: UserMediaPayload };
export type StatusPayload = PayloadFields<typeof UpdateType.STATUS>;
export type PagePayload = PayloadFields<typeof UpdateType.PAGE>;
export type ChapterPayload = PayloadFields<typeof UpdateType.CHAPTER>;
export type PlaytimePayload = PayloadFields<typeof UpdateType.PLAYTIME>;
export type AchievementsPayload = PayloadFields<typeof UpdateType.ACHIEVEMENTS>;
export type EpsSeasonPayload = PayloadFields<typeof UpdateType.TV>;
export type RatingPayload = PayloadFields<typeof UpdateType.RATING>;
export type RedoPayload = Extract<PayloadFields<typeof UpdateType.REDO>, { redo: number }>;
export type RedoTvPayload = Extract<PayloadFields<typeof UpdateType.REDO>, { seasonRedos: unknown }>;


export type UserMediaStats = Omit<
    typeof userMediaSettings.$inferSelect,
    "id" | "mediaType" | "views" | "active" | "releaseNotificationsEnabled"
>;

export type UserMediaWithTags<TList> = TList & {
    tags: NameObj[],
    ratingSystem: RatingSystemType,
};

export type UserFollowsMediaData<TList> = {
    id: number;
    name: string;
    userMedia: TList;
    image: string | null;
    ratingSystem: RatingSystemType;
};

export type MediaCommunityActivityStats = {
    total: number;
    totalRedo: number;
    likedCount: number;
    totalPlaytime: number;
    averageRating: number | null;
};

export type UpdateUserMediaDetails<TMedia, TList> = {
    media: TMedia;
    newState: TList;
    delta: DeltaStats;
    logPayload: LogPayload;
    statusLogPayload: LogPayload;
};

export type UpdateHandlerFn<TState, TPayload, TMedia> = (currentState: TState, payload: TPayload, media: TMedia) => [TState, LogPayload];
