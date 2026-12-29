import base64
import hashlib
import os
import re
import secrets
import shlex
import shutil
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


def _to_msys_path(p: Path) -> str:
    raw = str(p).replace("\\", "/")
    if raw.startswith("/"):
        return raw
    try:
        raw = str(p.resolve()).replace("\\", "/")
    except OSError:
        raw = os.path.abspath(str(p)).replace("\\", "/")
    if len(raw) >= 2 and raw[1] == ":" and raw[0].isalpha():
        rest = raw[2:]
        if rest and not rest.startswith("/"):
            rest = "/" + rest
        return f"/{raw[0].lower()}{rest or '/'}"
    return raw


def _resolve_ssh_binary() -> tuple[str, bool]:
    if os.name != "nt":
        return ("ssh", False)
    candidates: list[Path] = []
    git_bin = shutil.which("git")
    if git_bin:
        git_path = Path(git_bin).resolve()
        for ancestor in (git_path.parent.parent, git_path.parent.parent.parent):
            candidates.append(ancestor / "usr" / "bin" / "ssh.exe")
    candidates.append(Path(r"C:\Program Files\Git\usr\bin\ssh.exe"))
    local_app_data = os.environ.get("LOCALAPPDATA") or str(Path.home() / "AppData" / "Local")
    candidates.append(Path(local_app_data) / "Programs" / "MinGit" / "usr" / "bin" / "ssh.exe")
    for ssh_path in candidates:
        if ssh_path.is_file():
            return (str(ssh_path), True)
    return ("ssh", False)


def _msys_has_sh(ssh_bin: str) -> bool:
    if not ssh_bin:
        return False
    ssh_path = Path(ssh_bin)
    if not ssh_path.is_absolute() and len(ssh_path.parts) == 1:
        resolved = shutil.which(ssh_bin)
        if not resolved:
            return False
        ssh_path = Path(resolved)
    return (ssh_path.parent / "sh.exe").is_file()


def make_askpass(
    temp_dir: Path,
    env_path: Path,
    is_msys: bool = False,
    ssh_bin: str = "ssh",
) -> str:
    py_exec = Path(sys.executable).resolve()
    env_resolved = env_path.resolve()
    py_script = temp_dir / "askpass.py"
    py_core = (
        "import sys\n"
        "from pathlib import Path\n"
        f"for line in Path({str(env_resolved)!r}).read_text(encoding='utf-8').splitlines():\n"
        "    key, sep, val = line.partition('=')\n"
        "    if sep and key.strip() == 'SERVER_SSH_PASSWORD':\n"
        "        sys.stdout.buffer.write((val.strip() + '\\n').encode('utf-8'))\n"
        "        break\n"
    )
    if is_msys:
        msys_py = _to_msys_path(py_exec)
        if _msys_has_sh(ssh_bin):
            py_script.write_text(py_core, encoding="utf-8", newline="\n")
            os.chmod(py_script, 0o600)
            sh_script = temp_dir / "askpass.sh"
            sh_script.write_text(
                f"#!/bin/sh\nexec {shlex.quote(msys_py)} {shlex.quote(_to_msys_path(py_script))}\n",
                encoding="utf-8",
                newline="\n",
            )
            os.chmod(sh_script, 0o700)
            return _to_msys_path(sh_script)
        if any(ch.isspace() for ch in msys_py):
            raise RuntimeError(
                f"MSYS ssh ({ssh_bin}) does not provide /bin/sh (MinGit) and Python path "
                f"contains whitespace ({msys_py!r}), which cannot be used in a #! shebang. "
                "Install Full Git for Windows (with usr/bin/sh.exe) or use a space-free Python path."
            )
        py_script.write_text(f"#!{msys_py}\n" + py_core, encoding="utf-8", newline="\n")
        os.chmod(py_script, 0o700)
        return _to_msys_path(py_script)

    py_script.write_text(py_core, encoding="utf-8", newline="\n")
    if os.name == "nt":
        cmd_script = temp_dir / "askpass.cmd"
        cmd_py = str(py_exec).replace("%", "%%")
        cmd_arg = str(py_script).replace("%", "%%")
        cmd_script.write_text(f'@echo off\n"{cmd_py}" "{cmd_arg}"\n', encoding="utf-8")
        return str(cmd_script)

    os.chmod(py_script, 0o600)
    sh_script = temp_dir / "askpass.sh"
    sh_script.write_text(
        f"#!/bin/sh\nexec {shlex.quote(str(py_exec))} {shlex.quote(str(py_script))}\n",
        encoding="utf-8",
        newline="\n",
    )
    os.chmod(sh_script, 0o700)
    return str(sh_script)


