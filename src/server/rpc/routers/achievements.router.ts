import * as z from "zod";
import {usernameParamSchema} from "@/shared/schemas/common.schema";
import * as profileReads from "@/server/domain/profile/profile.reads";
import {getActiveMediaTypes} from "@/shared/utils/media/list-activation";
import * as profileMutations from "@/server/domain/profile/profile.mutations";
import {CLIENT_EVENT_ACHIEVEMENT_CODES} from "@/shared/types/achievements.types";
import * as achievementReads from "@/server/domain/achievements/achievements.reads";
import {PROFILE_MAX_PINNED_ACHIEVEMENTS} from "@/shared/types/profile-custom.types";
import * as achievementService from "@/server/domain/achievements/achievements.service";
import {authedProcedure, profileAuthMiddleware, publicAuthProcedure} from "@/server/rpc/procedures";


export const achievementsRouter = {
    getUserPage: publicAuthProcedure
        .input(usernameParamSchema)
        .use(profileAuthMiddleware)
        .handler(({ context: { user, currentUser } }) => {
            const pinnedCodeNames = profileReads.getPinnedAchievements(user.id);
            const pageData = achievementReads.getUserAchievementsPageData(user.id, currentUser?.id, pinnedCodeNames);

            return {
                ...pageData,
                isOwner: currentUser?.id === user.id,
                userActivatedMediaTypes: getActiveMediaTypes(user.userMediaSettings),
            };
        }),

    togglePin: authedProcedure
        .input(z.object({ codeName: z.string().min(1) }))
        .handler(({ input: { codeName }, context: { currentUser }, errors }) => {
            const savedPinned = profileReads.getPinnedAchievements(currentUser.id);
            const { active: activeUnlocked, all: allUnlocked } = achievementReads.getUserUnlockedCodeNames(currentUser.id);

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
        .handler(({ input: { codeNames }, context: { currentUser } }) => {
            const savedPinned = profileReads.getPinnedAchievements(currentUser.id);
            const { active: activeUnlocked, all: allUnlocked } = achievementReads.getUserUnlockedCodeNames(currentUser.id);

            const validOrdered = [...new Set(codeNames)]
                .filter((code) => activeUnlocked.has(code))
                .slice(0, PROFILE_MAX_PINNED_ACHIEVEMENTS);

            const hiddenPinned = savedPinned.filter((code) => allUnlocked.has(code) && !activeUnlocked.has(code));
            profileMutations.savePinnedAchievements(currentUser.id, [...validOrdered, ...hiddenPinned]);

            return { pinnedCodeNames: validOrdered };
        }),

    unlockClient: authedProcedure
        .input(z.object({ codeName: z.enum(CLIENT_EVENT_ACHIEVEMENT_CODES) }))
        .handler(({ input: { codeName }, context: { currentUser } }) => {
            return achievementService.unlockEventAchievement(currentUser.id, codeName);
        }),

    getRecentUnlocked: authedProcedure
        .input(z.object({
            since: z.string().optional(),
            excludeCodes: z.array(z.string().min(1)).max(200).optional(),
        }))
        .handler(({ input: { since, excludeCodes }, context: { currentUser } }) => {
            return achievementReads.getRecentUnlockedAchievements(currentUser.id, since, 3, excludeCodes);
        }),
};
