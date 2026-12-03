#!/bin/sh
set -eu
# Certbot deploy hooks also run for other sites: reload only for this certificate.
if [ "${RENEWED_LINEAGE:-}" = /etc/letsencrypt/live/bio-admin.mieowparadise.io.vn ]; then
    /usr/sbin/nginx -t
    /usr/bin/systemctl reload nginx
fi