def ssh_env(askpass_path: str) -> dict:
    env = os.environ.copy()
    env["SSH_ASKPASS"] = str(askpass_path)
    env["SSH_ASKPASS_REQUIRE"] = "force"
    env["DISPLAY"] = "none"
    return env


def validate_ssh_port(raw) -> str:
    raw_str = "22" if raw is None else str(raw)
    if "\n" in raw_str or "\r" in raw_str:
        raise ValueError(f"Invalid SERVER_SSH_PORT value: {raw!r}")
    val = raw_str.strip()
    if not re.fullmatch(r"[0-9]{1,5}", val):
        raise ValueError(f"Invalid SERVER_SSH_PORT value: {raw!r}")
    port_num = int(val)
    if port_num < 1 or port_num > 65535:
        raise ValueError(f"SERVER_SSH_PORT out of range (1..65535): {raw!r}")
    return str(port_num)


def validate_ssh_user(raw) -> str:
    raw_str = "" if raw is None else str(raw)
    if "\n" in raw_str or "\r" in raw_str:
        raise ValueError(f"Invalid SERVER_SSH_USER value: {raw!r}")
    val = raw_str.strip()
    if not val or val.startswith("-") or not re.fullmatch(r"[A-Za-z0-9._-]{1,64}", val):
        raise ValueError(f"Invalid SERVER_SSH_USER value: {raw!r}")
    return val


def validate_ssh_host(raw) -> str:
    raw_str = "" if raw is None else str(raw)
    if "\n" in raw_str or "\r" in raw_str:
        raise ValueError(f"Invalid SERVER_HOST value: {raw!r}")
    val = raw_str.strip()
    if not val or val.startswith("-") or not re.fullmatch(r"[A-Za-z0-9._:-]{1,253}", val):
        raise ValueError(f"Invalid SERVER_HOST value: {raw!r}")
    return val


def validate_ssh_config(cfg: dict) -> tuple[str, str, str]:
    user = validate_ssh_user(cfg.get("SERVER_SSH_USER"))
    host = validate_ssh_host(cfg.get("SERVER_HOST"))
    port = validate_ssh_port(cfg.get("SERVER_SSH_PORT", "22"))
    return (user, host, port)


def common_ssh_opts(is_msys: bool = False) -> list:
    KNOWN_HOSTS_PATH.parent.mkdir(parents=True, exist_ok=True)
    known_hosts = _to_msys_path(KNOWN_HOSTS_PATH) if is_msys else str(KNOWN_HOSTS_PATH)
    return [
        "-o", "StrictHostKeyChecking=accept-new",
        "-o", f'UserKnownHostsFile "{known_hosts}"',
        "-o", "PreferredAuthentications=publickey,password,keyboard-interactive",
        "-o", "ConnectTimeout=15",
    ]


def upload_bytes_via_ssh(
    cfg: dict,
    askpass: str,
    payload: bytes,
    remote_path: str,
    ssh_bin: str = "ssh",
    is_msys: bool = False,
) -> str:
    user, host, port = validate_ssh_config(cfg)
    local_sha256 = hashlib.sha256(payload).hexdigest()
    target = f"{user}@{host}"
    quoted_remote = shlex.quote(remote_path)
    remote_cmd = (
        f"umask 077 && rm -f -- {quoted_remote} && "
        f"{{ cat > {quoted_remote} && sha256sum -- {quoted_remote} "
        f"|| {{ rc=$?; rm -f -- {quoted_remote}; exit \"$rc\"; }}; }}"
    )
    cmd = (
        [ssh_bin, "-T", "-p", port]
        + common_ssh_opts(is_msys=is_msys)
        + ["--", target, remote_cmd]
    )
    proc = subprocess.run(cmd, input=payload, env=ssh_env(askpass), capture_output=True)
    if proc.returncode != 0:
        sys.stderr.buffer.write(proc.stderr)
        raise RuntimeError(f"ssh upload failed for {remote_path} with code {proc.returncode}")
    remote_out = proc.stdout.decode("utf-8", errors="replace").strip()
    remote_digest = remote_out.split()[0].lower() if remote_out else ""
    if not remote_out.lower().startswith(local_sha256) or remote_digest != local_sha256:
        sys.stderr.buffer.write(proc.stderr)
        raise RuntimeError(
            f"ssh upload SHA-256 mismatch for {remote_path}: "
            f"expected {local_sha256}, got {remote_out!r}"
        )
    return local_sha256


