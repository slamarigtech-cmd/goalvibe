# PostgreSQL persistence
The initial schema is in schema.prisma. Before production:
1. Install a pinned Prisma CLI/client version in the backend workspace.
2. Review and extend schema indexes, relation deletion policies and sport-specific statistics models.
3. Generate and commit the first migration using a disposable development database.
4. Run migrations in staging, test backup/restore, then apply production migrations.
5. Do not store provider secret values in the Provider table; secretRef is a reference to the hosting secret manager.