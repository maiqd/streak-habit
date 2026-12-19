FROM mcr.microsoft.com/dotnet/sdk:10.0 AS api-build
WORKDIR /src/api
COPY src/api/Streak.sln ./
COPY src/api/Streak.Api/Streak.Api.csproj Streak.Api/
COPY src/api/Streak.Api.Tests/Streak.Api.Tests.csproj Streak.Api.Tests/
COPY src/api/Streak.Modules.Platform/Streak.Modules.Platform.csproj Streak.Modules.Platform/
COPY src/api/Streak.Modules.Persistence/Streak.Modules.Persistence.csproj Streak.Modules.Persistence/
COPY src/api/Streak.Modules.Identity/Streak.Modules.Identity.csproj Streak.Modules.Identity/
COPY src/api/Streak.Modules.Sync/Streak.Modules.Sync.csproj Streak.Modules.Sync/
COPY src/api/Streak.Modules.Reminders/Streak.Modules.Reminders.csproj Streak.Modules.Reminders/
RUN dotnet restore
COPY src/api/ ./
RUN dotnet publish Streak.Api/Streak.Api.csproj -c Release -o /app/publish --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS final
WORKDIR /app
RUN apt-get update \
    && apt-get install -y --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/*
ENV ASPNETCORE_URLS=http://0.0.0.0:8080
ENV ConnectionStrings__Default="Data Source=/app/data/streak.db"
COPY --from=api-build /app/publish .
RUN mkdir -p /app/data
VOLUME ["/app/data"]
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD curl -f http://localhost:8080/healthz || exit 1
ENTRYPOINT ["dotnet", "Streak.Api.dll"]