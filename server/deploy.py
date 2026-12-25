import base64
import os
import secrets
import shlex
import subprocess
import sys
import tarfile
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_ENV_PATH = Path.home() / ".intraservice-mobile" / "server.env"
KNOWN_HOSTS_PATH = Path.home() / ".intraservice-mobile" / "known_hosts"


def load_kv_file(path: Path) -> dict:
    if not path.exists():
        raise FileNotFoundError(
            f"External server credentials file not found: {path}\n"
            "Set INTRASERVICE_SERVER_ENV or create the external server.env file outside Git."
        )
    data = {}
    for raw_line in path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        data[k.strip()] = v.strip()
    return data


def ensure_portal_secrets(env_path: Path, cfg: dict) -> dict:
    changed = False
    additions = []
    if not cfg.get("PORTAL_SESSION_SECRET"):
        val = secrets.token_hex(32)
        cfg["PORTAL_SESSION_SECRET"] = val
        additions.append(f"PORTAL_SESSION_SECRET={val}")
        changed = True
    if not cfg.get("PORTAL_ADMIN_USERNAME"):
        cfg["PORTAL_ADMIN_USERNAME"] = "admin"
        additions.append("PORTAL_ADMIN_USERNAME=admin")
        changed = True
    if not cfg.get("PORTAL_ADMIN_PASSWORD"):
        val = secrets.token_urlsafe(18)
        cfg["PORTAL_ADMIN_PASSWORD"] = val
        additions.append(f"PORTAL_ADMIN_PASSWORD={val}")
        changed = True
    if not cfg.get("PORTAL_TELEMETRY_KEY"):
        val = secrets.token_hex(24)
        cfg["PORTAL_TELEMETRY_KEY"] = val
        additions.append(f"PORTAL_TELEMETRY_KEY={val}")
        changed = True
    if changed:
        existing = env_path.read_text(encoding="utf-8").rstrip("\r\n")
        env_path.write_text(existing + "\n" + "\n".join(additions) + "\n", encoding="utf-8")
    return cfg


def build_bundle(bundle_path: Path):
    def exclude_filter(tarinfo: tarfile.TarInfo):
        rel = tarinfo.name.replace("\\", "/")
        blocked_parts = ("/tests", "/.env", "/data", "/node_modules", "/__pycache__")
        if any(rel.endswith(p) or (p + "/") in rel for p in blocked_parts):
            return None
        return tarinfo

    with tarfile.open(bundle_path, "w:gz") as tf:
        tf.add(ROOT / "server", arcname="server", filter=exclude_filter)
        tf.add(ROOT / "pwa", arcname="pwa", filter=exclude_filter)


def make_askpass(temp_dir: Path, env_path: Path) -> Path:
    py_script = temp_dir / "askpass.py"
    py_script.write_text(
        f"""from pathlib import Path
for line in Path(r'''{env_path}''').read_text(encoding='utf-8').splitlines():
    if line.strip().startswith('SERVER_SSH_PASSWORD='):
        print(line.split('=', 1)[1].strip())
        break
""",
        encoding="utf-8",
    )
    if os.name == "nt":
        cmd_script = temp_dir / "askpass.cmd"
        cmd_script.write_text(f'@echo off\n"{sys.executable}" "{py_script}"\n', encoding="utf-8")
        return cmd_script
    sh_script = temp_dir / "askpass.sh"
    sh_script.write_text(f'#!/bin/sh\nexec "{sys.executable}" "{py_script}"\n', encoding="utf-8")
    os.chmod(sh_script, 0o700)
    return sh_script


def ssh_env(askpass_path: Path) -> dict:
    env = os.environ.copy()
    env["SSH_ASKPASS"] = str(askpass_path)
    env["SSH_ASKPASS_REQUIRE"] = "force"
    env["DISPLAY"] = "none"
    return env


def common_ssh_opts() -> list:
    return [
        "-o", "StrictHostKeyChecking=accept-new",
        "-o", f"UserKnownHostsFile={KNOWN_HOSTS_PATH}",
        "-o", "PreferredAuthentications=publickey,password,keyboard-interactive",
        "-o", "ConnectTimeout=15",
    ]


