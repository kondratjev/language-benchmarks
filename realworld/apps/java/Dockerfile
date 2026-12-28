FROM maven:3.9-eclipse-temurin-25 AS build
WORKDIR /src
COPY pom.xml ./
RUN mvn -q -B dependency:go-offline
COPY src ./src
RUN mvn -q -B package -DskipTests

FROM eclipse-temurin:25-jre
WORKDIR /app
COPY --from=build /src/target/rw.jar /app/rw.jar
COPY --from=build /src/target/lib /app/lib
ENV JAVA_TOOL_OPTIONS="-Xms32m -Xmx256m -XX:+UseSerialGC -XX:MaxMetaspaceSize=80m -XX:ReservedCodeCacheSize=48m"
ENV MALLOC_ARENA_MAX=2
EXPOSE 8000 8001 8002 8003
CMD ["java", "-cp", "/app/rw.jar:/app/lib/*", "Main"]
