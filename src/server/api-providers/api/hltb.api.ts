import {lazy} from "@/server/core/lazy";
import {logger} from "@/server/core/logger";
import {closest} from "@/shared/utils/levenshtein";
import {HltbApiResponse, HltbGameEntry} from "@/shared/types/provider.types";
import {ApiClientConfig, createApiHttpClient} from "@/server/api-providers/api/http.base";


type HltbApiConfig = ApiClientConfig & {
    baseUrl: string;
    userAgent: string;
};

type HltbAuthData = {
    token: string;
    hpKey: string;
    hpVal: string;
};


const createConfig = (): HltbApiConfig => {
    const baseUrl = "https://howlongtobeat.com/";
    return {
        baseUrl,
        consumeKey: "hltb-API",
        userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
        throttleOptions: [{
            points: 4,
            duration: 1,
            keyPrefix: "hltbAPI",
        }],
    };
};


const createHltbApi = () => {
    const config = createConfig();
    const http = createApiHttpClient(config);

    let searchUrl: string | undefined;

    async function sendWebRequest(gameName: string) {
        try {
            return await search(gameName);
        }
        catch (err) {
            logger.warn({ err, gameName }, "HLTB first request failed, refreshing search URL");
            searchUrl = undefined;
            return search(gameName);
        }
    }

    async function search(gameName: string) {
        const headers: Record<string, string> = {
            "accept": "*/*",
            "Origin": config.baseUrl,
            "Referer": config.baseUrl,
            "User-Agent": config.userAgent,
            "content-type": "application/json",
        };

        const currentSearchUrl = await getSearchUrl();
        const authData = await getAuthToken(currentSearchUrl);

        if (authData) {
            headers["x-hp-key"] = authData.hpKey;
            headers["x-hp-val"] = authData.hpVal;
            headers["x-auth-token"] = authData.token;
        }

        const payload = createPayload(gameName, authData);
        const response = await http.call(currentSearchUrl, "post", {
            headers,
            body: JSON.stringify(payload),
        });

        return response.text();
    }

    async function getSearchUrl() {
        if (searchUrl) return searchUrl;

        const headers = {
            "referer": config.baseUrl,
            "User-Agent": config.userAgent,
        };
        const response = await http.call(config.baseUrl, "get", { headers });
        const html = await response.text();
        const scriptUrls = Array.from(html.matchAll(/<script[^>]+src=["']([^"']+)["'][^>]*>/gi))
            .map((match) => match[1])
            .filter((url) => url.includes("/_next/static/chunks/"));

        for (const scriptUrl of scriptUrls) {
            const scriptResponse = await http.call(new URL(scriptUrl, config.baseUrl).toString(), "get", { headers });
            const script = await scriptResponse.text();
            const endpoint = script.match(
                /fetch\s*\(\s*["'](\/api\/[a-zA-Z0-9_/]+)[^"']*["']\s*,\s*\{[^}]*method:\s*["']POST["'][^}]*\}/i,
            )?.[1];

            if (endpoint) {
                searchUrl = new URL(endpoint, config.baseUrl).toString();
                return searchUrl;
            }
        }

        throw new Error("Could not discover the HLTB search URL");
    }

    async function getAuthToken(currentSearchUrl: string) {
        const headers = {
            "referer": config.baseUrl,
            "User-Agent": config.userAgent,
        };

        try {
            const response = await http.call(`${currentSearchUrl}/init?t=${Date.now()}`, "get", { headers });
            const data = await response.json();
            const token = data?.token ?? data?.data?.token;
            const hpKey = data?.hpKey ?? data?.data?.hpKey;
            const hpVal = data?.hpVal ?? data?.data?.hpVal;
            return {
                token: String(token),
                hpKey: String(hpKey),
                hpVal: String(hpVal),
            };
        }
        catch (err) {
            logger.error({ err }, "Error fetching HLTB auth token");
        }
    }

    return {
        async search(gameName: string) {
            const defaultEntry: HltbGameEntry = {
                name: gameName,
                mainStory: null,
                mainExtra: null,
                completionist: null,
            };

            try {
                const htmlResult = await sendWebRequest(gameName);
                if (!htmlResult) return defaultEntry;

                const gamesList = parseGameResults(htmlResult);
                if (gamesList.length === 0) return defaultEntry;

                const closestGameName = closest(gameName, gamesList.map((g) => g.name));
                const game = gamesList.find((g) => g.name === closestGameName);

                return game || defaultEntry;
            }
            catch (err) {
                logger.error({ err, gameName }, "Error when searching HLTB game");
                return defaultEntry;
            }
        },
    };
};


function parseGameResults(htmlResult: string) {
    try {
        const response: HltbApiResponse = JSON.parse(htmlResult);
        return response.data
            .filter((game) => game.game_name)
            .map((game) => ({
                name: game.game_name!,
                mainStory: game.comp_main ? (game.comp_main / 3600).toFixed(2) : undefined,
                mainExtra: game.comp_plus ? (game.comp_plus / 3600).toFixed(2) : undefined,
                completionist: game.comp_100 ? (game.comp_100 / 3600).toFixed(2) : undefined,
            } as HltbGameEntry));
    }
    catch (err) {
        logger.error({ err }, "Error parsing HLTB game results");
        return [];
    }
}

function createPayload(gameName: string, authData?: HltbAuthData) {
    const payload: Record<string, any> = {
        size: 10,
        searchPage: 1,
        searchType: "games",
        searchTerms: gameName.split(" "),
        searchOptions: {
            games: {
                userId: 0,
                platform: "",
                rangeCategory: "main",
                sortCategory: "popular",
                rangeTime: { min: 0, max: 0 },
                rangeYear: { max: "", min: "" },
                gameplay: {
                    flow: "",
                    genre: "",
                    difficulty: "",
                    perspective: "",
                },
            },
            sort: 0,
            filter: "",
            randomizer: 0,
            lists: { sortCategory: "follows" },
            users: { sortCategory: "postcount" },
        },
        useCache: true,
    };

    if (authData?.hpKey && authData.hpVal) {
        payload[authData.hpKey] = authData.hpVal;
    }

    return payload;
}


export const getHltbApi = lazy(createHltbApi);


export type HltbApi = ReturnType<typeof createHltbApi>;
