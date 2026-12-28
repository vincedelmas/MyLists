import * as z from "zod";
import {usernameParamSchema} from "@/shared/schemas/common.schema";
import * as profileReads from "@/server/domain/profile/profile.reads";
import * as profileMutations from "@/server/domain/profile/profile.mutations";
import {CLIENT_EVENT_ACHIEVEMENT_CODES} from "@/shared/types/achievements.types";
import {PROFILE_MAX_PINNED_ACHIEVEMENTS} from "@/shared/types/profile-custom.types";
import {authedProcedure, profileAuthMiddleware, publicAuthProcedure} from "@/server/rpc/procedures";


export const achievementsRouter = {
    getUserPage: publicAuthProcedure
        .input(usernameParamSchema)
        .use(profileAuthMiddleware)
        .handler(({ context: { container, user, currentUser } }) => {
            const pinnedCodeNames = profileReads.getPinnedAchievements(user.id);
            const pageData = container.services.achievements.getUserAchievementsPageData(user.id, currentUser?.id, pinnedCodeNames);

            return {
                ...pageData,
                isOwner: currentUser?.id === user.id,
                userActivatedMediaTypes: user.userMediaSettings.filter((s) => s.active).map((s) => s.mediaType),
            };
        }),

    togglePin: authedProcedure
        .input(z.object({ codeName: z.string().min(1) }))
        .handler(({ input: { codeName }, context: { container, currentUser }, errors }) => {
            const savedPinned = profileReads.getPinnedAchievements(currentUser.id);
            const { active: activeUnlocked, all: allUnlocked } = container.services.achievements.getUserUnlockedCodeNames(currentUser.id);

            const visiblePinned = savedPinned
                .filter((code) => activeUnlocked.has(code))
                .slice(0, PROFILE_MAX_PINNED_ACHIEVEMENTS);

            const exists = visiblePinned.includes(codeName);
            const hiddenPinned = savedPinned.filter((code) => allUnlocked.has(code) && !activeUnlocked.has(code));

            if (!exists) {
                if (visiblePinned.length >= PROFILE_MAX_PINNED_ACHIEVEMENTS) {
                    throw errors.BAD_REQUEST({ message: `You can pin up to ${PROFILE_MAX_PINNED_ACHIEVEMENTS} achievements to your profile.` });
                }
                if (!activeUnlocked.has(codeName)) {
                    throw errors.BAD_REQUEST({ message: "Only unlocked achievements can be pinned to your profile." });
                }
            }

            const nextVisible = exists
                ? visiblePinned.filter((code) => code !== codeName)
                : [...visiblePinned, codeName];

            profileMutations.savePinnedAchievements(currentUser.id, [...nextVisible, ...hiddenPinned]);
            return { pinnedCodeNames: nextVisible, pinned: !exists };
        }),

    reorderPins: authedProcedure
        .input(z.object({ codeNames: z.array(z.string().min(1)).max(PROFILE_MAX_PINNED_ACHIEVEMENTS) }))
        .handler(({ input: { codeNames }, context: { container, currentUser } }) => {
            const savedPinned = profileReads.getPinnedAchievements(currentUser.id);
            const { active: activeUnlocked, all: allUnlocked } = container.services.achievements.getUserUnlockedCodeNames(currentUser.id);

            const validOrdered = [...new Set(codeNames)]
                .filter((code) => activeUnlocked.has(code))
                .slice(0, PROFILE_MAX_PINNED_ACHIEVEMENTS);

            const hiddenPinned = savedPinned.filter((code) => allUnlocked.has(code) && !activeUnlocked.has(code));
            profileMutations.savePinnedAchievements(currentUser.id, [...validOrdered, ...hiddenPinned]);

            return { pinnedCodeNames: validOrdered };
        }),

    unlockClient: authedProcedure
        .input(z.object({ codeName: z.enum(CLIENT_EVENT_ACHIEVEMENT_CODES) }))
        .handler(({ input: { codeName }, context: { container, currentUser } }) => {
            return container.services.achievements.unlockEventAchievement(currentUser.id, codeName);
        }),

    getRecentUnlocked: authedProcedure
        .input(z.object({
            since: z.string().optional(),
            excludeCodes: z.array(z.string().min(1)).max(200).optional(),
        }))
        .handler(({ input: { since, excludeCodes }, context: { container, currentUser } }) => {
            return container.services.achievements.getRecentUnlockedAchievements(currentUser.id, since, 3, excludeCodes);
        }),
};
