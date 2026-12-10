export type NotifTab = "social" | "media";

export type UpComingMedia = {
    userId: number;
    mediaId: number;
    mediaName: string;
    date: string | null;
    lastEpisode?: number | null;
    seasonToAir?: number | null;
    episodeToAir?: number | null;
};
