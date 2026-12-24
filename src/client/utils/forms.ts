import {UseFormReturn} from "react-hook-form";
import {InputValidationError, RpcNotFoundError, RpcValidationError} from "@/shared/schemas/rpc-errors.schema";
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
    if (error instanceof RpcValidationError) {
        form.setError(error.data.field, { message: error.message });
        return;
    }

    if (error instanceof InputValidationError) {
        let appliedFieldError = false;
        for (const [field, messages] of Object.entries(error.data.fieldErrors)) {
            if (messages?.[0]) {
                form.setError(field, { message: messages[0] });
                appliedFieldError = true;
            }
        }
        if (!appliedFieldError) {
            form.setError("root", { message: error.data.formErrors[0] || error.message || DEFAULT_ERROR_MESSAGE });
        }
        return;
    }

    if (error instanceof RpcNotFoundError) {
        form.setError("root", { message: DEFAULT_NOT_FOUND_MESSAGE });
        return;
    }

    form.setError("root", { message: error.message || DEFAULT_ERROR_MESSAGE });
};
