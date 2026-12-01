-- Canvas assignments imported from a Canvas calendar feed. Unlike `ics`, these
-- are completable: the feed owns title/due date, the user owns `done`.
--
-- `alter type ... add value` cannot run inside a transaction block: run this
-- file on its own in the SQL editor.
alter type public.task_kind add value if not exists 'canvas-ics';
