import {strictIdSchema} from "@/shared/schemas/common.schema";
import {postFeatureRequestSchema, postFeatureStatusSchema} from "@/shared/schemas/feature-votes.schema";
import {adminProcedure, authedProcedure, publicAuthProcedure} from "@/server/rpc/procedures";


export const featureVotesRouter = {
    getAll: publicAuthProcedure.handler(({ context: { container, currentUser } }) => {
        return container.services.featureVotes.getFeatureVotes(currentUser?.id);
    }),

    create: authedProcedure
        .input(postFeatureRequestSchema)
        .handler(async ({ input, context: { container, currentUser } }) => {
            container.services.featureVotes.createFeatureRequest(currentUser.id, input);
            const unlockedAchievements = await container.services.achievements.evaluateTriggers(currentUser.id, "feature-vote");

            return { unlockedAchievements };
        }),

    toggleVote: authedProcedure
        .input(strictIdSchema)
        .handler(async ({ input: { id }, context: { container, currentUser } }) => {
            const { voted } = container.services.featureVotes.toggleFeatureVote(id, currentUser.id);
            const unlockedAchievements = voted
                ? await container.services.achievements.evaluateTriggers(currentUser.id, "feature-vote")
                : [];

            return { unlockedAchievements };
        }),

    updateStatus: adminProcedure
        .input(postFeatureStatusSchema)
        .handler(({ input, context: { container, currentUser } }) => {
            container.services.featureVotes.updateFeatureStatus(input, currentUser.id);
        }),

    delete: adminProcedure
        .input(strictIdSchema)
        .handler(({ input: { id }, context: { container } }) => {
            container.services.featureVotes.deleteFeatureRequest(id);
        }),
};