def scp_file(
    cfg: dict,
    askpass: str,
    local_path: Path,
    remote_path: str,
    ssh_bin: str = "ssh",
    is_msys: bool = False,
) -> str:
    payload = local_path.read_bytes()
    return upload_bytes_via_ssh(
        cfg,
        askpass,
        payload,
        remote_path,
        ssh_bin=ssh_bin,
        is_msys=is_msys,
    )


def ssh_sudo_script(
    cfg: dict,
    askpass: str,
    script_text: str,
    ssh_bin: str = "ssh",
    is_msys: bool = False,
):
    user, host, port = validate_ssh_config(cfg)
    remote_script_path = f"/tmp/intraservice-setup-{secrets.token_hex(12)}.sh"
    script_bytes = script_text.encode("utf-8")
    script_sha256 = upload_bytes_via_ssh(
        cfg,
        askpass,
        script_bytes,
        remote_script_path,
        ssh_bin=ssh_bin,
        is_msys=is_msys,
    )
    target = f"{user}@{host}"
    quoted_script = shlex.quote(remote_script_path)
    quoted_sha = shlex.quote(script_sha256)
    remote_cmd = (
        "sudo -S -p '' bash -c "
        "'rc=0; echo \"$2  $1\" | sha256sum -c - >/dev/null && bash -euo pipefail \"$1\" || rc=$?; "
        "rm -f -- \"$1\"; exit \"$rc\"' "
        f"_ {quoted_script} {quoted_sha}; "
        f"rc=$?; rm -f -- {quoted_script}; exit \"$rc\""
    )
    cmd = (
        [ssh_bin, "-T", "-p", port]
        + common_ssh_opts(is_msys=is_msys)
        + ["--", target, remote_cmd]
    )
    stdin_data = (cfg["SERVER_SSH_PASSWORD"] + "\n").encode("utf-8")
    proc = subprocess.run(cmd, input=stdin_data, env=ssh_env(askpass), capture_output=True)
    sys.stdout.buffer.write(proc.stdout)
    sys.stderr.buffer.write(proc.stderr)
    if proc.returncode != 0:
        raise RuntimeError(f"remote deploy failed with code {proc.returncode}")


def sanitize_lan_host(raw: str) -> str:
    val = str(raw or "").strip()
    if not val:
        return ""
    if not re.fullmatch(r"[A-Za-z0-9.\-:]{1,128}", val):
        raise ValueError(f"Invalid SERVER_LAN_HOST value: {val}")
    return val


