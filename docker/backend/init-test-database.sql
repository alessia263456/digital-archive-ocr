SELECT 'CREATE DATABASE archive_p22m3_test OWNER archive'
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'archive_p22m3_test')
\gexec
