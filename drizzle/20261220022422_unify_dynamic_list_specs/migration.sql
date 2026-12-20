UPDATE `smart_views`
SET `spec` = json_set(`spec`, '$.display', 'table')
WHERE json_extract(`spec`, '$.display') = 'list';
--> statement-breakpoint
UPDATE `smart_views`
SET `spec` = CASE
    WHEN json_array_length(`spec`, '$.filters.statuses') > 0
        THEN json_remove(json_set(`spec`, '$.filters.status', json(json_extract(`spec`, '$.filters.statuses'))), '$.filters.statuses')
    ELSE json_remove(`spec`, '$.filters.statuses')
END
WHERE json_type(`spec`, '$.filters.statuses') IS NOT NULL;
--> statement-breakpoint
UPDATE `smart_views`
SET `spec` = json_remove(
    json_set(`spec`, '$.filters.comment', CASE WHEN json_extract(`spec`, '$.filters.hasComment') THEN json('true') ELSE json('false') END),
    '$.filters.hasComment'
)
WHERE json_type(`spec`, '$.filters.hasComment') IS NOT NULL;
--> statement-breakpoint
UPDATE `smart_views`
SET `spec` = json_remove(`spec`, '$.filters.genres')
WHERE json_type(`spec`, '$.filters.genres') IS NOT NULL;
--> statement-breakpoint
UPDATE `smart_views`
SET `spec` = COALESCE(
    (
        SELECT CASE
            WHEN COUNT(*) = 0 THEN json_remove(`smart_views`.`spec`, '$.filters.mediaFilters')
            ELSE json_set(`smart_views`.`spec`, '$.filters.mediaFilters', json_group_object(media_type, json(cleaned_entry)))
        END
        FROM (
            SELECT
                mt.key AS media_type,
                CASE
                    WHEN resolved.tags_json IS NOT NULL AND resolved.has_all = 1
                        THEN json_set(json_remove(mt.value, '$.tagRules'), '$.tags', json(resolved.tags_json), '$.tagsMatch', 'all')
                    WHEN resolved.tags_json IS NOT NULL
                        THEN json_set(json_remove(mt.value, '$.tagRules'), '$.tags', json(resolved.tags_json))
                    ELSE json_remove(mt.value, '$.tagRules')
                END AS cleaned_entry
            FROM json_each(`smart_views`.`spec`, '$.filters.mediaFilters') AS mt
            LEFT JOIN (
                SELECT
                    mt2.key AS media_type,
                    CASE
                        WHEN COUNT(DISTINCT t.name) > 0 THEN json_group_array(DISTINCT t.name)
                        ELSE NULL
                    END AS tags_json,
                    MAX(CASE WHEN json_extract(r.value, '$.tagsMatch') = 'all' THEN 1 ELSE 0 END) AS has_all
                FROM json_each(`smart_views`.`spec`, '$.filters.mediaFilters') AS mt2
                JOIN json_each(mt2.value, '$.tagRules') AS r
                LEFT JOIN json_each(r.value, '$.tags') AS tid
                LEFT JOIN `media_tags` AS t
                    ON t.`id` = CAST(tid.value AS INTEGER)
                    AND t.`user_id` = `smart_views`.`user_id`
                    AND t.`media_type` = mt2.key
                WHERE json_type(mt2.value, '$.tagRules') = 'array'
                GROUP BY mt2.key
            ) AS resolved ON resolved.media_type = mt.key
        )
        WHERE cleaned_entry != '{}'
    ),
    `smart_views`.`spec`
)
WHERE json_type(`smart_views`.`spec`, '$.filters.mediaFilters') = 'object'
  AND EXISTS (
      SELECT 1
      FROM json_each(`smart_views`.`spec`, '$.filters.mediaFilters') AS mt
      WHERE json_type(mt.value, '$.tagRules') IS NOT NULL
  );
--> statement-breakpoint
UPDATE `smart_views`
SET `spec` = json_remove(`spec`, '$.filters.mediaFilters')
WHERE json_extract(`spec`, '$.filters.mediaFilters') = '{}';
