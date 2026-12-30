import {serverEnv} from "@/server/env";
import nodemailer, {type Transporter} from "nodemailer";
import {type EmailOptions, renderEmail} from "@/server/core/mail/email-templates";


let transporter: Transporter | undefined;


const getTransporter = () => {
    if (!serverEnv.ADMIN_MAIL_USERNAME || !serverEnv.ADMIN_MAIL_PASSWORD) {
        throw new Error("Email delivery is unavailable because admin mail creds are not configured.");
    }

    return (transporter ??= nodemailer.createTransport({
        pool: true,
        service: "gmail",
        maxMessages: 100,
        maxConnections: 1,
        auth: {
            user: serverEnv.ADMIN_MAIL_USERNAME,
            pass: serverEnv.ADMIN_MAIL_PASSWORD,
        },
    }));
};


export const sendEmail = async (options: EmailOptions) => {
    const mailTransporter = getTransporter();
    const { html, text } = renderEmail(options);

    await mailTransporter.sendMail({
        html,
        text,
        to: options.to,
        subject: options.subject,
        from: serverEnv.ADMIN_MAIL_USERNAME,
    });
};
