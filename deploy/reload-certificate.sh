#!/bin/sh
set -eu
case " ${RENEWED_DOMAINS:-} " in
    *" mengaiapi.pinangemas.com.my "*) nginx -t && systemctl reload nginx ;;
esac
