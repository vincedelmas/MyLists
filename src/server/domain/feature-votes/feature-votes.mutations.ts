import {and, eq, sql} from "drizzle-orm";
import {rpcErrors} from "@/shared/schemas/rpc-errors.schema";
import {FeatureStatus, RoleType, SocialNotifType} from "@/shared/utils/enums";
import {getDbClient, withTransaction} from "@/server/database/async-storage";
import {featureRequests, featureVotes, user} from "@/server/database/schema";
import * as notificationMutations from "@/server/domain/notifications/notifications.mutations";


export const createRequest = (userId: number, params: { title: string; description?: string | null }) => {
    return withTransaction(() => {
        const db = getDbClient();
        const existing = db
            .select({ id: featureRequests.id })
            .from(featureRequests)
            .where(sql`lower(${featureRequests.title}) = ${params.title.toLowerCase()}`)
            .get();

        if (existing) {
            throw rpcErrors.BAD_REQUEST({ message: "That feature request already exists. Please vote for it instead." });
        }

        const [feature] = db
            .insert(featureRequests)
            .values({
                createdBy: userId,
                title: params.title,
                status: FeatureStatus.UNDER_CONSIDERATION,
                description: params.description || "No description provided.",
            })
            .returning({ id: featureRequests.id })
            .all();

        const admins = db
            .select({ id: user.id })
            .from(user)
            .where(eq(user.role, RoleType.ADMIN))
            .all();

        admins
            .filter((admin) => admin.id !== userId)
            .forEach((admin) => notificationMutations.createSocial({
                actorId: userId,
                userId: admin.id,
                featureRequestId: feature.id,
                type: SocialNotifType.FEATURE_REQUEST_CREATED,
            }));
    });
};


export const toggleVote = (featureId: number, userId: number) => {
    return withTransaction(() => {
        const db = getDbClient();
        const feature = db
            .select()
            .from(featureRequests)
            .where(eq(featureRequests.id, featureId))
            .get();

        if (!feature) throw rpcErrors.BAD_REQUEST({ message: "Feature not found." });

        const isLocked = feature.status === FeatureStatus.REJECTED || feature.status === FeatureStatus.COMPLETED;
        if (isLocked) throw rpcErrors.BAD_REQUEST({ message: "Voting is closed for this feature." });

        const existingVote = db
            .select()
            .from(featureVotes)
            .where(and(eq(featureVotes.userId, userId), eq(featureVotes.featureId, featureId)))
            .get();

        if (existingVote) {
            db.delete(featureVotes)
                .where(eq(featureVotes.id, existingVote.id))
                .run();
            return { voted: false };
        }

        db.insert(featureVotes).values({ featureId, userId }).run();
        return { voted: true };
    });
};


export const updateStatus = (params: { featureId: number; status: FeatureStatus; adminComment?: string | null }, adminUserId: number) => {
    return withTransaction(() => {
        const db = getDbClient();
        const feature = db
            .select()
            .from(featureRequests)
            .where(eq(featureRequests.id, params.featureId))
            .get();

        if (!feature) throw rpcErrors.BAD_REQUEST({ message: "Feature not found." });

        const nextAdminComment = params.adminComment || null;
        const statusChanged = feature.status !== params.status;
        const adminCommentChanged = (feature.adminComment ?? null) !== nextAdminComment && !!nextAdminComment;

        db.update(featureRequests)
            .set({ status: params.status, adminComment: nextAdminComment })
            .where(eq(featureRequests.id, params.featureId))
            .run();

        if (feature.createdBy && feature.createdBy !== adminUserId && (statusChanged || adminCommentChanged)) {
            notificationMutations.createSocial({
                actorId: adminUserId,
                userId: feature.createdBy,
                featureRequestId: params.featureId,
                type: SocialNotifType.FEATURE_REQUEST_UPDATED,
            });
        }
    });
};


export const removeRequest = (featureId: number) => {
    return withTransaction(() => {
        getDbClient()
            .delete(featureRequests)
            .where(eq(featureRequests.id, featureId))
            .run();
    });
};
