#!/usr/bin/env bash
# Prepares a fresh Ubuntu server for TarifKern, once, as root. Safe to run again.
#   scp ops/server-setup.sh root@<ip>:/root/
#   ssh root@<ip> bash /root/server-setup.sh 89-167-59-30.sslip.io < deploy_key.pub
#
# Docker Engine and the compose plugin from Docker's apt repository; rsync (the deploy job
# copies with it); a `deploy` user in the docker group whose authorized_keys is what
# arrives on stdin; SSH by key only (refused unless root can already log in with a key);
# unattended security upgrades; 2 GB swap; /srv/tarifkern owned by deploy; and, if it
# does not exist yet, /srv/tarifkern/.env.prod with fresh random secrets that never
# leave the server.
set -euo pipefail

public_host=${1:?usage: server-setup.sh <public-host> < authorized_keys}
[ "$(id -u)" -eq 0 ] || { echo "server-setup: run as root" >&2; exit 1; }
[ ! -t 0 ] || { echo "server-setup: pipe the deploy user's authorized_keys on stdin" >&2; exit 1; }
keys=$(cat)
grep -qE '^(ssh-|ecdsa-|sk-)' <<<"$keys" || { echo "server-setup: stdin holds no public key" >&2; exit 1; }
# Password login is switched off below. The deploy user's key is CI's, and deploy cannot
# become root, so root must already have a key of its own or nobody could administer the
# server any more.
grep -qE '^[^#]*(ssh-|ecdsa-|sk-)' /root/.ssh/authorized_keys 2>/dev/null || {
  echo "server-setup: /root/.ssh/authorized_keys holds no key; add yours first, password login is about to be disabled" >&2
  exit 1
}

export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get install -y -q ca-certificates curl openssl rsync unattended-upgrades

# --- Docker Engine + compose plugin (Docker's repository, not Ubuntu's docker.io) ----
install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
chmod a+r /etc/apt/keyrings/docker.asc
# shellcheck source=/dev/null
codename=$(. /etc/os-release && echo "${UBUNTU_CODENAME:-$VERSION_CODENAME}")
# A release newer than Docker's repository falls back to the latest LTS it has.
if ! curl -fsSI "https://download.docker.com/linux/ubuntu/dists/$codename/Release" >/dev/null; then
  echo "server-setup: Docker has no repository for $codename yet; using noble"
  codename=noble
fi
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $codename stable" \
  > /etc/apt/sources.list.d/docker.list
apt-get update -q
apt-get install -y -q docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
# Container logs rotate instead of filling the 40 GB disk.
if [ ! -f /etc/docker/daemon.json ]; then
  printf '{\n  "log-driver": "json-file",\n  "log-opts": { "max-size": "10m", "max-file": "3" }\n}\n' > /etc/docker/daemon.json
  systemctl restart docker
fi
systemctl enable --now docker

# --- deploy user: docker group, the CI key only ---------------------------------------
id deploy >/dev/null 2>&1 || useradd --create-home --shell /bin/bash deploy
usermod -aG docker deploy
install -d -m 700 -o deploy -g deploy /home/deploy/.ssh
printf '%s\n' "$keys" > /home/deploy/.ssh/authorized_keys
chown deploy:deploy /home/deploy/.ssh/authorized_keys
chmod 600 /home/deploy/.ssh/authorized_keys

# --- SSH: keys only (a drop-in that sorts before cloud-init's, so it wins) -------------
cat > /etc/ssh/sshd_config.d/10-tarifkern.conf <<'EOF'
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin prohibit-password
EOF
sshd -t
# Ubuntu starts sshd by socket activation; reload-or-restart works with and without it.
systemctl reload-or-restart ssh

# --- unattended security upgrades -------------------------------------------------------
cat > /etc/apt/apt.conf.d/20auto-upgrades <<'EOF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
EOF
systemctl enable --now unattended-upgrades

# --- 2 GB swap ---------------------------------------------------------------------------
if ! grep -qx /swapfile <<<"$(swapon --show=NAME --noheadings)"; then
  [ -f /swapfile ] || { fallocate -l 2G /swapfile; chmod 600 /swapfile; mkswap /swapfile >/dev/null; }
  swapon /swapfile
fi
grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
echo 'vm.swappiness=10' > /etc/sysctl.d/90-tarifkern.conf
sysctl -q -p /etc/sysctl.d/90-tarifkern.conf

# --- /srv/tarifkern and its secrets ------------------------------------------------------
install -d -m 750 -o deploy -g deploy /srv/tarifkern
env_file=/srv/tarifkern/.env.prod
if [ ! -f "$env_file" ]; then
  (
    umask 077
    {
      echo "APP_SECRET=$(openssl rand -hex 32)"
      echo "DATABASE_PASSWORD=$(openssl rand -hex 24)"
      echo "MERCURE_JWT_SECRET=$(openssl rand -hex 32)"
      echo "QUOTE_TOKEN_KEYS=k1:$(openssl rand -hex 32)"
      echo "RISK_LOCATION_SALT=$(openssl rand -hex 32)"
      echo "VALKEY_PASSWORD=$(openssl rand -hex 32)"
      echo "PUBLIC_HOST=$public_host"
      echo "MERCURE_COOKIE_NAME=__Secure-mercure_access_token"
      echo "APP_CHAOS=1"
    } > "$env_file"
  )
  echo "server-setup: wrote $env_file (secrets generated here, not shown)"
else
  kept_host=$(sed -n 's/^PUBLIC_HOST=//p' "$env_file")
  echo "server-setup: $env_file exists, kept (PUBLIC_HOST=$kept_host)"
  [ "$kept_host" = "$public_host" ] \
    || echo "server-setup: ignoring the host argument $public_host; edit PUBLIC_HOST in $env_file to change it"
fi
chown deploy:deploy "$env_file"
chmod 600 "$env_file"

echo "server-setup: done. Docker $(docker version --format '{{.Server.Version}}'), compose $(docker compose version --short)"
