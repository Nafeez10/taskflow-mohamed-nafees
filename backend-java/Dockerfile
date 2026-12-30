FROM maven:3-eclipse-temurin-25 AS builder
WORKDIR /build
COPY pom.xml maven-settings.xml ./
RUN mvn -q -B -s maven-settings.xml dependency:go-offline
COPY src ./src
RUN mvn -q -B -s maven-settings.xml -DskipTests package \
 && java -Djarmode=tools -jar target/app.jar extract --destination extracted

FROM eclipse-temurin:25-jre
WORKDIR /app
COPY --from=builder /build/extracted ./

# Start once without a database to record an AOT cache, which shortens later starts. The JVM ignores
# the cache unless the JRE, the garbage collector and this directory are the same at run time.
RUN DATABASE_URL=postgresql://build:build@localhost/build \
    JWT_ACCESS_SECRET=only-used-while-building-the-image \
    SPRING_FLYWAY_ENABLED=false \
    java -XX:+UseSerialGC -XX:AOTCacheOutput=app.aot -Dspring.context.exit=onRefresh -jar app.jar

RUN useradd --system app
USER app
ENV NODE_ENV=production
EXPOSE 4000

# Sized for a 512 MB host.
ENTRYPOINT ["java", "-XX:+UseSerialGC", "-Xmx256m", "-XX:AOTCache=app.aot", "-jar", "app.jar"]
