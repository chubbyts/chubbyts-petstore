ARG USER_ID=1000
ARG GROUP_ID=1000

# base: os, user, node (fnm), pnpm (corepack)
FROM rockylinux/rockylinux:10 AS base

SHELL ["/bin/bash", "-c"]

# the default of 3 parallel downloads lets a single slow file stall dnf
RUN echo 'max_parallel_downloads=10' >> /etc/dnf/dnf.conf

RUN dnf upgrade -y --refresh

RUN dnf install -y 'dnf-command(config-manager)' \
    && dnf config-manager --set-enabled crb \
    && dnf install -y epel-release

RUN dnf install -y \
    glibc-langpack-de \
    langpacks-de \
    libatomic \
    mimalloc \
    mimalloc-devel \
    nmap-ncat \
    procps-ng \
    unzip

ENV TZ=Europe/Zurich

RUN echo "LANG=de_CH.UTF-8" > /etc/locale.conf \
    && cp -f /usr/share/zoneinfo/${TZ} /etc/localtime

COPY docker/node/files/base /

ARG USER_ID
ARG GROUP_ID

RUN getent group ${GROUP_ID} >/dev/null || groupadd -g ${GROUP_ID} node \
    && useradd -u ${USER_ID} -g ${GROUP_ID} -s /bin/bash -M node \
    && chown -Rf node: /home/node

USER node

WORKDIR /home/node

RUN curl -fsSL https://fnm.vercel.app/install | bash -s -- --install-dir "$HOME/.fnm" --skip-shell \
    && source ~/.bashrc \
    && fnm install 26 \
    && fnm default 26 \
    && fnm use 26 \
    && npm install -g npm@latest \
    && npm install -g corepack@latest \
    && corepack enable pnpm

ENV LD_PRELOAD=/usr/lib64/libmimalloc.so

# dev: development tooling and coding agents, source gets mounted to /app
FROM base AS dev

USER root

RUN dnf install -y \
    git \
    sudo \
    vim \
    zsh

COPY docker/node/files/dev /

RUN chown -Rf node: /home/node \
    && echo 'node ALL=(ALL) NOPASSWD: ALL' > '/etc/sudoers.d/node'

USER node

RUN source ~/.bashrc \
    && set -o pipefail \
    && curl -fsSL https://antigravity.google/cli/install.sh | bash \
    && mkdir -p "$HOME/.gemini" \
    && mkdir -p "$HOME/.config/antigravity"

# npm runs install scripts only of allowed packages: the harnesses need theirs (native binaries, prebuilt modules),
# also when they update themselves (a plain `npm install -g`), so the permission goes into npm's global config of the
# image (not ~/.npmrc, that one is mounted from the host); allow-scripts is a single list, so each harness appends to it

# claude code puts its native binary in place by its postinstall
RUN source ~/.bashrc \
    && allowed="$(npm config get allow-scripts --location=global)" \
    && npm config set allow-scripts "${allowed:+$allowed,}@anthropic-ai/claude-code" --location=global \
    && npm install -g @anthropic-ai/claude-code \
    && mkdir -p "$HOME/.claude"

RUN source ~/.bashrc \
    && npm install -g @openai/codex \
    && mkdir -p "$HOME/.codex"

RUN source ~/.bashrc \
    && allowed="$(npm config get allow-scripts --location=global)" \
    && npm config set allow-scripts "${allowed:+$allowed,}@github/keytar,node-pty" --location=global \
    && npm install -g @google/gemini-cli \
    && mkdir -p "$HOME/.gemini"

RUN source ~/.bashrc \
    && allowed="$(npm config get allow-scripts --location=global)" \
    && npm config set allow-scripts "${allowed:+$allowed,}opencode-ai" --location=global \
    && npm install -g opencode-ai@latest \
    && mkdir -p "$HOME/.config/opencode" \
    && mkdir -p "$HOME/.local/share/opencode"

RUN source ~/.bashrc \
    && allowed="$(npm config get allow-scripts --location=global)" \
    && npm config set allow-scripts "${allowed:+$allowed,}@google/genai,protobufjs" --location=global \
    && npm install -g @earendil-works/pi-coding-agent \
    && mkdir -p "$HOME/.pi/agent" \
    && pi install git:github.com/huggingface/pi-llama

WORKDIR /app

CMD trap "exit $?" TERM; while :; do sleep 1; done

# build: install, check, test and build the application
FROM base AS build

ARG USER_ID
ARG GROUP_ID

COPY --chown=${USER_ID}:${GROUP_ID} . /app-build

WORKDIR /app-build

RUN source ~/.bashrc && pnpm install
RUN source ~/.bashrc && pnpm run cs
RUN source ~/.bashrc && pnpm run lint
RUN source ~/.bashrc && pnpm run test --run --coverage --no-cache
RUN source ~/.bashrc && pnpm run build

# prod: built application with production dependencies only (default target)
FROM base AS prod

ARG USER_ID
ARG GROUP_ID

COPY --chown=${USER_ID}:${GROUP_ID} --from=build /app-build/dist /app
# pnpm-workspace.yaml is needed for pnpm settings like minimumReleaseAgeExclude to apply to the prod install as well
COPY --chown=${USER_ID}:${GROUP_ID} --from=build /app-build/package.json /app-build/pnpm-lock.yaml /app-build/pnpm-workspace.yaml /app/

WORKDIR /app

RUN source ~/.bashrc \
    && pnpm install --prod \
    && npm uninstall -g npm

# update the database schema before the server starts, the same as "pnpm db:push" within "pnpm start" in development
CMD source ~/.bashrc \
    && node node_modules/drizzle-kit/bin.cjs push \
    && node bootstrap/index.js
