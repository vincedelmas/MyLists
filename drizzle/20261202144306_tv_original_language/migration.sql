ALTER TABLE `series`
    ADD `original_language` text;--> statement-breakpoint
ALTER TABLE `anime`
    ADD `original_language` text;--> statement-breakpoint
UPDATE `smart_views`
SET `spec` = json_remove(
        json_set(
                `spec`,
                '$.filters.mediaFilters.series.countries',
                json(json_extract(`spec`, '$.filters.mediaFilters.series.langs'))
        ), '$.filters.mediaFilters.series.langs')
WHERE json_type(`spec`, '$.filters.mediaFilters.series.langs') = 'array'
  AND json_type(`spec`, '$.filters.mediaFilters.series.countries') IS NULL;--> statement-breakpoint
UPDATE `smart_views`
SET `spec` = json_remove(`spec`, '$.filters.mediaFilters.anime.langs', '$.filters.mediaFilters.anime.countries')
WHERE json_type(`spec`, '$.filters.mediaFilters.anime.langs') IS NOT NULL
   OR json_type(`spec`, '$.filters.mediaFilters.anime.countries') IS NOT NULL;
