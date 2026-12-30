# TaskSetter backend (Java)

Spring Boot API. It replaced a Node backend (tag `node-backend-final`) and keeps its database, JSON contract and tokens.
[The migration plan](../docs/java-migration-plan.md) explains the behaviours that must survive changes.
Deployment is described in the [main README](../README.md#6-deployment-prisma-postgres--render--firebase).

## Run

Needs Docker, or JDK 25 with `./mvnw spring-boot:run`. Settings are listed in `src/main/resources/application.yml`; the
application reads them from the environment, not from a `.env` file.

```bash
docker build -t tasksetter-java .
docker run --rm -p 4000:4000 -e NODE_ENV=development \
  -e DATABASE_URL="postgresql://user:password@host:5432/database" \
  -e JWT_ACCESS_SECRET="at least 32 characters" tasksetter-java
```

Flyway fills an empty database. For one created by the previous Prisma backend, set `ADOPT_PRISMA_DATABASE=true` for the first start.

With `NODE_ENV=production`, startup also fails without the Mailjet keys. `ALLOW_CONSOLE_EMAIL=true` overrides
that and logs the links instead, so use it only for tests.

`LOG_LEVEL=silent` and durations with spaces, such as `15 minutes`, worked in Node but not here; use `off` and `15m`.

`/health` queries the database. Point the host's frequent health checks at `/livez`, which does not.

## Test

```bash
./mvnw test                      # unit tests
../contract-tests/run.sh         # every endpoint over HTTP
```

## Conventions

- Transactions use `TransactionTemplate`, never `@Transactional`: some failures must keep their writes.
- Optional request fields are `Field<T>`, which tells "left out" from `null`.
- SQL is explicit. See the `JdbcClient` rules in the plan before adding queries.
