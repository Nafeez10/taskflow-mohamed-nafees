# TaskSetter backend (Java)

Spring Boot replacement for `../backend`, with the same database, JSON contract and tokens.
It is not deployed yet. Read [the migration plan](../docs/java-migration-plan.md) before deploying or changing the schema.

## Run

Needs Docker, or JDK 25 with `./mvnw spring-boot:run`. Environment variables have the same names as in
`../backend/.env.example`; the application reads them from the environment, not from a `.env` file.

```bash
docker build -t tasksetter-java .
docker run --rm -p 4000:4000 -e NODE_ENV=development \
  -e DATABASE_URL="postgresql://user:password@host:5432/database" \
  -e JWT_ACCESS_SECRET="at least 32 characters" tasksetter-java
```

Use an **empty** database, which Flyway fills. Startup fails on a database created by Prisma until it has been baselined.

With `NODE_ENV=production`, startup also fails without the Mailjet keys. `ALLOW_CONSOLE_EMAIL=true` overrides
that and logs the links instead, so use it only for tests.

`LOG_LEVEL=silent` and durations with spaces, such as `15 minutes`, work in Node but not here; use `off` and `15m`.

`/health` queries the database. Point the host's frequent health checks at `/livez`, which does not.

## Test

```bash
./mvnw test                      # unit tests
../contract-tests/run.sh java    # every endpoint over HTTP; "node" runs the same suite on the old backend
```

## Conventions

- Transactions use `TransactionTemplate`, never `@Transactional`: some failures must keep their writes.
- Optional request fields are `Field<T>`, which tells "left out" from `null`.
- SQL is explicit. See the `JdbcClient` rules in the plan before adding queries.
