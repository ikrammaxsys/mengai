#!/bin/sh
set -eu
domain=mengaiapi.pinangemas.com.my
target="/etc/nginx/sites-available/$domain"
source=/opt/mengai-persistence/deploy/mengaiapi.nginx.conf
test -f "/etc/letsencrypt/live/$domain/fullchain.pem"
backup="$target.backup-$(date -u +%Y%m%dT%H%M%SZ)"
test -f "$target"
cp -p "$target" "$backup"
cp "$source" "$target"
if nginx -t; then
    systemctl reload nginx
else
    cp -p "$backup" "$target"
    exit 1
fi
install -m 755 /opt/mengai-persistence/deploy/reload-certificate.sh /etc/letsencrypt/renewal-hooks/deploy/mengaiapi-reload-nginx
echo 'Mengai API HTTPS host installed; previous vhost backed up.'
