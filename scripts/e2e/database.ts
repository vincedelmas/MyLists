import {join} from "node:path";
import Database from "bun:sqlite";
import {movies, password, users} from "./data";
import {hashPassword} from "better-auth/crypto";
import {MediaType, Status} from "@/lib/utils/enums";
import * as schema from "@/lib/server/database/schema";
import {getMediaDefinition} from "@/lib/media-definitions/definition.registry";
import {createDrizzleClient, migrateDatabase} from "@/lib/server/database/sqlite";
import {getServerMediaDefinition} from "@/lib/media-definitions/definition.registry.server";


// This script can reset data only in test runner temp dir
if (!process.env.MYLISTS_E2E_DIR) {
    throw new Error("Start browser tests with bun run test:e2e.");
}


const sqlite = new Database(join(process.env.MYLISTS_E2E_DIR, "site.db"));

sqlite.run("PRAGMA journal_mode = WAL");
sqlite.run("PRAGMA busy_timeout = 10000");

const db = createDrizzleClient(sqlite);
migrateDatabase(db, { migrationsFolder: "./drizzle" });

sqlite.run("PRAGMA foreign_keys = ON");


const now = new Date();
const hashedPassword = await hashPassword(password);

db.transaction(() => {
    db.delete(schema.user).run();

    // Clear titles and their attached details between tests.
    for (const mediaType of Object.values(MediaType)) {
        const { tables } = getServerMediaDefinition(mediaType).repository;
        db.delete(tables.mediaTable).run();
    }

    for (const user of Object.values(users)) {
        db.insert(schema.user)
            .values({
                ...user,
                emailVerified: true,
                showOnboarding: false,
                showUpdateModal: false,
                createdAt: now.toISOString(),
                updatedAt: now.toISOString(),
            }).run();

        db.insert(schema.account)
            .values({
                createdAt: now,
                updatedAt: now,
                userId: user.id,
                providerId: "credential",
                password: hashedPassword,
                accountId: String(user.id),
            }).run();

        for (const mediaType of Object.values(MediaType)) {
            const statuses = getMediaDefinition(mediaType).statuses;
            const seededList = mediaType === MediaType.MOVIES && (user.id === users.owner.id || user.id === users.restricted.id);

            db.insert(schema.userMediaSettings)
                .values({
                    mediaType,
                    userId: user.id,
                    totalEntries: seededList ? 1 : 0,
                    active: mediaType === MediaType.MOVIES || mediaType === MediaType.SERIES,
                    statusCounts: Object.fromEntries(statuses.map(status => [
                        status, seededList && status === Status.PLANNED ? 1 : 0,
                    ])) as Record<Status, number>,
                }).run();
        }
    }

    db.insert(schema.followers)
        .values({
            status: "accepted",
            followedId: users.owner.id,
            followerId: users.follower.id,
        }).run();

    db.insert(schema.movies)
        .values(Object.values(movies).map(movie => ({
            ...movie,
            duration: 100,
            apiId: movie.id,
            lockStatus: true,
            releaseDate: "2020-01-01",
            imageCover: "default.jpg",
        }))).run();

    db.insert(schema.moviesList)
        .values([users.owner, users.restricted].map(user => ({
            userId: user.id,
            mediaId: movies.private.id,
            status: Status.PLANNED,
        }))).run();
});


sqlite.close();
