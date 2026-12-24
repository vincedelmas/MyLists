import {UseFormReturn} from "react-hook-form";
import {isRpcError} from "@/client/rpc/errors";
import {usernameSchema} from "@/shared/schemas/common.schema";
import {passwordSettingsSchema} from "@/shared/schemas/user-settings.schema";
import {DEFAULT_ERROR_MESSAGE, DEFAULT_NOT_FOUND_MESSAGE} from "@/shared/utils/constants";


export const EMAIL_FIELD_RULES = {
    validate: (value: string) => {
        const trimmed = value.trim();
        if (!trimmed) return "Email is required.";
        return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed) || "Invalid email address.";
    },
};

export const PASSWORD_FIELD_RULES = {
    validate: (value: string) => {
        const result = passwordSettingsSchema.shape.newPassword.safeParse(value);
        return result.success ? true : (result.error.issues[0]?.message ?? "Invalid password.");
    },
};

export const USERNAME_FIELD_RULES = {
    validate: (value: string) => {
        const result = usernameSchema.safeParse(value);
        return result.success ? true : (result.error.issues[0]?.message ?? "Invalid username.");
    },
};


export const handleServerFormErrors = (form: UseFormReturn<any>, error: Error) => {
    if (isRpcError(error, "VALIDATION_ERROR")) {
        form.setError(error.data.field, { message: error.message });
        return;
    }

    if (isRpcError(error, "NOT_FOUND")) {
        form.setError("root", { message: DEFAULT_NOT_FOUND_MESSAGE });
        return;
    }

    form.setError("root", { message: error.message || DEFAULT_ERROR_MESSAGE });
};
