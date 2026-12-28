FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY rw.csproj events.proto ./
RUN dotnet restore
COPY *.cs ./
RUN dotnet publish -c Release -o /out --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:10.0
RUN apt-get update \
    && apt-get install -y --no-install-recommends libargon2-1 \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=build /out ./
ENV DOTNET_gcServer=0
EXPOSE 8000 8001
CMD ["dotnet", "rw.dll"]