def render_remote_setup_script(
    *,
    skip_backup: bool,
    sync_env: bool,
    lan_host: str,
    runtime_env_b64: str,
    bundle_path: str,
    bundle_sha256: str,
) -> str:
    if not re.fullmatch(r"/[A-Za-z0-9._/-]{1,200}", bundle_path):
        raise ValueError(f"Invalid remote bundle_path: {bundle_path!r}")
    if not re.fullmatch(r"[0-9a-f]{64}", bundle_sha256):
        raise ValueError(f"Invalid bundle_sha256: {bundle_sha256!r}")
    if not re.fullmatch(r"[A-Za-z0-9+/=]+", runtime_env_b64):
        raise ValueError("Invalid runtime_env_b64 payload")

    remote_setup_template = """
set -euo pipefail
umask 022

SKIP_BACKUP="__SKIP_BACKUP__"
SYNC_ENV="__SYNC_ENV__"
LAN_HOST="__LAN_HOST__"
RUNTIME_ENV_B64="__RUNTIME_ENV_B64__"
BUNDLE_PATH="__BUNDLE_PATH__"
BUNDLE_SHA256="__BUNDLE_SHA256__"

RUNTIME_ENV_TMP=""
PREV_NGINX_BAK=""
PREV_NGINX_INC_BAK=""

cleanup_tmp() {
  for f in "${BUNDLE_PATH:-}" "${RUNTIME_ENV_TMP:-}" "${PREV_NGINX_BAK:-}" "${PREV_NGINX_INC_BAK:-}"; do
    [ -n "$f" ] && rm -f -- "$f" || true
  done
}
trap cleanup_tmp EXIT

NODE_BIN=""
for cand in "$(command -v node 2>/dev/null || true)" /usr/local/bin/node /usr/bin/node; do
  if [ -n "$cand" ] && [ -x "$cand" ]; then
    NODE_BIN="$cand"
    break
  fi
done
if [ -z "$NODE_BIN" ]; then
  echo "ERROR: Node.js binary not found (requires >= 22.5)" >&2
  exit 1
fi
NODE_VER=$($NODE_BIN -v | sed 's/^v//')
NODE_MAJOR=$(echo "$NODE_VER" | cut -d. -f1)
NODE_MINOR=$(echo "$NODE_VER" | cut -d. -f2)
if [ "$NODE_MAJOR" -lt 22 ] || { [ "$NODE_MAJOR" -eq 22 ] && [ "$NODE_MINOR" -lt 5 ]; }; then
  echo "ERROR: Node.js >= 22.5 required for node:sqlite (found v${NODE_VER} at ${NODE_BIN})" >&2
  exit 1
fi
echo "Using Node.js v${NODE_VER} at ${NODE_BIN}"

if ! id -u intraservice >/dev/null 2>&1; then
  useradd --system --no-create-home --shell /usr/sbin/nologin intraservice
fi

mkdir -p /opt/intraservice-mobile /opt/intraservice-mobile/releases /var/lib/intraservice-mobile /etc/intraservice-mobile /var/backups/intraservice-mobile
chown root:intraservice /opt/intraservice-mobile /opt/intraservice-mobile/releases /etc/intraservice-mobile
chmod 0755 /opt/intraservice-mobile /opt/intraservice-mobile/releases
chmod 750 /etc/intraservice-mobile
chown intraservice:intraservice /var/backups/intraservice-mobile
chmod 750 /var/backups/intraservice-mobile

DB_FILE="/var/lib/intraservice-mobile/intraservice-portal.db"
BACKUP_DIR="/var/backups/intraservice-mobile"
TS=$(date -u +%Y%m%d-%H%M%S)
if [ -f "$DB_FILE" ] && [ "$SKIP_BACKUP" != "1" ]; then
  BACKUP_FILE="${BACKUP_DIR}/intraservice-portal-${TS}.db"
  sudo -u intraservice "$NODE_BIN" -e "const { DatabaseSync } = require('node:sqlite'); const db = new DatabaseSync(process.argv[1]); db.exec('PRAGMA busy_timeout=5000;'); db.exec(\\"VACUUM INTO '\\" + process.argv[2].replace(/'/g, \\"''\\") + \\"'\\"); db.close();" "$DB_FILE" "$BACKUP_FILE"
  if [ ! -f "$BACKUP_FILE" ] || [ ! -s "$BACKUP_FILE" ]; then
    echo "ERROR: Pre-deploy SQLite backup failed (use --skip-backup to override)" >&2
    exit 1
  fi
  chmod 640 "$BACKUP_FILE"
  echo "Pre-deploy DB backup created: $(basename "$BACKUP_FILE")"
  ls -1t "${BACKUP_DIR}"/intraservice-portal-*.db 2>/dev/null | tail -n +15 | xargs -r rm -f
fi

RUNTIME_ENV_TMP=$(umask 077 && mktemp /tmp/intraservice-runtime.env.XXXXXXXXXX)
chmod 600 "$RUNTIME_ENV_TMP"
printf '%s' "$RUNTIME_ENV_B64" | base64 -d > "$RUNTIME_ENV_TMP"

if [ ! -f "$BUNDLE_PATH" ] || [ -L "$BUNDLE_PATH" ]; then
  echo "ERROR: Invalid bundle file: $BUNDLE_PATH" >&2
  exit 1
fi
echo "${BUNDLE_SHA256}  ${BUNDLE_PATH}" | sha256sum -c -

REL_DIR="/opt/intraservice-mobile/releases/${TS}"
umask 022
rm -rf "$REL_DIR"
mkdir -p "$REL_DIR"
tar -xzf "$BUNDLE_PATH" -C "$REL_DIR"
rm -f -- "$BUNDLE_PATH"

chown root:intraservice /opt/intraservice-mobile /opt/intraservice-mobile/releases
chown -R root:intraservice "$REL_DIR"
chmod -R go-w,a+rX "$REL_DIR"
chmod 0755 /opt/intraservice-mobile /opt/intraservice-mobile/releases "$REL_DIR"

resolve_prev_target() {
  local link_path="$1"
  local resolved=""
  if [ -L "$link_path" ]; then
    resolved=$(readlink -f "$link_path" 2>/dev/null || true)
    if [ -n "$resolved" ] && [ "$resolved" != "$link_path" ] && [ -d "$resolved" ]; then
      printf '%s\\n' "$resolved"
    fi
  fi
}

PREV_APP=$(resolve_prev_target /opt/intraservice-mobile/app)
PREV_SERVER=$(resolve_prev_target /opt/intraservice-mobile/server)
PREV_PWA=$(resolve_prev_target /opt/intraservice-mobile/pwa)
HAD_PREV_NGINX="0"
HAD_PREV_NGINX_INC="0"
if [ -f /etc/nginx/sites-available/intraservice-mobile ]; then
  PREV_NGINX_BAK=$(umask 077 && mktemp "/tmp/intraservice-nginx-prev-${TS}.conf.XXXXXX")
  cp /etc/nginx/sites-available/intraservice-mobile "$PREV_NGINX_BAK"
  chmod 600 "$PREV_NGINX_BAK"
  HAD_PREV_NGINX="1"
fi
if [ -f /etc/nginx/nginx.common.inc ]; then
  PREV_NGINX_INC_BAK=$(umask 077 && mktemp "/tmp/intraservice-nginx-inc-prev-${TS}.inc.XXXXXX")
  cp /etc/nginx/nginx.common.inc "$PREV_NGINX_INC_BAK"
  chmod 600 "$PREV_NGINX_INC_BAK"
  HAD_PREV_NGINX_INC="1"
fi

SWITCHED="0"
rollback_release() {
  local rc=$?
  if [ "$SWITCHED" = "1" ]; then
    echo "ERROR: Healthcheck or restart failed (exit=${rc}). Rolling back to previous release..." >&2
    if [ -n "$PREV_APP" ] && [ "$PREV_APP" != "/opt/intraservice-mobile/app" ] && [ -d "$PREV_APP" ]; then
      ln -sfn "$PREV_APP" /opt/intraservice-mobile/app
    fi
    if [ -n "$PREV_SERVER" ] && [ "$PREV_SERVER" != "/opt/intraservice-mobile/server" ] && [ -d "$PREV_SERVER" ]; then
      ln -sfn "$PREV_SERVER" /opt/intraservice-mobile/server
    fi
    if [ -n "$PREV_PWA" ] && [ "$PREV_PWA" != "/opt/intraservice-mobile/pwa" ] && [ -d "$PREV_PWA" ]; then
      ln -sfn "$PREV_PWA" /opt/intraservice-mobile/pwa
    fi
    chown -h root:intraservice /opt/intraservice-mobile/app /opt/intraservice-mobile/server /opt/intraservice-mobile/pwa 2>/dev/null || true
    if [ "$HAD_PREV_NGINX" = "1" ] && [ -f "$PREV_NGINX_BAK" ]; then
      cp "$PREV_NGINX_BAK" /etc/nginx/sites-available/intraservice-mobile
      chmod 644 /etc/nginx/sites-available/intraservice-mobile
      ln -sf /etc/nginx/sites-available/intraservice-mobile /etc/nginx/sites-enabled/intraservice-mobile
    fi
    if [ "$HAD_PREV_NGINX_INC" = "1" ] && [ -f "$PREV_NGINX_INC_BAK" ]; then
      cp "$PREV_NGINX_INC_BAK" /etc/nginx/nginx.common.inc
      chmod 644 /etc/nginx/nginx.common.inc
    fi
    nginx -t >/dev/null 2>&1 || true
    systemctl daemon-reload >/dev/null 2>&1 || true
    systemctl restart intraservice-api >/dev/null 2>&1 || true
    systemctl restart nginx >/dev/null 2>&1 || true
  fi
  cleanup_tmp
  exit "$rc"
}
trap rollback_release ERR

atomic_swap() {
  local link_path="$1"
  local target_path="$2"
  local prev_var="${3:-}"
  local tmp_link="${link_path}.tmp-${TS}"
  local prev_backup="${link_path}.prev-${TS}"
  ln -sfn "$target_path" "$tmp_link"
  if [ -d "$link_path" ] && [ ! -L "$link_path" ]; then
    if [ -e "$prev_backup" ]; then
      prev_backup="${link_path}.prev-${TS}-$$"
    fi
    mv "$link_path" "$prev_backup"
    if [ -n "$prev_var" ]; then
      printf -v "$prev_var" '%s' "$prev_backup"
    fi
    if [ "${PREV_APP:-}" = "$link_path" ]; then
      PREV_APP="$prev_backup"
    fi
    if [ "${PREV_SERVER:-}" = "$link_path" ]; then
      PREV_SERVER="$prev_backup"
    fi
    if [ "${PREV_PWA:-}" = "$link_path" ]; then
      PREV_PWA="$prev_backup"
    fi
  fi
  mv -Tf "$tmp_link" "$link_path"
}

SWITCHED="1"
atomic_swap /opt/intraservice-mobile/app "${REL_DIR}/server" PREV_APP
atomic_swap /opt/intraservice-mobile/server "${REL_DIR}/server" PREV_SERVER
atomic_swap /opt/intraservice-mobile/pwa "${REL_DIR}/pwa" PREV_PWA
chown -h root:intraservice /opt/intraservice-mobile/app /opt/intraservice-mobile/server /opt/intraservice-mobile/pwa

if [ ! -f /etc/intraservice-mobile/server.env ] || [ "$SYNC_ENV" = "1" ]; then
  mv "$RUNTIME_ENV_TMP" /etc/intraservice-mobile/server.env
else
  NEW_TK=$(grep '^TELEMETRY_KEY=' "$RUNTIME_ENV_TMP" | head -n 1 | cut -d= -f2- || true)
  rm -f -- "$RUNTIME_ENV_TMP"
  CUR_TK=$(grep '^TELEMETRY_KEY=' /etc/intraservice-mobile/server.env | head -n 1 | cut -d= -f2- || true)
  if [ -n "$NEW_TK" ] && [ -z "$CUR_TK" ]; then
    if grep -q '^TELEMETRY_KEY=' /etc/intraservice-mobile/server.env; then
      (umask 077 && sed -i "s|^TELEMETRY_KEY=.*|TELEMETRY_KEY=${NEW_TK}|" /etc/intraservice-mobile/server.env)
    else
      printf '\\nTELEMETRY_KEY=%s\\n' "$NEW_TK" >> /etc/intraservice-mobile/server.env
    fi
    echo "Backfilled empty TELEMETRY_KEY in remote server.env"
  fi
fi
chown root:intraservice /etc/intraservice-mobile/server.env
chmod 640 /etc/intraservice-mobile/server.env

chown -R intraservice:intraservice /var/lib/intraservice-mobile
chmod 750 /var/lib/intraservice-mobile

rm -f /etc/logrotate.d/intraservice-mobile
mkdir -p /etc/systemd/journald.conf.d
chmod 0755 /etc/systemd/journald.conf.d
cat >/etc/systemd/journald.conf.d/intraservice-mobile.conf <<'EOF'
[Journal]
SystemMaxUse=200M
MaxRetentionSec=14day
EOF
chmod 644 /etc/systemd/journald.conf.d/intraservice-mobile.conf
systemctl restart systemd-journald >/dev/null 2>&1 || true

cat >/usr/local/bin/intraservice-db-backup.sh <<EOF
#!/usr/bin/env bash
set -euo pipefail
DB_FILE="/var/lib/intraservice-mobile/intraservice-portal.db"
BACKUP_DIR="/var/backups/intraservice-mobile"
[ -f "\\$DB_FILE" ] || exit 0
TS=\\$(date -u +%Y%m%d-%H%M%S)
BACKUP_FILE="\\${BACKUP_DIR}/intraservice-portal-\\${TS}.db"
"${NODE_BIN}" -e "const { DatabaseSync } = require('node:sqlite'); const db = new DatabaseSync(process.argv[1]); db.exec('PRAGMA busy_timeout=5000;'); db.exec(\\"VACUUM INTO '\\" + process.argv[2].replace(/'/g, \\"''\\") + \\"'\\"); db.close();" "\\$DB_FILE" "\\$BACKUP_FILE"
chmod 640 "\\$BACKUP_FILE"
ls -1t "\\${BACKUP_DIR}"/intraservice-portal-*.db 2>/dev/null | tail -n +15 | xargs -r rm -f
EOF
chown root:intraservice /usr/local/bin/intraservice-db-backup.sh
chmod 750 /usr/local/bin/intraservice-db-backup.sh

cat >/etc/systemd/system/intraservice-db-backup.service <<'EOF'
[Unit]
Description=Daily SQLite VACUUM INTO backup for IntraService Mobile

[Service]
Type=oneshot
User=intraservice
Group=intraservice
ExecStart=/usr/local/bin/intraservice-db-backup.sh
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ReadWritePaths=/var/backups/intraservice-mobile
ReadOnlyPaths=/var/lib/intraservice-mobile
EOF
chmod 644 /etc/systemd/system/intraservice-db-backup.service

cat >/etc/systemd/system/intraservice-db-backup.timer <<'EOF'
[Unit]
Description=Run IntraService Mobile SQLite backup daily

[Timer]
OnCalendar=daily
RandomizedDelaySec=15m
Persistent=true

[Install]
WantedBy=timers.target
EOF
chmod 644 /etc/systemd/system/intraservice-db-backup.timer

cat >/etc/systemd/system/intraservice-api.service <<EOF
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
ExecStart=${NODE_BIN} /opt/intraservice-mobile/server/src/server.js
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
chmod 644 /etc/systemd/system/intraservice-api.service

cp /opt/intraservice-mobile/server/nginx/nginx.common.inc /etc/nginx/nginx.common.inc
chmod 644 /etc/nginx/nginx.common.inc
cp /opt/intraservice-mobile/server/nginx/nginx.port80.conf /etc/nginx/sites-available/intraservice-mobile
if [ -n "$LAN_HOST" ]; then
  sed -i "s|server_name intraservice-mobile\\.lantaservice\\.ru _;|server_name intraservice-mobile.lantaservice.ru ${LAN_HOST} _;|" /etc/nginx/sites-available/intraservice-mobile
fi
chmod 644 /etc/nginx/sites-available/intraservice-mobile
ln -sf /etc/nginx/sites-available/intraservice-mobile /etc/nginx/sites-enabled/intraservice-mobile
rm -f /etc/nginx/sites-enabled/default

nginx -t
systemctl daemon-reload
systemctl enable intraservice-api
systemctl restart intraservice-api
systemctl enable --now intraservice-db-backup.timer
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
curl -sS -f http://127.0.0.1/api/health
echo ""

trap - ERR
cleanup_tmp
ls -1dt /opt/intraservice-mobile/releases/* 2>/dev/null | tail -n +6 | xargs -r rm -rf
ls -1dt /opt/intraservice-mobile/*.prev-* 2>/dev/null | tail -n +2 | xargs -r rm -rf

echo "=== SERVICE STATUS ==="
echo "intraservice-api: $(systemctl is-active intraservice-api)"
echo "intraservice-db-backup.timer: $(systemctl is-active intraservice-db-backup.timer)"
echo "nginx: $(systemctl is-active nginx)"
echo "=== PORTS ==="
ss -tlnp | grep -E ':80 |:8080 ' || true
echo "=== LOCAL PWA HEAD ==="
curl -sS -I http://127.0.0.1/ | head -n 6
echo "=== LOCAL PORTAL HEAD ==="
curl -sS -I http://127.0.0.1/portal/ | head -n 6
echo "=== LOCAL LEAFLET HEAD ==="
curl -sS -I http://127.0.0.1/vendor/leaflet/leaflet.js | head -n 4
echo "=== LOCAL INTRA-API HEAD ==="
curl -sS -i --max-time 8 http://127.0.0.1/intra-api/api/user?getcurrentuserinfo=true | head -n 10
"""

    return (
        remote_setup_template
        .replace("__SKIP_BACKUP__", "1" if skip_backup else "0")
        .replace("__SYNC_ENV__", "1" if sync_env else "0")
        .replace("__LAN_HOST__", lan_host)
        .replace("__RUNTIME_ENV_B64__", runtime_env_b64)
        .replace("__BUNDLE_PATH__", bundle_path)
        .replace("__BUNDLE_SHA256__", bundle_sha256)
    )


