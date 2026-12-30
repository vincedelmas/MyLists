const BRAND = "MyLists";
const PREVIEW_PADDING_CHAR = "\u00A0\u200C\u200B\u200D\u200E\u200F\uFEFF";


const esc = Bun.escapeHTML;


interface BaseEmailOptions {
    to: string;
    link: string;
    subject: string;
    username: string;
}

export type EmailOptions = BaseEmailOptions & (
    | { template: "register" | "resetPassword" }
    | { template: "changeEmail"; newEmail: string }
    | { template: "inactiveAccountDeletion"; deletionDate: string }
);

type ContentBlock = string | { html: string; text: string };

interface LayoutSpec {
    link: string;
    title: string;
    action: string;
    footer: string;
    preview: string;
    username: string;
    body: ContentBlock[];
    notice: ContentBlock;
}


const toText = (block: ContentBlock) => (typeof block === "string" ? block : block.text);
const toHtml = (block: ContentBlock) => (typeof block === "string" ? esc(block) : block.html);
const paragraph = (innerHtml: string) => `<p style="font-size:15px;line-height:24px;color:#444444;margin:0 0 16px">${innerHtml}</p>`;


const renderLayout = ({ preview, title, username, body, link, action, notice, footer }: LayoutSpec) => {
    const safeLink = esc(link);
    const previewSpacer = PREVIEW_PADDING_CHAR.repeat(Math.max(0, 150 - preview.length));

    const year = new Date().getFullYear();
    const bodyHtml = body.map((block) => paragraph(toHtml(block))).join("");

    const html = [
        `<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">`,
        `<html dir="ltr" lang="en">`,
        `<head><meta content="text/html; charset=UTF-8" http-equiv="Content-Type"/><meta name="x-apple-disable-message-reformatting"/></head>`,
        `<body style="background-color:#f6f6f6;margin:0;padding:0">`,
        `<div style="display:none;overflow:hidden;line-height:1px;opacity:0;max-height:0;max-width:0">${esc(preview)}<div>${previewSpacer}</div></div>`,
        `<table border="0" width="100%" cellpadding="0" cellspacing="0" role="presentation" align="center"><tbody><tr>`,
        `<td style="margin:0;padding:32px 12px;background-color:#f6f6f6;font-family:Arial, Helvetica, sans-serif;color:#333333">`,
        `<table align="center" width="100%" border="0" cellpadding="0" cellspacing="0" role="presentation" style="max-width:560px;width:100%;margin:0 auto;overflow:hidden;border-radius:6px;background-color:#ffffff;border:1px solid #e5e5e5"><tbody><tr style="width:100%"><td>`,
        `<table align="center" width="100%" border="0" cellpadding="0" cellspacing="0" role="presentation" style="padding:24px 24px 20px;border-bottom:1px solid #eeeeee"><tbody><tr><td>`,
        `<p style="font-size:18px;line-height:24px;margin:0;color:#08754e;font-weight:600">${BRAND}</p>`,
        `</td></tr></tbody></table>`,
        `<table align="center" width="100%" border="0" cellpadding="0" cellspacing="0" role="presentation" style="padding:24px"><tbody><tr><td>`,
        `<h1 style="font-weight:600;color:#222222;font-size:22px;margin:0 0 24px;line-height:30px;font-family:Arial, Helvetica, sans-serif">${esc(title)}</h1>`,
        paragraph(`Hello ${esc(username)},`),
        bodyHtml,
        `<table align="center" width="100%" border="0" cellpadding="0" cellspacing="0" role="presentation" style="margin:24px 0"><tbody><tr><td>`,
        `<a href="${safeLink}" style="line-height:20px;text-decoration:none;display:inline-block;max-width:100%;mso-padding-alt:0px;font-weight:600;color:#ffffff;font-size:14px;text-align:center;border-radius:4px;padding:12px 20px;background-color:#08754e" target="_blank"><span><!--[if mso]><i style="mso-font-width:500%;mso-text-raise:18" hidden>&#8202;&#8202;</i><![endif]--></span><span style="max-width:100%;display:inline-block;line-height:120%;mso-padding-alt:0px;mso-text-raise:9px">${esc(action)}</span><span><!--[if mso]><i style="mso-font-width:500%" hidden>&#8202;&#8202;&#8203;</i><![endif]--></span></a>`,
        `</td></tr></tbody></table>`,
        `<table align="center" width="100%" border="0" cellpadding="0" cellspacing="0" role="presentation" style="background-color:#f6f6f6;border-radius:4px;padding:12px 14px"><tbody><tr><td>`,
        `<p style="font-size:13px;line-height:20px;margin:0;color:#555555">${toHtml(notice)}</p>`,
        `</td></tr></tbody></table>`,
        `<p style="font-size:13px;line-height:21px;margin:24px 0 0;color:#666666">${esc(footer)}</p>`,
        `<hr style="width:100%;border:none;border-top:1px solid #eeeeee;margin:24px 0 20px"/>`,
        `<p style="font-size:12px;line-height:18px;margin:0 0 8px;color:#666666">Button not working? Copy this link into your browser:</p>`,
        `<a href="${safeLink}" style="color:#08754e;display:block;font-size:12px;line-height:20px;word-break:break-all;overflow-wrap:anywhere;text-decoration:underline" target="_blank">${safeLink}</a>`,
        `</td></tr></tbody></table>`,
        `</td></tr></tbody></table>`,
        `<table align="center" width="100%" border="0" cellpadding="0" cellspacing="0" role="presentation" style="max-width:560px;width:100%;margin:0 auto"><tbody><tr style="width:100%"><td>`,
        `<p style="font-size:12px;line-height:20px;margin:20px 0 0;color:#666666;text-align:center">&copy; ${year} ${BRAND}</p>`,
        `</td></tr></tbody></table>`,
        `</td></tr></tbody></table></body></html>`,
    ].join("");

    const text = [
        `${BRAND} — ${title}`, "",
        `Hello ${username},`, "",
        ...body.flatMap((block) => [toText(block), ""]),
        `${action}: ${link}`, "",
        toText(notice), "",
        footer, "",
        `© ${year} ${BRAND}`,
    ].join("\n");

    return { html, text };
};


