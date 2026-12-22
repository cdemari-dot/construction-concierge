-- Run FIRST, on its own (Postgres will not let a new enum value be used in the same transaction that adds it).
-- Adds the "estimator" login: a real email login for estimators, who use the Site visit app only.
alter type user_role add value if not exists 'estimator';