def scp_file(cfg: dict, askpass: Path, local_path: Path, remote_path: str):
    target = f"{cfg['SERVER_SSH_USER']}@{cfg['SERVER_HOST']}:{remote_path}"
    cmd = ["scp", "-P", cfg.get("SERVER_SSH_PORT", "22")] + common_ssh_opts() + [str(local_path), target]
    proc = subprocess.run(cmd, env=ssh_env(askpass), capture_output=True)
    if proc.returncode != 0:
        sys.stderr.buffer.write(proc.stderr)
        raise RuntimeError(f"scp failed for {remote_path} with code {proc.returncode}")


def ssh_sudo_script(cfg: dict, askpass: Path, script_text: str):
    b64 = base64.b64encode(script_text.encode("utf-8")).decode("ascii")
    target = f"{cfg['SERVER_SSH_USER']}@{cfg['SERVER_HOST']}"
    remote_cmd = f"sudo -S -p '' bash -c {shlex.quote(f'echo {b64} | base64 -d | bash -euo pipefail')}"
    cmd = ["ssh", "-p", cfg.get("SERVER_SSH_PORT", "22")] + common_ssh_opts() + [target, remote_cmd]
    stdin_data = (cfg["SERVER_SSH_PASSWORD"] + "\n").encode("utf-8")
    proc = subprocess.run(cmd, input=stdin_data, env=ssh_env(askpass), capture_output=True)
    sys.stdout.buffer.write(proc.stdout)
    sys.stderr.buffer.write(proc.stderr)
    if proc.returncode != 0:
        raise RuntimeError(f"remote deploy failed with code {proc.returncode}")


