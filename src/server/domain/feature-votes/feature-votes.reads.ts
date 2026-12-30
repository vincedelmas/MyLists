import {count, desc, eq, getTableColumns} from "drizzle-orm";
import {getDbClient} from "@/server/database/async-storage";
import {featureRequests, featureVotes, user} from "@/server/database/schema";


export const getAll = (userId?: number) => {
    const db = getDbClient();

    const features = db.select({
        author: {
            id: user.id,
            name: user.name,
            image: user.image,
        },
        ...getTableColumns(featureRequests),
    })
        .from(featureRequests)
        .leftJoin(user, eq(featureRequests.createdBy, user.id))
        .orderBy(desc(featureRequests.createdAt))
        .all();

    const voteAgg = db.select({
        totalVotes: count(),
        featureId: featureVotes.featureId,
    })
        .from(featureVotes)
        .groupBy(featureVotes.featureId)
        .all();

    const userVotes = userId
        ? db
            .select({ featureId: featureVotes.featureId })
            .from(featureVotes)
            .where(eq(featureVotes.userId, userId))
            .all()
        : [];

    const votesByFeature = new Map<number, number>();
    const userVoteIds = new Set(userVotes.map((vote) => vote.featureId));
    voteAgg.forEach((vote) => votesByFeature.set(vote.featureId, Number(vote.totalVotes)));

    const items = features.map((feature) => ({
        id: feature.id,
        title: feature.title,
        status: feature.status,
        createdAt: feature.createdAt,
        description: feature.description,
        adminComment: feature.adminComment,
        hasUserVote: userVoteIds.has(feature.id),
        totalVotes: votesByFeature.get(feature.id) ?? 0,
        author: feature.author ? {
            id: feature.author.id,
            name: feature.author.name,
            image: feature.author.image,
        } : null,
    }));

    return { items };
};
