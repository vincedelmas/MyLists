import * as socialReads from "@/server/domain/social/social.reads";
import type {AccessDecision, Actor} from "@/server/authorization/utils";
import {PrivacyType, RoleType, SocialState} from "@/shared/utils/enums";
import {profilePolicy, type ProfileSubject} from "@/server/authorization/policies/profile.policy";
import {type CollectionAction, collectionPolicy, type CollectionSubject} from "@/server/authorization/policies/collection.policy";


const needsCollectionFollowerRelationship = (actor: Actor, collection: CollectionSubject): actor is Extract<Actor, { kind: "user" }> => {
    return (
        actor.kind === "user"
        && actor.id !== collection.ownerId
        && collection.privacy === PrivacyType.RESTRICTED
        && collection.ownerPrivacy === PrivacyType.PRIVATE
    );
};


export const decideProfile = (actor: Actor, profile: ProfileSubject): AccessDecision => {
    if (actor.kind === "user" && actor.id !== profile.id && actor.role !== RoleType.ADMIN && profile.privacy === PrivacyType.PRIVATE) {
        const followStatus = socialReads.getFollowingStatus(actor.id, profile.id);
        return profilePolicy.decide(actor, profile, { acceptedFollower: followStatus?.status === SocialState.ACCEPTED });
    }

    return profilePolicy.decide(actor, profile);
};


export const decideCollection = (actor: Actor, action: CollectionAction, collection: CollectionSubject): AccessDecision => {
    if (
        needsCollectionFollowerRelationship(actor, collection)
        && (action === "read" || action === "like" || action === "copy")
    ) {
        const followStatus = socialReads.getFollowingStatus(actor.id, collection.ownerId);
        return collectionPolicy.decide(actor, action, collection, { acceptedFollower: followStatus?.status === SocialState.ACCEPTED });
    }

    return collectionPolicy.decide(actor, action, collection);
};


export const getCollectionCapabilities = (actor: Actor, collection: CollectionSubject) => {
    if (!needsCollectionFollowerRelationship(actor, collection)) {
        return collectionPolicy.capabilities(actor, collection);
    }

    const followStatus = socialReads.getFollowingStatus(actor.id, collection.ownerId);
    return collectionPolicy.capabilities(actor, collection, { acceptedFollower: followStatus?.status === SocialState.ACCEPTED });
};