def main():
    sync_env = "--sync-env" in sys.argv
    env_path = Path(os.environ.get("INTRASERVICE_SERVER_ENV") or DEFAULT_ENV_PATH)
    cfg = load_kv_file(env_path)
    cfg = ensure_portal_secrets(env_path, cfg)

    domain = cfg.get("SERVER_PUBLIC_DOMAIN", "intraservice-mobile.lantaservice.ru")
    runtime_env_content = "\n".join([
        f"DOMAIN={domain}",
        "HOST=127.0.0.1",
        "PORT=8080",
        "DB_PATH=/var/lib/intraservice-mobile/intraservice-portal.db",
        "TZ_OFFSET_MINUTES=180",
        f"SESSION_SECRET={cfg['PORTAL_SESSION_SECRET']}",
        f"ADMIN_USERNAME={cfg['PORTAL_ADMIN_USERNAME']}",
        f"ADMIN_PASSWORD={cfg['PORTAL_ADMIN_PASSWORD']}",
        "ADMIN_DISPLAY_NAME=Администратор",
        f"ADMIN_INTRA_LOGINS={cfg.get('PORTAL_ADMIN_INTRA_LOGINS', '')}",
        "INTRA_UPSTREAM_URL=https://intra.lantaservice.com",
        f"MANAGERS_JSON={cfg.get('PORTAL_MANAGERS_JSON', '[]')}",
        f"TELEMETRY_KEY={cfg.get('PORTAL_TELEMETRY_KEY', '')}",
    ]) + "\n"

    remote_setup_script = """
set -euo pipefail

if ! id -u intraservice >/dev/null 2>&1; then
  useradd --system --no-create-home --shell /usr/sbin/nologin intraservice
fi

mkdir -p /opt/intraservice-mobile /opt/intraservice-mobile/releases /var/lib/intraservice-mobile /etc/intraservice-mobile /var/backups/intraservice-mobile /var/log/intraservice-mobile
chown intraservice:intraservice /var/backups/intraservice-mobile /var/log/intraservice-mobile
chmod 750 /var/backups/intraservice-mobile /var/log/intraservice-mobile

DB_FILE="/var/lib/intraservice-mobile/intraservice-portal.db"
BACKUP_DIR="/var/backups/intraservice-mobile"
TS=$(date -u +%Y%m%d-%H%M%S)
if [ -f "$DB_FILE" ]; then
  BACKUP_FILE="${BACKUP_DIR}/intraservice-portal-${TS}.db"
  if command -v /usr/local/bin/node >/dev/null 2>&1; then
    sudo -u intraservice /usr/local/bin/node -e "const { DatabaseSync } = require('node:sqlite'); const db = new DatabaseSync(process.argv[1]); db.exec(\"VACUUM INTO '\" + process.argv[2].replace(/'/g, \"''\") + \"'\"); db.close();" "$DB_FILE" "$BACKUP_FILE" 2>/dev/null || {
      if command -v sqlite3 >/dev/null 2>&1; then
        sudo -u intraservice sqlite3 "$DB_FILE" ".backup '${BACKUP_FILE}'"
      else
        echo "WARN: SQLite pre-deploy backup skipped (VACUUM INTO failed and sqlite3 missing)" >&2
      fi
    }
  elif command -v sqlite3 >/dev/null 2>&1; then
    sudo -u intraservice sqlite3 "$DB_FILE" ".backup '${BACKUP_FILE}'"
  fi
  if [ -f "$BACKUP_FILE" ]; then
    chmod 640 "$BACKUP_FILE"
    echo "Pre-deploy DB backup created: $(basename "$BACKUP_FILE")"
  fi
  ls -1t "${BACKUP_DIR}"/intraservice-portal-*.db 2>/dev/null | tail -n +8 | xargs -r rm -f
fi

REL_DIR="/opt/intraservice-mobile/releases/${TS}"
rm -rf "$REL_DIR"
mkdir -p "$REL_DIR"
tar -xzf /tmp/intraservice-bundle.tar.gz -C "$REL_DIR"
rm -f /tmp/intraservice-bundle.tar.gz

chown root:intraservice /opt/intraservice-mobile /opt/intraservice-mobile/releases
chown -R root:intraservice "$REL_DIR"
chmod -R a+rX "$REL_DIR"

atomic_swap() {
  local link_path="$1"
  local target_path="$2"
  local tmp_link="${link_path}.tmp-${TS}"
  ln -sfn "$target_path" "$tmp_link"
  if [ -d "$link_path" ] && [ ! -L "$link_path" ]; then
    mv "$link_path" "${link_path}.prev-${TS}"
  fi
  mv -Tf "$tmp_link" "$link_path"
}

atomic_swap /opt/intraservice-mobile/app "${REL_DIR}/server"
atomic_swap /opt/intraservice-mobile/server "${REL_DIR}/server"
atomic_swap /opt/intraservice-mobile/pwa "${REL_DIR}/pwa"
chown -h root:intraservice /opt/intraservice-mobile/app /opt/intraservice-mobile/server /opt/intraservice-mobile/pwa

ls -1dt /opt/intraservice-mobile/releases/* 2>/dev/null | tail -n +6 | xargs -r rm -rf
ls -1dt /opt/intraservice-mobile/*.prev-* 2>/dev/null | tail -n +2 | xargs -r rm -rf

if [ ! -f /etc/intraservice-mobile/server.env ] || [ "__SYNC_ENV__" = "1" ]; then
  mv /tmp/intraservice-runtime.env /etc/intraservice-mobile/server.env
else
  NEW_TK=$(grep '^TELEMETRY_KEY=' /tmp/intraservice-runtime.env | head -n 1 | cut -d= -f2- || true)
  rm -f /tmp/intraservice-runtime.env
  CUR_TK=$(grep '^TELEMETRY_KEY=' /etc/intraservice-mobile/server.env | head -n 1 | cut -d= -f2- || true)
  if [ -n "$NEW_TK" ] && [ -z "$CUR_TK" ]; then
    if grep -q '^TELEMETRY_KEY=' /etc/intraservice-mobile/server.env; then
      sed -i "s|^TELEMETRY_KEY=.*|TELEMETRY_KEY=${NEW_TK}|" /etc/intraservice-mobile/server.env
    else
      printf '\nTELEMETRY_KEY=%s\n' "$NEW_TK" >> /etc/intraservice-mobile/server.env
    fi
    echo "Backfilled empty TELEMETRY_KEY in remote server.env"
  fi
fi
chown root:intraservice /etc/intraservice-mobile/server.env
chmod 640 /etc/intraservice-mobile/server.env

chown -R intraservice:intraservice /var/lib/intraservice-mobile
chmod 750 /var/lib/intraservice-mobile

cat >/etc/logrotate.d/intraservice-mobile <<'EOF'
/var/log/intraservice-mobile/*.log {
    daily
    rotate 14
    missingok
    notifempty
    compress
    delaycompress
    copytruncate
}
EOF

cat >/etc/systemd/system/intraservice-api.service <<'EOF'
[Unit]
Description=IntraService Mobile Portal & Telemetry API
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=intraservice
Group=intraservice
WorkingDirectory=/opt/intraservice-mobile/server
EnvironmentFile=/etc/intraservice-mobile/server.env
ExecStart=/usr/local/bin/node /opt/intraservice-mobile/server/src/server.js
Restart=always
RestartSec=3
LimitNOFILE=65536
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ReadWritePaths=/var/lib/intraservice-mobile
MemoryMax=512M

[Install]
WantedBy=multi-user.target
EOF

cp /opt/intraservice-mobile/server/nginx/nginx.port80.conf /etc/nginx/sites-available/intraservice-mobile
ln -sf /etc/nginx/sites-available/intraservice-mobile /etc/nginx/sites-enabled/intraservice-mobile
rm -f /etc/nginx/sites-enabled/default

nginx -t
systemctl daemon-reload
systemctl enable intraservice-api
systemctl restart intraservice-api
systemctl enable nginx
systemctl restart nginx

if command -v iptables >/dev/null 2>&1; then
  IFACE=$(ip route show default | awk '/default/ {print $5; exit}')
  if [ -n "${IFACE:-}" ] && ! iptables -C INPUT -i "$IFACE" -p tcp -m state --state NEW -m tcp --dport 80 -j ACCEPT 2>/dev/null; then
    REJ_LINE=$(iptables -L INPUT --line-numbers -n | awk '/REJECT/ {print $1; exit}')
    if [ -n "${REJ_LINE:-}" ]; then
      iptables -I INPUT "$REJ_LINE" -i "$IFACE" -p tcp -m state --state NEW -m tcp --dport 80 -j ACCEPT
    else
      iptables -A INPUT -i "$IFACE" -p tcp -m state --state NEW -m tcp --dport 80 -j ACCEPT
    fi
  fi
  if [ -f /etc/iptables/rules.v4 ]; then
    iptables-save > /etc/iptables/rules.v4
  fi
  if command -v netfilter-persistent >/dev/null 2>&1; then
    netfilter-persistent save >/dev/null 2>&1 || true
  fi
fi

sleep 1
echo "=== SERVICE STATUS ==="
echo "intraservice-api: $(systemctl is-active intraservice-api)"
echo "nginx: $(systemctl is-active nginx)"
echo "=== PORTS ==="
ss -tlnp | grep -E ':80 |:8080 ' || true
echo "=== LOCAL HEALTH ==="
curl -sS -f http://127.0.0.1/api/health
echo ""
echo "=== LOCAL PWA HEAD ==="
curl -sS -I http://127.0.0.1/ | head -n 6
echo "=== LOCAL PORTAL HEAD ==="
curl -sS -I http://127.0.0.1/portal/ | head -n 6
echo "=== LOCAL LEAFLET HEAD ==="
curl -sS -I http://127.0.0.1/vendor/leaflet/leaflet.js | head -n 4
echo "=== LOCAL INTRA-API HEAD ==="
curl -sS -i --max-time 8 http://127.0.0.1/intra-api/api/user?getcurrentuserinfo=true | head -n 10
"""

    with tempfile.TemporaryDirectory(prefix="intra-deploy-") as tmp:
        tmp_dir = Path(tmp)
        bundle_path = tmp_dir / "intraservice-bundle.tar.gz"
        runtime_env_path = tmp_dir / "intraservice-runtime.env"
        askpass = make_askpass(tmp_dir, env_path)

        build_bundle(bundle_path)
        runtime_env_path.write_text(runtime_env_content, encoding="utf-8", newline="\n")

        print(f"Bundle built ({bundle_path.stat().st_size} bytes). Uploading to target host...")
        scp_file(cfg, askpass, bundle_path, "/tmp/intraservice-bundle.tar.gz")
        scp_file(cfg, askpass, runtime_env_path, "/tmp/intraservice-runtime.env")
        print("Running remote installation and verification...")
        ssh_sudo_script(cfg, askpass, remote_setup_script.replace("__SYNC_ENV__", "1" if sync_env else "0"))
        print("DEPLOY_COMPLETE")


if __name__ == "__main__":
    main()