def main():
    sync_env = "--sync-env" in sys.argv
    skip_backup = "--skip-backup" in sys.argv
    env_path = Path(os.environ.get("INTRASERVICE_SERVER_ENV") or DEFAULT_ENV_PATH)
    cfg = load_kv_file(env_path)
    validate_ssh_config(cfg)
    cfg = ensure_portal_secrets(env_path, cfg)

    domain = cfg.get("SERVER_PUBLIC_DOMAIN", "intraservice-mobile.lantaservice.ru")
    lan_host = sanitize_lan_host(cfg.get("SERVER_LAN_HOST", ""))

    runtime_lines = [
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
        f"GEO_RETENTION_DAYS={cfg.get('PORTAL_GEO_RETENTION_DAYS', '180')}",
        f"LOG_RETENTION_DAYS={cfg.get('PORTAL_LOG_RETENTION_DAYS', '90')}",
        f"EXTRA_SYSTEM_LOGINS={cfg.get('PORTAL_EXTRA_SYSTEM_LOGINS', '')}",
    ]
    if cfg.get("PORTAL_INTRA_SYNC_USERNAME") and cfg.get("PORTAL_INTRA_SYNC_PASSWORD"):
        runtime_lines.append(f"INTRA_SYNC_USERNAME={cfg['PORTAL_INTRA_SYNC_USERNAME']}")
        runtime_lines.append(f"INTRA_SYNC_PASSWORD={cfg['PORTAL_INTRA_SYNC_PASSWORD']}")
    runtime_env_content = "\n".join(runtime_lines) + "\n"
    runtime_env_b64 = base64.b64encode(runtime_env_content.encode("utf-8")).decode("ascii")

    ssh_bin, is_msys = _resolve_ssh_binary()
    remote_bundle_path = f"/tmp/intraservice-bundle-{secrets.token_hex(12)}.tar.gz"

    with tempfile.TemporaryDirectory(prefix="intra-deploy-") as tmp:
        tmp_dir = Path(tmp)
        bundle_path = tmp_dir / "intraservice-bundle.tar.gz"
        askpass = make_askpass(tmp_dir, env_path, is_msys=is_msys, ssh_bin=ssh_bin)

        build_bundle(bundle_path)

        print(f"Bundle built ({bundle_path.stat().st_size} bytes). Uploading to target host...")
        bundle_sha256 = scp_file(
            cfg,
            askpass,
            bundle_path,
            remote_bundle_path,
            ssh_bin=ssh_bin,
            is_msys=is_msys,
        )
        print(f"Bundle uploaded and verified (SHA-256: {bundle_sha256}).")

        remote_setup_script = render_remote_setup_script(
            skip_backup=skip_backup,
            sync_env=sync_env,
            lan_host=lan_host,
            runtime_env_b64=runtime_env_b64,
            bundle_path=remote_bundle_path,
            bundle_sha256=bundle_sha256,
        )

        print("Running remote installation and verification...")
        ssh_sudo_script(cfg, askpass, remote_setup_script, ssh_bin=ssh_bin, is_msys=is_msys)
        print("DEPLOY_COMPLETE")


if __name__ == "__main__":
    main()
