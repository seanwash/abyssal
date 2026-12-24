# The Blood server and the page it serves, for a host that builds from this folder.
FROM debian:trixie-slim AS build
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates clang-19 curl git lld-19
# The toolchain workspace.blood names, checked against the release's SHA256SUMS.txt.
RUN curl -fsSL -o /tmp/blood.tar.gz https://github.com/anomalyco/blood/releases/download/v0.0.20/blood-0.0.20-linux-x86_64.tar.gz \
  && echo "84c56ebaf9043debfb346ecb1e1463bfe58f95ad533884f2b26b890d7d7d91c7  /tmp/blood.tar.gz" | sha256sum -c \
  && mkdir -p /root/.blood/toolchains/v0.0.20 \
  && tar -xzf /tmp/blood.tar.gz -C /root/.blood/toolchains/v0.0.20
ENV PATH=/root/.blood/toolchains/v0.0.20:$PATH BLOOD_CC=clang-19 BLOOD_WASM_LD=wasm-ld-19
WORKDIR /game
COPY . .
RUN blood pkg fetch \
  && blood test rules \
  && blood build client --target wasm32-unknown-unknown --emit cdylib -o web/abyssal.wasm \
  && blood build server.main -o build/server

FROM debian:trixie-slim
WORKDIR /game
COPY --from=build /game/build/server ./
COPY --from=build /game/web web
# Railway names the volume it mounts. Without one the server does not start, since every update would lose the saves.
CMD ["sh", "-c", "ABYSSAL_SAVES=\"${RAILWAY_VOLUME_MOUNT_PATH:?No volume is mounted, so saves would be lost}/saves\" exec ./server"]
