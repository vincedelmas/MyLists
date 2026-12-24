import type {MediaType} from "@/shared/utils/enums";
import type {EditUserTag} from "@/shared/schemas/user-media.schema";
import type {seriesEpisodesPerSeason} from "@/server/database/schema/media/tv.schema";


export type NameObj = { name: string };
export type Tag = EditUserTag["tag"];
export type IdNamePair = { id: number, name: string };
export type EpsPerSeasonType = Pick<typeof seriesEpisodesPerSeason.$inferSelect, "season" | "episodes">;
export type CoverType = `${MediaType}-covers` | "profile-covers" | "profile-back-covers";
export type UpdateMediaWithDetails<T extends { mediaData: { apiId: string | number } }> = Omit<T, "mediaData"> & {
    mediaData: Partial<T["mediaData"]> & Pick<T["mediaData"], "apiId">;
};


export type MediaInfo = {
    id: number;
    name: string;
    imageCover: string;
    inUserList?: boolean;
    releaseDate: string | null;
    customCover: string | null;
};


export type AddedMediaDetails = {
    genres: IdNamePair[];
    actors?: IdNamePair[];
    authors?: IdNamePair[];
    networks?: IdNamePair[];
    platforms?: IdNamePair[];
    epsPerSeason?: EpsPerSeasonType[];
    providerData: {
        url: string,
        name: string,
        backdropUrl?: string | null,
    } | null;
    collection?: SimpleMedia[];
    companies?: {
        id: number,
        name: string,
        developer: boolean,
        publisher: boolean,
    }[];
};


export type SimpleMedia = {
    mediaId: number,
    mediaName: string,
    mediaCover: string,
    releaseDate: string | null,
}
