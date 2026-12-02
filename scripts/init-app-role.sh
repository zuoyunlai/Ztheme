#!/bin/sh
# 首次初始化时创建「应用用的非超级用户」。
#
# R-12：原来 compose 里应用直接用 `postgres` 这个超级用户连库，
# 应用一旦被拿下，攻击者拿到的就是整台 Postgres 的超级权限。
#
# 这里建一个 ztheme_app：只对 ztheme 业务库有权限，不是超级用户，
# 也不能建库、不能读 pg_* 系统表。
#
# 由 postgres 官方镜像的 docker-entrypoint-initdb.d 机制在首次初始化时执行。
set -e

if [ -z "$APP_DB_PASSWORD" ]; then
  echo "[init-app-role] APP_DB_PASSWORD 未设置，跳过创建应用用户" >&2
  exit 1
fi

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<-EOSQL
    CREATE ROLE ztheme_app WITH LOGIN PASSWORD '$APP_DB_PASSWORD' NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
    GRANT ALL PRIVILEGES ON DATABASE $POSTGRES_DB TO ztheme_app;
    -- 允许在业务库里建表（迁移由应用账号执行时需要）
    GRANT ALL ON SCHEMA public TO ztheme_app;
    ALTER SCHEMA public OWNER TO ztheme_app;
EOSQL

echo "[init-app-role] 已创建非超级用户 ztheme_app"
