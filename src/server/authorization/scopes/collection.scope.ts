import {inArray} from "drizzle-orm";
import {PrivacyType} from "@/shared/utils/enums";
import {Actor} from "@/server/authorization/utils";
import {collections} from "@/server/database/schema";
import {canViewPrivateProfileCollections} from "@/server/authorization/policies/collection.policy";


export const profileCollectionVisibilityCondition = (actor: Actor, ownerId: number) => {
    return canViewPrivateProfileCollections(actor, ownerId)
        ? undefined
        : inArray(collections.privacy, [PrivacyType.PUBLIC, PrivacyType.RESTRICTED]);
};
