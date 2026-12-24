import {PrivacyType, SocialState} from "@/shared/utils/enums";
import {AccessDecision, Actor} from "@/server/authorization/utils";
import {SocialService} from "@/server/domain/social/social.service";
import {profilePolicy, ProfileSubject} from "@/server/authorization/policies/profile.policy";
import {CollectionAction, collectionPolicy, CollectionSubject} from "@/server/authorization/policies/collection.policy";


export class AuthorizationService {
    constructor(private socialService: SocialService) {
    }

    async decideProfile(actor: Actor, profile: ProfileSubject): Promise<AccessDecision> {
        if (actor.kind === "user" && actor.id !== profile.id && profile.privacy === PrivacyType.PRIVATE) {
            const followStatus = await this.socialService.getFollowingStatus(actor.id, profile.id);
            return profilePolicy.decide(actor, profile, { acceptedFollower: followStatus?.status === SocialState.ACCEPTED });
        }

        return profilePolicy.decide(actor, profile);
    }

    decideCollection(actor: Actor, action: CollectionAction, collection: CollectionSubject): AccessDecision {
        const needsFollowerRelationship = (
            actor.kind === "user"
            && actor.id !== collection.ownerId
            && collection.privacy === PrivacyType.RESTRICTED
            && collection.ownerPrivacy === PrivacyType.PRIVATE
            && (action === "read" || action === "like" || action === "copy")
        );

        if (needsFollowerRelationship) {
            const followStatus = this.socialService.getFollowingStatus(actor.id, collection.ownerId);
            return collectionPolicy.decide(actor, action, collection, { acceptedFollower: followStatus?.status === SocialState.ACCEPTED });
        }

        return collectionPolicy.decide(actor, action, collection);
    }

    async getCollectionCapabilities(actor: Actor, collection: CollectionSubject) {
        const needsFollowerRelationship = (
            actor.kind === "user"
            && actor.id !== collection.ownerId
            && collection.privacy === PrivacyType.RESTRICTED
            && collection.ownerPrivacy === PrivacyType.PRIVATE
        );

        if (!needsFollowerRelationship) {
            return collectionPolicy.capabilities(actor, collection);
        }

        const followStatus = await this.socialService.getFollowingStatus(actor.id, collection.ownerId);

        return collectionPolicy.capabilities(actor, collection, { acceptedFollower: followStatus?.status === SocialState.ACCEPTED });
    }
}
