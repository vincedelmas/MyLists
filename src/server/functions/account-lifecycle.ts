import {serverEnv} from "@/server/env";
import {tokenSchema} from "@/shared/schemas/common.schema";
import {createServerFn} from "@tanstack/react-start";
import {getContainer} from "@/server/core/container";
import {signCookieValue} from "@/server/core/auth/signed-cookies";


export const getReactivateInactiveAccount = createServerFn({ method: "GET" })
    .validator(tokenSchema)
    .handler(async ({ data: { token } }) => {
        const container = await getContainer();
        const accountService = container.services.account;
        const inactiveAccountService = container.services.inactiveAccount;
        const warningTokenHash = await signCookieValue(token, serverEnv.BETTER_AUTH_SECRET);

        const userId = await inactiveAccountService.findUserIdByTokenHash(warningTokenHash);
        if (!userId) return { success: false };

        await accountService.updateUserLastSeen(container.cacheManager, userId);

        return { success: true };
    });
