# Dockerfile do backend Java (usado no Render; a Railway e a Azure não precisam dele).
# Etapa 1: compila o projeto com Maven e Java 21
FROM maven:3.9-eclipse-temurin-21 AS build
WORKDIR /app
COPY pom.xml .
RUN mvn -q -B dependency:go-offline
COPY src ./src
RUN mvn -q -B clean package -DskipTests

# Etapa 2: imagem leve só com o Java para rodar o .jar
FROM eclipse-temurin:21-jre
WORKDIR /app
COPY --from=build /app/target/cti-provedor-api-*.jar app.jar
# O Render informa a porta na variável PORT; o application.properties já lê ${PORT:8080}
EXPOSE 8080
CMD ["java", "-jar", "app.jar"]
