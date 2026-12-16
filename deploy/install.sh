#!/usr/bin/env bash
set -euo pipefail
cd /srv/innoengrave
mkdir -p data run/status run/control config backups logs
chmod 750 data run run/status
chmod 700 run/control backups
test -f config/machine.json || cp app/profiles/lassard-f254/machine.json config/machine.json
cp app/compose.yaml compose.yaml
docker compose build
docker compose up -d --wait
python3 -m venv worker-env
worker-env/bin/python -m pip install uv
UV_PROJECT_ENVIRONMENT=/srv/innoengrave/worker-env worker-env/bin/uv sync --project app/backend --locked --no-dev --extra balor
sudo install -m 644 app/deploy/udev/80-innoengrave-jcz.rules /etc/udev/rules.d/
sudo udevadm control --reload-rules
sudo install -m 644 app/deploy/systemd/innoengrave-worker.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now innoengrave-worker.service
sudo systemctl restart innoengrave-worker.service
