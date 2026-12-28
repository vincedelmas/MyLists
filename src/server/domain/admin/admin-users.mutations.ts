import {eq} from "drizzle-orm";
import {user} from "@/server/database/schema";
import {getDbClient} from "@/server/database/async-storage";
import type {AdminUpdatePayload} from "@/shared/schemas/admin.schema";
import * as accountMutations from "@/server/domain/account/account.mutations";


const updateGlobalFlag = (payload: AdminUpdatePayload) => {
    const updateData: Partial<typeof user.$inferInsert> = {};

    if (payload.showUpdateModal !== undefined) {
        updateData.showUpdateModal = payload.showUpdateModal;
    }

    if (payload.showOnboarding !== undefined) {
        updateData.showOnboarding = payload.showOnboarding;
    }

    if (Object.keys(updateData).length === 0) return;

    getDbClient()
        .update(user)
        .set(updateData)
        .run();
};


export const updateUser = (userId: number | undefined, payload: AdminUpdatePayload) => {
    const { deleteUser, ...updatePayload } = payload;

    if (!userId && (updatePayload.showUpdateModal !== undefined || updatePayload.showOnboarding !== undefined)) {
        updateGlobalFlag(updatePayload);
        return;
    }

    if (!userId) return;

    if (deleteUser) {
        return accountMutations.deleteUserAccount({ userId, type: "manual" });
    }

    if (Object.keys(updatePayload).length === 0) return;

    getDbClient()
        .update(user)
        .set(updatePayload)
        .where(eq(user.id, userId))
        .run();
};
