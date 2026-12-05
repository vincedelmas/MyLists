import {AchievementCategory, Status} from "@/lib/utils/enums";
import {getDbClient} from "@/lib/server/database/async-storage";
import {movies, moviesActors, moviesList} from "@/lib/server/database/schema";
import {and, asc, count, desc, eq, gt, isNotNull, ne, sql} from "drizzle-orm";
import {MovieServerDefinition} from "@/lib/media-definitions/movies/movies.definition.server";
import {createAchievementQueries, memoizeEvaluation, pickTopPerUser} from "@/lib/server/domain/media/base/achievements-queries";
import {AchievementCalculation, AchievementEvaluationScope, defineAchievementCatalog} from "@/lib/server/domain/achievements/achievement-catalog";


const MOVIE_STATS_MEMO_KEY = Symbol("movieCompletedStats");
const MOVIE_TARGET_META_MEMO_KEY = Symbol("movieTargetMeta");


export const createMoviesAchievementCatalog = (definition: MovieServerDefinition) => {
    const { identity, repository } = definition;
    const queries = createAchievementQueries(repository);

    const getTargetMovieMeta = (scope?: AchievementEvaluationScope) => {
        if (scope?.mediaId === undefined) return null;
        return memoizeEvaluation(scope, MOVIE_TARGET_META_MEMO_KEY, () => {
            return getDbClient()
                .select({
                    directorName: movies.directorName,
                    compositorName: movies.compositorName,
                    collectionId: movies.collectionId,
                })
                .from(movies)
                .where(eq(movies.id, scope.mediaId!))
                .get() ?? null;
        });
    };

    const getCompletedStats = (userId?: number, scope?: AchievementEvaluationScope) => {
        return memoizeEvaluation(scope, MOVIE_STATS_MEMO_KEY, () => {
            const target = userId !== undefined ? getTargetMovieMeta(scope) : null;
            const directorMatchExpr = target?.directorName
                ? sql<number>`COALESCE(SUM(CASE WHEN ${movies.directorName} = ${target.directorName} THEN 1 ELSE 0 END), 0)`
                : sql<number>`0`;
            const composerMatchExpr = target?.compositorName
                ? sql<number>`COALESCE(SUM(CASE WHEN ${movies.compositorName} = ${target.compositorName} THEN 1 ELSE 0 END), 0)`
                : sql<number>`0`;
            const collectionMatchExpr = target?.collectionId != null
                ? sql<number>`COALESCE(SUM(CASE WHEN ${movies.collectionId} = ${target.collectionId} THEN 1 ELSE 0 END), 0)`
                : sql<number>`0`;

            return getDbClient()
                .select({
                    userId: moviesList.userId,
                    completed: count(moviesList.mediaId),
                    longCount: sql<number>`COALESCE(SUM(CASE WHEN ${movies.duration} >= 150 THEN 1 ELSE 0 END), 0)`,
                    shortCount: sql<number>`COALESCE(SUM(CASE WHEN ${movies.duration} > 0 AND ${movies.duration} <= 89 THEN 1 ELSE 0 END), 0)`,
                    classicCount: sql<number>`COALESCE(SUM(CASE WHEN ${movies.releaseDate} GLOB '[12][0-9][0-9][0-9]*' AND ${movies.releaseDate} < '1975' THEN 1 ELSE 0 END), 0)`,
                    indieCount: sql<number>`COALESCE(SUM(CASE WHEN ${movies.voteCount} > 0 AND ${movies.voteCount} <= 500 THEN 1 ELSE 0 END), 0)`,
                    languageCount: sql<number>`COUNT(DISTINCT NULLIF(${movies.originalLanguage}, ''))`,
                    targetDirectorCount: directorMatchExpr,
                    targetComposerCount: composerMatchExpr,
                    targetCollectionCount: collectionMatchExpr,
                })
                .from(moviesList)
                .innerJoin(movies, eq(moviesList.mediaId, movies.id))
                .where(and(eq(moviesList.status, Status.COMPLETED), queries.userFilter(userId)))
                .groupBy(moviesList.userId)
                .all();
        });
    };

    const pickStat = (field: "completed" | "longCount" | "shortCount" | "classicCount" | "indieCount" | "languageCount"): AchievementCalculation =>
        (userId, scope) => getCompletedStats(userId, scope).map((row) => ({ userId: row.userId, value: row[field] }));

    const completedMovies = pickStat("completed");

    const director: AchievementCalculation = (userId, scope) => {
        if (userId !== undefined && scope?.mediaId !== undefined) {
            const target = getTargetMovieMeta(scope);
            if (!target?.directorName) return [{ userId, value: 0, monotonic: true }];

            const row = getCompletedStats(userId, scope)[0];
            return [{ userId, value: row?.targetDirectorCount ?? 0, label: target.directorName, monotonic: true }];
        }

        const countCol = count(moviesList.mediaId);
        const base = getDbClient()
            .select({
                userId: moviesList.userId,
                label: movies.directorName,
                count: countCol,
            })
            .from(moviesList)
            .innerJoin(movies, eq(moviesList.mediaId, movies.id))
            .where(and(
                eq(moviesList.status, Status.COMPLETED),
                isNotNull(movies.directorName),
                ne(movies.directorName, ""),
                queries.userFilter(userId, scope),
            ))
            .groupBy(moviesList.userId, movies.directorName);

        if (userId !== undefined) {
            const top = base.orderBy(desc(countCol), asc(movies.directorName)).limit(1).get();
            return top ? [{ userId: top.userId, value: top.count, label: top.label }] : [];
        }

        return pickTopPerUser(base.all());
    };

    const actor: AchievementCalculation = (userId, scope) => {
        if (userId !== undefined && scope?.mediaId !== undefined) {
            const top = getDbClient().get<{ userId: number; label: string; value: number }>(sql`
                SELECT ml.user_id AS userId, ma.name AS label, COUNT(ml.media_id) AS value
                FROM movies_actors target_ma
                CROSS JOIN movies_actors ma ON ma.name = target_ma.name
                CROSS JOIN movies_list ml ON ml.media_id = ma.media_id
                    AND ml.user_id = ${userId}
                    AND ml.status = ${Status.COMPLETED}
                WHERE target_ma.media_id = ${scope.mediaId}
                GROUP BY ml.user_id, ma.name
                ORDER BY value DESC, ma.name ASC
                LIMIT 1
            `);

            return top ? [{ ...top, monotonic: true }] : [{ userId, value: 0, monotonic: true }];
        }

        const countCol = count(moviesList.mediaId);
        const base = getDbClient()
            .select({
                userId: moviesList.userId,
                label: moviesActors.name,
                count: countCol,
            })
            .from(moviesList)
            .innerJoin(moviesActors, eq(moviesList.mediaId, moviesActors.mediaId))
            .where(and(eq(moviesList.status, Status.COMPLETED), queries.userFilter(userId, scope)))
            .groupBy(moviesList.userId, moviesActors.name);

        if (userId !== undefined) {
            const top = base.orderBy(desc(countCol), asc(moviesActors.name)).limit(1).get();
            return top ? [{ userId: top.userId, value: top.count, label: top.label }] : [];
        }

        return pickTopPerUser(base.all());
    };

    const composer: AchievementCalculation = (userId, scope) => {
        if (userId !== undefined && scope?.mediaId !== undefined) {
            const target = getTargetMovieMeta(scope);
            if (!target?.compositorName) return [{ userId, value: 0, monotonic: true }];

            const row = getCompletedStats(userId, scope)[0];
            return [{ userId, value: row?.targetComposerCount ?? 0, label: target.compositorName, monotonic: true }];
        }

        const countCol = count(moviesList.mediaId);
        const base = getDbClient()
            .select({
                userId: moviesList.userId,
                label: movies.compositorName,
                count: countCol,
            })
            .from(moviesList)
            .innerJoin(movies, eq(moviesList.mediaId, movies.id))
            .where(and(
                eq(moviesList.status, Status.COMPLETED),
                isNotNull(movies.compositorName),
                ne(movies.compositorName, ""),
                queries.userFilter(userId, scope),
            ))
            .groupBy(moviesList.userId, movies.compositorName);

        if (userId !== undefined) {
            const top = base.orderBy(desc(countCol), asc(movies.compositorName)).limit(1).get();
            return top ? [{ userId: top.userId, value: top.count, label: top.label }] : [];
        }

        return pickTopPerUser(base.all());
    };

    const franchises: AchievementCalculation = (userId, scope) => {
        if (userId !== undefined && scope?.mediaId !== undefined) {
            const target = getTargetMovieMeta(scope);
            if (target?.collectionId == null) {
                return [{ userId, value: 0, monotonic: true }];
            }
            const stats = getCompletedStats(userId, scope)[0];
            if ((stats?.targetCollectionCount ?? 0) < 3) {
                return [{ userId, value: 0, monotonic: true }];
            }
        }

        const completedFranchises = getDbClient()
            .select({
                userId: moviesList.userId,
                collectionId: movies.collectionId,
            })
            .from(moviesList)
            .innerJoin(movies, eq(moviesList.mediaId, movies.id))
            .where(and(
                eq(moviesList.status, Status.COMPLETED),
                isNotNull(movies.collectionId),
                queries.userFilter(userId, scope),
            ))
            .groupBy(moviesList.userId, movies.collectionId)
            .having(sql`COUNT(${moviesList.mediaId}) >= 3`)
            .as("completed_franchises");

        return getDbClient()
            .select({
                userId: completedFranchises.userId,
                value: count(completedFranchises.collectionId),
            })
            .from(completedFranchises)
            .groupBy(completedFranchises.userId)
            .all();
    };

    const rewatches: AchievementCalculation = (userId, scope) => {
        return getDbClient()
            .select({
                userId: moviesList.userId,
                value: sql<number>`COALESCE(SUM(${moviesList.redo}), 0)`,
            })
            .from(moviesList)
            .where(and(gt(moviesList.redo, 0), queries.userFilter(userId, scope)))
            .groupBy(moviesList.userId)
            .all();
    };

    return defineAchievementCatalog({
        category: AchievementCategory.MOVIES,
        mediaType: identity.mediaType,
        entries: {
            movies_first: {
                name: "First Feature",
                description: "Complete your very first movie. Lights down, phone off.",
                icon: "film-projector",
                shape: "circle",
                pattern: "rings",
                target: 1,
                triggers: ["completed"],
                calculate: completedMovies,
            },
            movies_10: {
                name: "Matinee Regular",
                description: "Complete 10 movies. Your watchlist is finally making real progress.",
                icon: "ticket",
                shape: "circle",
                pattern: "rings",
                target: 10,
                triggers: ["completed"],
                calculate: completedMovies,
            },
            movies_50: {
                name: "Regular Ticket Holder",
                description: "Complete 50 movies. Your local cinema misses your popcorn budget.",
                icon: "popcorn",
                shape: "circle",
                pattern: "rays",
                target: 50,
                triggers: ["completed"],
                calculate: completedMovies,
            },
            movies_250: {
                name: "Cinephile Marathoner",
                description: "Complete 250 movies, because real life has too few explosions and car chases.",
                icon: "film-strip",
                shape: "octagon",
                pattern: "rays",
                target: 250,
                triggers: ["completed"],
                calculate: completedMovies,
            },
            movies_750: {
                name: "Living Film Archive",
                description: "Complete 750 movies. At this point, Letterboxd asks you for advice.",
                icon: "crown",
                shape: "shield",
                pattern: "rays",
                target: 750,
                triggers: ["completed"],
                calculate: completedMovies,
            },
            movies_director_8: {
                name: "Director Devotee",
                description: "Complete 8 movies from the same director. You're practically their biographer.",
                icon: "clapperboard",
                shape: "hex",
                pattern: "rays",
                target: 8,
                triggers: ["completed"],
                calculate: director,
            },
            movies_actor_12: {
                name: "Typecast Connoisseur",
                description: "Complete 12 movies with the same actor, watching them save the world all over again.",
                icon: "masks",
                shape: "hex",
                pattern: "dots",
                target: 12,
                triggers: ["completed"],
                calculate: actor,
            },
            movies_composer_6: {
                name: "Soundtrack Aficionado",
                description: "Complete 6 movies scored by the same composer. You could hum the theme in your sleep.",
                icon: "musical-notes",
                shape: "hex",
                pattern: "rings",
                target: 6,
                triggers: ["completed"],
                calculate: composer,
            },
            movies_franchises_3: {
                name: "Franchise Finisher",
                description: "Complete at least 3 movies from the same franchise across 3 different film series.",
                icon: "stack",
                shape: "octagon",
                pattern: "dots",
                target: 3,
                triggers: ["completed"],
                calculate: franchises,
            },
            movies_languages_6: {
                name: "World Tour",
                description: "Complete movies in 6 different original languages. Subtitles are no match for you.",
                icon: "globe",
                shape: "hex",
                pattern: "rings",
                target: 6,
                triggers: ["completed"],
                calculate: pickStat("languageCount"),
            },
            movies_long_12: {
                name: "Epic Endurance",
                description: "Complete 12 movies of 2h30 or longer. You've trained for the cinematic marathon.",
                icon: "hourglass",
                shape: "octagon",
                pattern: "rings",
                target: 12,
                triggers: ["completed"],
                calculate: pickStat("longCount"),
            },
            movies_short_15: {
                name: "Short Attention Span",
                description: "Complete 15 movies under 1h30, because nobody always has time for three-hour epics.",
                icon: "stopwatch",
                shape: "circle",
                pattern: "rings",
                target: 15,
                triggers: ["completed"],
                calculate: pickStat("shortCount"),
            },
            movies_indie_10: {
                name: "Indie Hunter",
                description: "Complete 10 under-the-radar movies with 500 or fewer TMDB votes.",
                icon: "binoculars",
                shape: "hex",
                pattern: "dots",
                target: 10,
                triggers: ["completed"],
                calculate: pickStat("indieCount"),
            },
            movies_genres_10: {
                name: "Genre Hopper",
                description: "Complete movies across 10 different genres. No comfort zone can hold you.",
                icon: "palette",
                shape: "hex",
                pattern: "dots",
                target: 10,
                triggers: ["completed"],
                calculate: queries.countDistinctGenres(),
            },
            movies_rewatch_5: {
                name: "Again, From the Top",
                description: "Log 5 movie rewatches. Some films only get better the second time around.",
                icon: "cycle",
                shape: "circle",
                pattern: "rings",
                target: 5,
                triggers: ["redo"],
                calculate: rewatches,
            },
            movies_classic_10: {
                name: "Silver Screen Classic",
                description: "Complete 10 movies released before 1975. Respecting the golden era.",
                icon: "film-strip",
                shape: "octagon",
                pattern: "rays",
                target: 10,
                triggers: ["completed"],
                calculate: pickStat("classicCount"),
            },
        },
    });
};
