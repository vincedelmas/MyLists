import path from "node:path";
import {isIP} from "node:net";
import ipaddr from "ipaddr.js";
import {mkdir} from "node:fs/promises";
import {serverEnv} from "@/server/env";
import {randomBytes} from "node:crypto";
import {lookup} from "node:dns/promises";
import {get as httpsGet} from "node:https";
import type {LookupAddress} from "node:dns";
import {MAX_IMAGE_BYTES} from "@/shared/utils/constants";
import {CoverType} from "@/shared/types/media-common.types";
import {rpcErrors} from "@/shared/schemas/rpc-errors.schema";
import {get as httpGet, type IncomingMessage} from "node:http";


type ResizeOptions = { width?: number; height: number };


const MAX_IMAGE_DIMENSION = 8192;
const MAX_IMAGE_PIXELS = 25_000_000;
const MAX_DYNAMIC_RESIZE_WIDTH = 2560;
const DEFAULT_RESIZE: ResizeOptions = { width: 300, height: 450 };


interface FromUrlOptions {
    defaultName?: string;
    dirSaveName: CoverType;
    resize?: ResizeOptions;
    imageUrl: string | undefined;
}


export const fetchSafeImageBuffer = async (imageUrl: string): Promise<Buffer | null> => {
    let url = new URL(imageUrl);
    const signal = AbortSignal.timeout(3000);

    for (let redirects = 0; redirects <= 5; redirects += 1) {
        signal.throwIfAborted();

        if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
            return null;
        }

        const hostname = url.hostname.replace(/^\[|]$/g, "");
        const family = isIP(hostname);

        const addresses = family
            ? [{ address: hostname, family }]
            : await new Promise<LookupAddress[]>((res, rej) => {
                const abort = () => rej(signal.reason);

                signal.addEventListener("abort", abort, { once: true });

                lookup(hostname, { all: true })
                    .then(res, rej)
                    .finally(() => signal.removeEventListener("abort", abort));
            });

        const checkIpType = addresses.some(({ address }) => {
            const parsed = ipaddr.process(address);
            return parsed.range() !== "unicast" || (parsed.kind() === "ipv6" && !parsed.match(ipaddr.parse("2000::"), 3));
        });

        if (!addresses.length || checkIpType) {
            return null;
        }

        signal.throwIfAborted();
        const address = addresses[0];
        const get = url.protocol === "https:" ? httpsGet : httpGet;

        // Connect to validated IP, preserving original HTTP host and TLS identity.
        // A second DNS lookup here would allow DNS rebinding to bypass address check.
        const response = await new Promise<IncomingMessage>((res, rej) => {
            get({
                signal,
                agent: false,
                family: address.family,
                hostname: address.address,
                path: `${url.pathname}${url.search}`,
                servername: family ? undefined : hostname,
                port: url.port || (url.protocol === "https:" ? 443 : 80),
                headers: { Host: url.host, "Accept-Encoding": "identity" },
            }, res).on("error", rej);
        });

        try {
            if ([301, 302, 303, 307, 308].includes(response.statusCode!)) {
                if (!response.headers.location) return null;
                url = new URL(response.headers.location, url);
                continue;
            }

            if (response.statusCode! < 200 || response.statusCode! >= 300) return null;

            // Images are already compressed. Reject unsolicited HTTP compression to avoid expansion bombs
            if (response.headers["content-encoding"] && response.headers["content-encoding"] !== "identity") return null;

            if (Number(response.headers["content-length"]) > MAX_IMAGE_BYTES) return null;

            let size = 0;
            const chunks: Buffer[] = [];
            for await (const chunk of response) {
                size += chunk.length;
                if (size > MAX_IMAGE_BYTES) return null;
                chunks.push(chunk);
            }

            return Buffer.concat(chunks, size);
        }
        finally {
            response.destroy();
        }
    }

    return null;
};


export const saveImageFromUrl = async ({ imageUrl, dirSaveName, resize = DEFAULT_RESIZE, defaultName = "default.jpg" }: FromUrlOptions) => {
    try {
        if (!imageUrl) return defaultName;

        const buffer = await fetchSafeImageBuffer(imageUrl);
        if (!buffer) return defaultName;

        return await processAndSaveImage({ input: buffer, dirSaveName, resize });
    }
    catch {
        return defaultName;
    }
};


interface SaveUploadedImageOptions {
    file: File;
    resize?: ResizeOptions;
    dirSaveName: CoverType;
}


export const saveUploadedImage = async ({ file, dirSaveName, resize = DEFAULT_RESIZE }: SaveUploadedImageOptions) => {
    if (file.size === 0 || file.size > MAX_IMAGE_BYTES) {
        throw rpcErrors.BAD_REQUEST({ message: "Choose a non-empty image of 10MB or smaller." });
    }

    return processAndSaveImage({ input: file, dirSaveName, resize });
};


interface ProcessAndSaveImageOptions {
    input: Buffer | Blob;
    resize: ResizeOptions;
    dirSaveName: CoverType;
}


const processAndSaveImage = async ({ input, dirSaveName, resize }: ProcessAndSaveImageOptions) => {
    const fileName = `${randomBytes(16).toString("hex")}.webp`;
    const saveLocation = path.resolve(serverEnv.BASE_UPLOADS_LOCATION, dirSaveName);

    await mkdir(saveLocation, { recursive: true });
    const filePath = path.join(saveLocation, fileName);

    try {
        const image = new Bun.Image(input);
        const metadata = await image.metadata();

        if (
            metadata.width <= 0
            || metadata.height <= 0
            || metadata.width > MAX_IMAGE_DIMENSION
            || metadata.height > MAX_IMAGE_DIMENSION
            || metadata.width * metadata.height > MAX_IMAGE_PIXELS
        ) {
            throw new Error("Image dimensions exceed allowed limits");
        }

        const width = resize.width ?? Math.min(
            MAX_DYNAMIC_RESIZE_WIDTH,
            Math.max(1, Math.round((metadata.width / metadata.height) * resize.height)),
        );

        image.resize(width, resize.height);
        await image.webp({ quality: 85 }).write(filePath);
    }
    catch {
        throw rpcErrors.BAD_REQUEST({ message: "This image could not be processed" });
    }

    return fileName;
};
