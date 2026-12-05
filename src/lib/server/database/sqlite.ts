import type Database from "bun:sqlite";
import type {EmptyRelations} from "drizzle-orm";
import {migrate} from "drizzle-orm/bun-sqlite/migrator";
import type {MigrationConfig} from "drizzle-orm/migrator";
import {drizzle, type SQLiteBunDatabase} from "drizzle-orm/bun-sqlite";


export const createDrizzleClient = (client: Database) => {
    return drizzle({ client });
};


export const getSqliteClient = (client: unknown): Database => {
    const drizzleClient = client as { $client?: Database; session: { client: Database } };
    return drizzleClient.$client ?? drizzleClient.session.client;
};


export const migrateDatabase = (db: SQLiteBunDatabase, config: MigrationConfig = { migrationsFolder: "./drizzle" }) => {
    return migrate<EmptyRelations>(db, config);
};
