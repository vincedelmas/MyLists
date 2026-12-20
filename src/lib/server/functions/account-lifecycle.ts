import {serverEnv} from "@/env/server";
import {tokenSchema} from "@/lib/schemas/common.schema";
import {createServerFn} from "@tanstack/react-start";
import {getContainer} from "@/lib/server/core/container";
import {signCookieValue} from "@/lib/server/core/signed-cookies";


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
