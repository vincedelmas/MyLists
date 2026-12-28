import {strictIdSchema} from "@/shared/schemas/common.schema";
import * as featureVoteReads from "@/server/domain/feature-votes/feature-votes.reads";
import * as featureVoteMutations from "@/server/domain/feature-votes/feature-votes.mutations";
import {postFeatureRequestSchema, postFeatureStatusSchema} from "@/shared/schemas/feature-votes.schema";
import {adminProcedure, authedProcedure, publicAuthProcedure} from "@/server/rpc/procedures";


export const featureVotesRouter = {
    getAll: publicAuthProcedure.handler(({ context: { currentUser } }) => {
        return featureVoteReads.getAll(currentUser?.id);
    }),

    create: authedProcedure
        .input(postFeatureRequestSchema)
        .handler(async ({ input, context: { container, currentUser } }) => {
            featureVoteMutations.createRequest(currentUser.id, input);
            const unlockedAchievements = await container.services.achievements.evaluateTriggers(currentUser.id, "feature-vote");

            return { unlockedAchievements };
        }),

    toggleVote: authedProcedure
        .input(strictIdSchema)
        .handler(async ({ input: { id }, context: { container, currentUser } }) => {
            const { voted } = featureVoteMutations.toggleVote(id, currentUser.id);
            const unlockedAchievements = voted
                ? await container.services.achievements.evaluateTriggers(currentUser.id, "feature-vote")
                : [];

            return { unlockedAchievements };
        }),

    updateStatus: adminProcedure
        .input(postFeatureStatusSchema)
        .handler(({ input, context: { currentUser } }) => {
            featureVoteMutations.updateStatus(input, currentUser.id);
        }),

    delete: adminProcedure
        .input(strictIdSchema)
        .handler(({ input: { id } }) => {
            featureVoteMutations.removeRequest(id);
        }),
};