export const renderEmail = (options: EmailOptions) => {
    switch (options.template) {
        case "register":
            return renderLayout({
                link: options.link,
                username: options.username,
                action: "Verify email address",
                title: "Verify your email address",
                preview: `Verify your email address for ${BRAND}.`,
                notice: "This verification link expires in 1 hour.",
                footer: "If you didn't request this email, you can safely ignore it.",
                body: [`Please use the button below to verify your email address for ${BRAND}.`],
            });

        case "resetPassword":
            return renderLayout({
                link: options.link,
                username: options.username,
                action: "Reset password",
                title: "Reset your password",
                notice: "This password reset link expires in 1 hour.",
                preview: `Reset your ${BRAND} password. This link expires in 1 hour.`,
                footer: "If you didn't request a password reset, ignore this email. Your password will stay the same.",
                body: [`We received a request to reset the password for your ${BRAND} account. Use the button below to choose a new one.`],
            });

        case "changeEmail":
            return renderLayout({
                link: options.link,
                username: options.username,
                action: "Approve email change",
                title: "Confirm your email change",
                preview: `Approve the change to your ${BRAND} email address.`,
                notice: "This approval link expires in 1 hour. Your address stays the same until both steps are complete.",
                footer: "If you didn't request this change, ignore this email. Your current address will remain on your account.",
                body: [
                    {
                        text: `We received a request to change the email address for your ${BRAND} account to:\n${options.newEmail}`,
                        html: `We received a request to change the email address for your ${BRAND} account to:<br/><strong style="overflow-wrap:anywhere;word-break:break-all">${esc(options.newEmail)}</strong>`,
                    },
                    "First, approve the change below. Then, follow the verification link we send to your new inbox.",
                ],
            });

        case "inactiveAccountDeletion":
            return renderLayout({
                link: options.link,
                action: "Keep my account",
                title: "Keep your account",
                username: options.username,
                preview: `Keep your ${BRAND} account before ${options.deletionDate}.`,
                footer: `You can also keep your account by logging in before ${options.deletionDate}. If you no longer want it, no action is required.`,
                body: [
                    `It's been almost 2 years since you last used your ${BRAND} account.`,
                    "If you want to keep your account and lists, use the button below to cancel the scheduled deletion.",
                ],
                notice: {
                    text: `Your account is scheduled for deletion on ${options.deletionDate}.`,
                    html: `Your account is scheduled for deletion on <strong>${esc(options.deletionDate)}</strong>.`,
                },
            });
    }
};
