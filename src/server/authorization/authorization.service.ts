import {PrivacyType, RoleType, SocialState} from "@/shared/utils/enums";
import {AccessDecision, Actor} from "@/server/authorization/utils";
import * as socialReads from "@/server/domain/social/social.reads";
import {profilePolicy, ProfileSubject} from "@/server/authorization/policies/profile.policy";
import {CollectionAction, collectionPolicy, CollectionSubject} from "@/server/authorization/policies/collection.policy";


export class AuthorizationService {
    constructor(private socialService: Pick<typeof socialReads, "getFollowingStatus"> = socialReads) {
    }

    decideProfile(actor: Actor, profile: ProfileSubject): AccessDecision {
        if (actor.kind === "user" && actor.id !== profile.id && actor.role !== RoleType.ADMIN && profile.privacy === PrivacyType.PRIVATE) {
            const followStatus = this.socialService.getFollowingStatus(actor.id, profile.id);
            return profilePolicy.decide(actor, profile, { acceptedFollower: followStatus?.status === SocialState.ACCEPTED });
        }

        return profilePolicy.decide(actor, profile);
    }

    decideCollection(actor: Actor, action: CollectionAction, collection: CollectionSubject): AccessDecision {
        if (
            this._needsCollectionFollowerRelationship(actor, collection)
            && (action === "read" || action === "like" || action === "copy")
        ) {
            const followStatus = this.socialService.getFollowingStatus(actor.id, collection.ownerId);
            return collectionPolicy.decide(actor, action, collection, { acceptedFollower: followStatus?.status === SocialState.ACCEPTED });
        }

        return collectionPolicy.decide(actor, action, collection);
    }

    getCollectionCapabilities(actor: Actor, collection: CollectionSubject) {
        if (!this._needsCollectionFollowerRelationship(actor, collection)) {
            return collectionPolicy.capabilities(actor, collection);
        }

        const followStatus = this.socialService.getFollowingStatus(actor.id, collection.ownerId);

        return collectionPolicy.capabilities(actor, collection, { acceptedFollower: followStatus?.status === SocialState.ACCEPTED });
    }

    private _needsCollectionFollowerRelationship(actor: Actor, collection: CollectionSubject): actor is Extract<Actor, { kind: "user" }> {
        return (
            actor.kind === "user"
            && actor.id !== collection.ownerId
            && collection.privacy === PrivacyType.RESTRICTED
            && collection.ownerPrivacy === PrivacyType.PRIVATE
        );
    }
}
