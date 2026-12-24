import {rpcErrors} from "@/shared/schemas/rpc-errors.schema";
import {FeatureStatus, SocialNotifType} from "@/shared/utils/enums";
import {withTransaction} from "@/server/database/async-storage";
import {NotificationsService} from "@/server/domain/notifications/notifications.service";
import {FeatureVotesRepository} from "@/server/domain/feature-votes/feature-votes.repository";


export class FeatureVotesService {
    constructor(
        private repository: typeof FeatureVotesRepository,
        private notificationsService: NotificationsService,
    ) {
    }

    async getFeatureVotes(userId?: number) {
        const { features, voteAgg, userVotes } = await this.repository.getFeatureVotesData(userId);

        const votesByFeature = new Map<number, number>();
        const userVoteIds = new Set(userVotes.map((vote) => vote.featureId));
        voteAgg.forEach((vote) => votesByFeature.set(vote.featureId, Number(vote.totalVotes)));

        const items = features.map((feature) => {
            const totalVotes = votesByFeature.get(feature.id) ?? 0;

            return {
                totalVotes,
                id: feature.id,
                title: feature.title,
                status: feature.status,
                createdAt: feature.createdAt,
                description: feature.description,
                adminComment: feature.adminComment,
                hasUserVote: userVoteIds.has(feature.id),
                author: feature.author ? {
                    id: feature.author.id,
                    name: feature.author.name,
                    image: feature.author.image,
                } : null,
            };
        });

        return { items };
    }

    createFeatureRequest(userId: number, params: { title: string; description?: string | null }) {
        return withTransaction(() => {
            const { duplicate, featureId } = this.repository.createFeatureRequest({
                createdBy: userId,
                title: params.title,
                status: FeatureStatus.UNDER_CONSIDERATION,
                description: params.description || "No description provided.",
            });

            if (duplicate) {
                throw rpcErrors.BAD_REQUEST({ message: "That feature request already exists. Please vote for it instead." });
            }

            const admins = this.repository.getAdminUserIds();

            admins.filter((admin) => admin.id !== userId)
                .forEach((admin) => this.notificationsService.createSocialNotification({
                    actorId: userId,
                    userId: admin.id,
                    featureRequestId: featureId,
                    type: SocialNotifType.FEATURE_REQUEST_CREATED,
                }));
        });
    }

    toggleFeatureVote(featureId: number, userId: number) {
        return withTransaction(() => {
            const { feature, existingVote } = this.repository.findFeatureWithUserVote(featureId, userId);
            if (!feature) throw rpcErrors.BAD_REQUEST({ message: "Feature not found." });

            const isLocked = feature.status === FeatureStatus.REJECTED || feature.status === FeatureStatus.COMPLETED;
            if (isLocked) throw rpcErrors.BAD_REQUEST({ message: "Voting is closed for this feature." });

            if (existingVote) {
                this.repository.deleteVoteById(existingVote.id);
                return { voted: false };
            }

            this.repository.insertVote({ featureId, userId });
            return { voted: true };
        });
    }

    updateFeatureStatus(params: { featureId: number; status: FeatureStatus; adminComment?: string | null }, adminUserId: number) {
        return withTransaction(() => {
            const feature = this.repository.getFeatureRequest(params.featureId);
            if (!feature) throw rpcErrors.BAD_REQUEST({ message: "Feature not found." });

            const nextAdminComment = params.adminComment || null;
            const statusChanged = feature.status !== params.status;
            const adminCommentChanged = (feature.adminComment ?? null) !== nextAdminComment && !!nextAdminComment;

            this.repository.updateFeatureStatus(params.featureId, params.status, nextAdminComment);

            if (feature.createdBy && feature.createdBy !== adminUserId && (statusChanged || adminCommentChanged)) {
                this.notificationsService.createSocialNotification({
                    actorId: adminUserId,
                    userId: feature.createdBy,
                    featureRequestId: params.featureId,
                    type: SocialNotifType.FEATURE_REQUEST_UPDATED,
                });
            }
        });
    }

    deleteFeatureRequest(featureId: number) {
        return withTransaction(() => {
            this.repository.deleteFeatureRequest(featureId);
        });
    }
}
