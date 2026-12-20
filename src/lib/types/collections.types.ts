import type {CollectionItem} from "@/lib/schemas/collections.schema";


export type CollectionItemInput = Omit<CollectionItem, "mediaName" | "mediaCover">;

export type DraftItem = CollectionItemInput & {
    mediaName: string;
    mediaCover: string;
};
