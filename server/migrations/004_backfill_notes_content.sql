-- 003 copied nothing because of a wrong WHERE clause. Copy the old note text now.
UPDATE notes SET content = body WHERE content IS NULL;