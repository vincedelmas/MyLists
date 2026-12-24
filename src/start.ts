import {createStart} from "@tanstack/react-start";
import {csrfMiddleware} from "@/server/middlewares/csrf";
import {funcErrorMiddleware, reqErrorMiddleware} from "@/server/middlewares/global-error";
import {formattedErrorAdapter, inactiveMediaTypeErrorAdapter, unauthorizedErrorAdapter, validationErrorAdapter} from "@/shared/utils/error-classes";


export const startInstance = createStart(() => {
    return {
        defaultSsr: false,
        requestMiddleware: [csrfMiddleware, reqErrorMiddleware],
        functionMiddleware: [funcErrorMiddleware],
        serializationAdapters: [
            formattedErrorAdapter,
            validationErrorAdapter,
            unauthorizedErrorAdapter,
            inactiveMediaTypeErrorAdapter,
        ],
    }
});
