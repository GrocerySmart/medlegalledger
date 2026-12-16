#!/bin/sh
# Stamp a new version so open copies of the tracker reload themselves.
v=$(date -u +%Y%m%d%H%M%S)
sed -i "s/const APP_VERSION='[^']*'/const APP_VERSION='$v'/" index.html
printf '%s\n' "$v" > version.txt
