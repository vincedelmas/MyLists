import * as z from "zod";
import {getSafeRedirectPath} from "@/lib/utils/redirects";
import {emailFieldSchema, passwordFieldSchema, usernameSchema} from "@/lib/schemas/common.schema";


export type Login = z.infer<typeof loginSchema>;
export type Register = z.infer<typeof registerSchema>;
export type ForgotPassword = z.infer<typeof forgotPasswordSchema>;


export const tokenSchema = z.object({
    token: z.string().min(1),
});

export const authRedirectSearchSchema = z.object({
    message: z.string().optional().catch(undefined),
    step: z.enum(["verify"]).optional().catch(undefined),
    usernameNotice: z.literal("check").optional().catch(undefined),
    error: z.string().trim().min(1).max(100).optional().catch(undefined),
    authExpired: z.preprocess((val) => (val === true || val === "true") ? true : undefined, z.literal(true).optional()),
    redirect: z.preprocess((val?: unknown) => getSafeRedirectPath(val, "http://mylists.local"), z.string().optional()),
});

export const resetPasswordSchema = z.object({
    newPassword: passwordFieldSchema,
    confirmPassword: z.string().min(1, "The password confirmation is required."),
}).refine((data) => data.newPassword === data.confirmPassword, {
    error: "The passwords do not match.",
    path: ["confirmPassword"],
});

export const loginSchema = z.object({
    email: emailFieldSchema,
    password: z.string().min(1, "Password is required."),
});

export const forgotPasswordSchema = z.object({
    email: emailFieldSchema,
});

export const registerSchema = z.object({
    username: usernameSchema,
    email: emailFieldSchema,
    password: passwordFieldSchema,
    confirmPassword: z.string().min(1, "The password confirmation is required."),
}).refine((data) => data.password === data.confirmPassword, {
    error: "The passwords do not match.",
    path: ["confirmPassword"],
});
