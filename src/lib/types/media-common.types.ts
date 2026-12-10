import {MediaType} from "@/lib/utils/enums";


export type NameObj = { name: string };
export type Tag = { oldName?: string, name: string };
export type IdNamePair = { id: number, name: string };
export type EpsPerSeasonType = { season: number, episodes: number };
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
    collection?: {
        mediaId: number,
        mediaName: string,
        mediaCover: string,
        releaseDate: string | null,
    }[];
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
