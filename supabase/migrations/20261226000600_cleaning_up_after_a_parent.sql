-- When a saved state of a backup or a notice goes, PostgreSQL empties the references that
-- pointed to it. Without an index it reads the whole table for every row that goes, so tidying
-- up at night and erasing somebody's backup got slower with every person who joined.
create index on hp.snapshots (parent_id) where parent_id is not null;
create index on hp.session_contacts (notification_id) where notification_id is not null;
