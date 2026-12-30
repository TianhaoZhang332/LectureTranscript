FROM eclipse-temurin:21-jre-alpine
WORKDIR /app
COPY build/libs/lecturelive.jar /app/lecturelive.jar
USER 10001:10001
EXPOSE 8080
ENTRYPOINT ["java", "-Xms128m", "-Xmx512m", "-XX:+ExitOnOutOfMemoryError", "-jar", "/app/lecturelive.jar"]
