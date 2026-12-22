-- Keep old duplicate leads, but leave the submission id only on the first one.
UPDATE leads SET submission_id = NULL
WHERE id NOT IN (SELECT MIN(id) FROM leads GROUP BY submission_id);

CREATE UNIQUE INDEX idx_leads_submission_id ON leads (submission_id);