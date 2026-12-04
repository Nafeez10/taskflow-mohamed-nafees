-- Normalize any legacy mixed-case usernames cleanly before adding the invariant
UPDATE "users"
SET "username" = LOWER("username")
WHERE "username" <> LOWER("username");

-- Enforce canonical lowercase storage invariant at the database layer
ALTER TABLE "users"
ADD CONSTRAINT "users_username_lowercase_chk"
CHECK ("username" = LOWER("username"));

