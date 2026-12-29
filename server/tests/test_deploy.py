import base64
import hashlib
import io
import os
import re
import shlex
import subprocess
import sys
import tempfile
import types
import unittest
from pathlib import Path, PurePosixPath
from unittest import mock

SERVER_DIR = Path(__file__).resolve().parent.parent
if str(SERVER_DIR) not in sys.path:
    sys.path.insert(0, str(SERVER_DIR))

import deploy  # noqa: E402


def _base_cfg(**overrides) -> dict:
    cfg = {
        "SERVER_HOST": "192.168.10.25",
        "SERVER_SSH_PORT": "2222",
        "SERVER_SSH_USER": "deploy_ops",
        "SERVER_SSH_PASSWORD": "SudoPassword!98765",
        "SERVER_PUBLIC_DOMAIN": "intraservice-mobile.example.ru",
        "PORTAL_SESSION_SECRET": "session-secret-alpha-12345",
        "PORTAL_ADMIN_USERNAME": "admin",
        "PORTAL_ADMIN_PASSWORD": "AdminPass!Secret54321",
        "PORTAL_TELEMETRY_KEY": "telemetry-key-beta-67890",
    }
    cfg.update(overrides)
    return cfg


class TestToMsysPath(unittest.TestCase):
    def test_converts_windows_drive_path(self):
        with mock.patch.object(Path, "resolve", return_value=Path(r"C:\Users\dev\script.py")):
            res = deploy._to_msys_path(Path(r"C:\Users\dev\script.py"))
        self.assertEqual(res, "/c/Users/dev/script.py")

    def test_converts_windows_path_with_spaces(self):
        p = Path(r"C:\Program Files\Python 3.13\python.exe")
        with mock.patch.object(Path, "resolve", return_value=p):
            res = deploy._to_msys_path(p)
        self.assertEqual(res, "/c/Program Files/Python 3.13/python.exe")

    def test_preserves_already_posix_path(self):
        self.assertEqual(deploy._to_msys_path(PurePosixPath("/tmp/askpass.sh")), "/tmp/askpass.sh")


class TestMakeAskpass(unittest.TestCase):
    def test_msys_with_sh_exe_quotes_spaces_in_executable_and_script(self):
        with tempfile.TemporaryDirectory(prefix="intra-test-") as td:
            root = Path(td)
            git_bin = root / "Git" / "usr" / "bin"
            git_bin.mkdir(parents=True)
            ssh_exe = git_bin / "ssh.exe"
            sh_exe = git_bin / "sh.exe"
            ssh_exe.write_bytes(b"")
            sh_exe.write_bytes(b"")

            work_dir = root / "space work dir"
            work_dir.mkdir()
            env_file = root / "server.env"
            env_file.write_text("SERVER_SSH_PASSWORD=My$Secret!Pass\n", encoding="utf-8")

            fake_py = r"C:\Program Files\Python 3.13\python.exe"
            with mock.patch.object(deploy.sys, "executable", fake_py):
                askpass = deploy.make_askpass(
                    work_dir,
                    env_file,
                    is_msys=True,
                    ssh_bin=str(ssh_exe),
                )

            sh_path = work_dir / "askpass.sh"
            py_path = work_dir / "askpass.py"
            self.assertTrue(sh_path.is_file())
            self.assertTrue(py_path.is_file())
            self.assertEqual(askpass, deploy._to_msys_path(sh_path))

            lines = sh_path.read_text(encoding="utf-8").splitlines()
            self.assertEqual(lines[0], "#!/bin/sh")
            expected_py_msys = deploy._to_msys_path(Path(fake_py).resolve())
            expected_script_msys = deploy._to_msys_path(py_path)
            self.assertEqual(
                lines[1],
                f"exec {shlex.quote(expected_py_msys)} {shlex.quote(expected_script_msys)}",
            )
            self.assertEqual(
                shlex.split(lines[1]),
                ["exec", expected_py_msys, expected_script_msys],
            )

            # Verify generated askpass.py prints the exact password without embedding it.
            self.assertNotIn("My$Secret!Pass", py_path.read_text(encoding="utf-8"))
            out = subprocess.run(
                [sys.executable, str(py_path)],
                capture_output=True,
                check=True,
            )
            self.assertEqual(out.stdout.decode("utf-8"), "My$Secret!Pass\n")

    def test_msys_without_sh_exe_mingit_uses_shebang_when_space_free(self):
        with tempfile.TemporaryDirectory(prefix="intra-test-") as td:
            root = Path(td)
            mingit_bin = root / "MinGit" / "usr" / "bin"
            mingit_bin.mkdir(parents=True)
            ssh_exe = mingit_bin / "ssh.exe"
            ssh_exe.write_bytes(b"")

            env_file = root / "server.env"
            env_file.write_text("SERVER_SSH_PASSWORD=secret123\n", encoding="utf-8")

            fake_py = r"C:\Python313\python.exe"
            with mock.patch.object(deploy.sys, "executable", fake_py):
                askpass = deploy.make_askpass(
                    root,
                    env_file,
                    is_msys=True,
                    ssh_bin=str(ssh_exe),
                )

            py_path = root / "askpass.py"
            self.assertFalse((root / "askpass.sh").exists())
            self.assertEqual(askpass, deploy._to_msys_path(py_path))
            first_line = py_path.read_text(encoding="utf-8").splitlines()[0]
            self.assertEqual(first_line, f"#!{deploy._to_msys_path(Path(fake_py).resolve())}")

    def test_msys_without_sh_exe_mingit_rejects_spaces_in_python_path(self):
        with tempfile.TemporaryDirectory(prefix="intra-test-") as td:
            root = Path(td)
            mingit_bin = root / "MinGit" / "usr" / "bin"
            mingit_bin.mkdir(parents=True)
            ssh_exe = mingit_bin / "ssh.exe"
            ssh_exe.write_bytes(b"")

            env_file = root / "server.env"
            env_file.write_text("SERVER_SSH_PASSWORD=secret123\n", encoding="utf-8")

            fake_py = r"C:\Program Files\Python313\python.exe"
            with mock.patch.object(deploy.sys, "executable", fake_py):
                with self.assertRaises(RuntimeError) as ctx:
                    deploy.make_askpass(
                        root,
                        env_file,
                        is_msys=True,
                        ssh_bin=str(ssh_exe),
                    )
            self.assertIn("whitespace", str(ctx.exception))

    def test_posix_quotes_dollar_metacharacters_safely(self):
        with tempfile.TemporaryDirectory(prefix="intra-test-") as td:
            root = Path(td)
            sub_dir = root / "dir$HOME"
            sub_dir.mkdir()
            env_file = root / "server.env"
            env_file.write_text("SERVER_SSH_PASSWORD=secret\n", encoding="utf-8")

            fake_py = str(root / "py$USER dir" / "python3")
            fake_os = types.SimpleNamespace(
                name="posix",
                chmod=os.chmod,
                environ=os.environ,
                path=os.path,
            )
            with (
                mock.patch.object(deploy, "os", fake_os),
                mock.patch.object(deploy.sys, "executable", fake_py),
            ):
                askpass = deploy.make_askpass(sub_dir, env_file, is_msys=False)

            sh_path = sub_dir / "askpass.sh"
            py_path = sub_dir / "askpass.py"
            self.assertEqual(askpass, str(sh_path))
            lines = sh_path.read_text(encoding="utf-8").splitlines()
            self.assertEqual(lines[0], "#!/bin/sh")

            expected_py = str(Path(fake_py).resolve())
            expected_script = str(py_path)
            self.assertEqual(
                lines[1],
                f"exec {shlex.quote(expected_py)} {shlex.quote(expected_script)}",
            )
            # Must use single quotes around $ metacharacters, never double quotes.
            self.assertNotIn('exec "', lines[1])
            self.assertIn("'", lines[1])
            self.assertEqual(shlex.split(lines[1]), ["exec", expected_py, expected_script])


class TestCommonSshOpts(unittest.TestCase):
    def test_creates_known_hosts_parent_and_quotes_path(self):
        with tempfile.TemporaryDirectory(prefix="intra-test-") as td:
            kh_path = Path(td) / "nested space dir" / "known_hosts"
            self.assertFalse(kh_path.parent.exists())
            with mock.patch.object(deploy, "KNOWN_HOSTS_PATH", kh_path):
                opts = deploy.common_ssh_opts(is_msys=False)
                msys_opts = deploy.common_ssh_opts(is_msys=True)

            self.assertTrue(kh_path.parent.is_dir())
            # OpenSSH 10.5p1 rejects `-o UserKnownHostsFile="..."` with
            # "command-line line 0: invalid quotes"; space-separated quoting
            # works for paths both with and without spaces.
            self.assertIn(f'UserKnownHostsFile "{kh_path}"', opts)
            self.assertIn(
                f'UserKnownHostsFile "{deploy._to_msys_path(kh_path)}"',
                msys_opts,
            )
            for opt in opts + msys_opts:
                self.assertFalse(
                    opt.startswith('UserKnownHostsFile="'),
                    f"OpenSSH 10.5p1 rejects '=' before quoted path: {opt!r}",
                )


class TestInputValidation(unittest.TestCase):
    def test_rejects_option_injection_and_invalid_ssh_user(self):
        bad_users = [
            "-oProxyCommand=id",
            "-root",
            "user;whoami",
            "user name",
            "user@host",
            "",
            None,
            "a" * 65,
            "root\nevil",
        ]
        for bad in bad_users:
            with self.subTest(user=bad):
                with self.assertRaises(ValueError):
                    deploy.validate_ssh_user(bad)

        self.assertEqual(deploy.validate_ssh_user("deploy_ops-01.prod"), "deploy_ops-01.prod")

    def test_rejects_invalid_ssh_ports(self):
        bad_ports = ["0", "70000", "65536", "abc", "-22", "", "22\n", "22;id", True]
        for bad in bad_ports:
            with self.subTest(port=bad):
                with self.assertRaises(ValueError):
                    deploy.validate_ssh_port(bad)

        self.assertEqual(deploy.validate_ssh_port("22"), "22")
        self.assertEqual(deploy.validate_ssh_port("1"), "1")
        self.assertEqual(deploy.validate_ssh_port("65535"), "65535")
        self.assertEqual(deploy.validate_ssh_port(2222), "2222")
        self.assertEqual(deploy.validate_ssh_port(None), "22")

    def test_rejects_invalid_ssh_host(self):
        bad_hosts = [
            "-oProxyCommand=calc",
            "-host.local",
            "host;whoami",
            "host name",
            "user@host",
            "",
            None,
            "a" * 254,
            "10.0.0.1\nid",
        ]
        for bad in bad_hosts:
            with self.subTest(host=bad):
                with self.assertRaises(ValueError):
                    deploy.validate_ssh_host(bad)

        self.assertEqual(deploy.validate_ssh_host("192.168.1.10"), "192.168.1.10")
        self.assertEqual(
            deploy.validate_ssh_host("intraservice-mobile.lantaservice.ru"),
            "intraservice-mobile.lantaservice.ru",
        )
        self.assertEqual(deploy.validate_ssh_host("2001:db8::1"), "2001:db8::1")

    def test_rejects_bad_config_before_invoking_subprocess(self):
        with tempfile.TemporaryDirectory(prefix="intra-test-") as td:
            payload_file = Path(td) / "data.bin"
            payload_file.write_bytes(b"hello")
            bad_cfg = _base_cfg(SERVER_SSH_USER="-oProxyCommand=calc")

            with mock.patch.object(deploy.subprocess, "run") as mock_run:
                with self.assertRaises(ValueError):
                    deploy.scp_file(bad_cfg, "/tmp/askpass", payload_file, "/tmp/x.bin")
                with self.assertRaises(ValueError):
                    deploy.ssh_sudo_script(bad_cfg, "/tmp/askpass", "echo hi\n")
                mock_run.assert_not_called()


class TestScpFile(unittest.TestCase):
    def test_scp_file_uses_umask_077_option_terminators_and_verifies_sha256(self):
        payload = b"intraservice-bundle-payload-bytes"
        expected_sha = hashlib.sha256(payload).hexdigest()
        cfg = _base_cfg()
        remote_path = "/tmp/intraservice-bundle-0123456789abcdef01234567.tar.gz"

        with tempfile.TemporaryDirectory(prefix="intra-test-") as td:
            local_file = Path(td) / "bundle.tar.gz"
            local_file.write_bytes(payload)
            kh_path = Path(td) / "known_hosts"

            fake_proc = subprocess.CompletedProcess(
                args=[],
                returncode=0,
                stdout=f"{expected_sha}  {remote_path}\n".encode("utf-8"),
                stderr=b"",
            )
            with (
                mock.patch.object(deploy, "KNOWN_HOSTS_PATH", kh_path),
                mock.patch.object(deploy.subprocess, "run", return_value=fake_proc) as mock_run,
            ):
                got_sha = deploy.scp_file(
                    cfg,
                    "/tmp/askpass.sh",
                    local_file,
                    remote_path,
                    ssh_bin="/usr/bin/ssh",
                    is_msys=False,
                )

        self.assertEqual(got_sha, expected_sha)
        mock_run.assert_called_once()
        cmd = mock_run.call_args.args[0]
        kwargs = mock_run.call_args.kwargs
        self.assertEqual(kwargs["input"], payload)
        self.assertEqual(cmd[0], "/usr/bin/ssh")
        self.assertIn("-T", cmd)
        sep_idx = cmd.index("--")
        self.assertLess(cmd.index("-T"), sep_idx)
        self.assertEqual(cmd[sep_idx + 1], f"{cfg['SERVER_SSH_USER']}@{cfg['SERVER_HOST']}")
        remote_cmd = cmd[sep_idx + 2]
        quoted_remote = shlex.quote(remote_path)
        self.assertTrue(remote_cmd.startswith(f"umask 077 && rm -f -- {quoted_remote} && {{ "))
        self.assertIn(f"cat > {quoted_remote} && sha256sum -- {quoted_remote}", remote_cmd)
        self.assertIn(
            f'|| {{ rc=$?; rm -f -- {quoted_remote}; exit "$rc"; }}; }}',
            remote_cmd,
        )

    def test_scp_file_raises_on_sha256_mismatch(self):
        cfg = _base_cfg()
        with tempfile.TemporaryDirectory(prefix="intra-test-") as td:
            local_file = Path(td) / "bundle.tar.gz"
            local_file.write_bytes(b"real-bytes")
            kh_path = Path(td) / "known_hosts"

            wrong_sha = "0" * 64
            fake_proc = subprocess.CompletedProcess(
                args=[],
                returncode=0,
                stdout=f"{wrong_sha}  /tmp/x.tar.gz\n".encode("utf-8"),
                stderr=b"",
            )
            with (
                mock.patch.object(deploy, "KNOWN_HOSTS_PATH", kh_path),
                mock.patch.object(deploy.subprocess, "run", return_value=fake_proc),
            ):
                with self.assertRaises(RuntimeError) as ctx:
                    deploy.scp_file(cfg, "/tmp/askpass", local_file, "/tmp/x.tar.gz")
        self.assertIn("SHA-256 mismatch", str(ctx.exception))

    def test_scp_file_raises_on_nonzero_returncode(self):
        cfg = _base_cfg()
        with tempfile.TemporaryDirectory(prefix="intra-test-") as td:
            local_file = Path(td) / "bundle.tar.gz"
            local_file.write_bytes(b"real-bytes")
            kh_path = Path(td) / "known_hosts"

            fake_proc = subprocess.CompletedProcess(
                args=[],
                returncode=255,
                stdout=b"",
                stderr=b"Permission denied\n",
            )
            err_buf = io.BytesIO()
            with (
                mock.patch.object(deploy, "KNOWN_HOSTS_PATH", kh_path),
                mock.patch.object(deploy.subprocess, "run", return_value=fake_proc),
                mock.patch.object(deploy.sys, "stderr", types.SimpleNamespace(buffer=err_buf)),
            ):
                with self.assertRaises(RuntimeError) as ctx:
                    deploy.scp_file(cfg, "/tmp/askpass", local_file, "/tmp/x.tar.gz")
        self.assertIn("code 255", str(ctx.exception))
        self.assertIn(b"Permission denied", err_buf.getvalue())


class TestSshSudoScript(unittest.TestCase):
    def test_uploads_script_uses_dash_T_and_never_puts_secrets_in_argv(self):
        cfg = _base_cfg()
        secret_session = cfg["PORTAL_SESSION_SECRET"]
        secret_admin = cfg["PORTAL_ADMIN_PASSWORD"]
        secret_telemetry = cfg["PORTAL_TELEMETRY_KEY"]
        secret_sudo = cfg["SERVER_SSH_PASSWORD"]
        env_b64 = base64.b64encode(
            f"SESSION_SECRET={secret_session}\nADMIN_PASSWORD={secret_admin}\n".encode("utf-8")
        ).decode("ascii")
        script_text = (
            "#!/usr/bin/env bash\n"
            f'RUNTIME_ENV_B64="{env_b64}"\n'
            f'TELEMETRY_KEY="{secret_telemetry}"\n'
            "echo deploy-ok\n"
        )
        script_bytes = script_text.encode("utf-8")
        expected_script_sha = hashlib.sha256(script_bytes).hexdigest()
        script_b64 = base64.b64encode(script_bytes).decode("ascii")

        calls = []

        def fake_run(cmd, **kwargs):
            calls.append((cmd, kwargs))
            if len(calls) == 1:
                self.assertEqual(kwargs["input"], script_bytes)
                return subprocess.CompletedProcess(
                    args=cmd,
                    returncode=0,
                    stdout=f"{expected_script_sha}  /tmp/setup.sh\n".encode("utf-8"),
                    stderr=b"",
                )
            return subprocess.CompletedProcess(
                args=cmd,
                returncode=0,
                stdout=b"deploy-ok\n",
                stderr=b"",
            )

        with tempfile.TemporaryDirectory(prefix="intra-test-") as td:
            kh_path = Path(td) / "known_hosts"
            out_buf = io.BytesIO()
            err_buf = io.BytesIO()
            with (
                mock.patch.object(deploy, "KNOWN_HOSTS_PATH", kh_path),
                mock.patch.object(deploy.subprocess, "run", side_effect=fake_run),
                mock.patch.object(deploy.sys, "stdout", types.SimpleNamespace(buffer=out_buf)),
                mock.patch.object(deploy.sys, "stderr", types.SimpleNamespace(buffer=err_buf)),
            ):
                deploy.ssh_sudo_script(
                    cfg,
                    "/tmp/askpass.sh",
                    script_text,
                    ssh_bin="/usr/bin/ssh",
                    is_msys=False,
                )
        self.assertEqual(out_buf.getvalue(), b"deploy-ok\n")

        self.assertEqual(len(calls), 2)
        forbidden = [
            secret_session,
            secret_admin,
            secret_telemetry,
            secret_sudo,
            env_b64,
            script_b64,
        ]
        for idx, (cmd, _kwargs) in enumerate(calls):
            joined_argv = " ".join(cmd)
            self.assertIn("-T", cmd, f"call {idx} missing -T")
            sep_idx = cmd.index("--")
            self.assertLess(cmd.index("-T"), sep_idx)
            self.assertEqual(cmd[sep_idx + 1], f"{cfg['SERVER_SSH_USER']}@{cfg['SERVER_HOST']}")
            for secret in forbidden:
                self.assertNotIn(secret, joined_argv, f"secret leaked in call {idx} argv")

        # Call 1: upload randomized /tmp/intraservice-setup-<24hex>.sh with umask 077.
        upload_remote_cmd = calls[0][0][-1]
        self.assertTrue(upload_remote_cmd.startswith("umask 077 && rm -f -- "))
        m = re.search(r"/tmp/intraservice-setup-[0-9a-f]{24}\.sh", upload_remote_cmd)
        self.assertIsNotNone(m, f"randomized remote script path missing: {upload_remote_cmd}")
        remote_script_path = m.group(0)
        self.assertIn("sha256sum -- ", upload_remote_cmd)

        # Call 2: execute via sudo -S with root-side SHA-256 verification and guaranteed cleanup.
        exec_remote_cmd = calls[1][0][-1]
        self.assertIn("sudo -S -p '' bash -c", exec_remote_cmd)
        self.assertIn("sha256sum -c -", exec_remote_cmd)
        self.assertIn('bash -euo pipefail "$1"', exec_remote_cmd)
        self.assertIn('rm -f -- "$1"', exec_remote_cmd)
        self.assertIn(remote_script_path, exec_remote_cmd)
        self.assertIn(expected_script_sha, exec_remote_cmd)
        self.assertEqual(calls[1][1]["input"], (secret_sudo + "\n").encode("utf-8"))

    def test_raises_when_remote_sudo_fails(self):
        cfg = _base_cfg()
        script_text = "echo fail\n"
        script_sha = hashlib.sha256(script_text.encode("utf-8")).hexdigest()
        side_effects = [
            subprocess.CompletedProcess([], 0, f"{script_sha}  /tmp/s.sh\n".encode(), b""),
            subprocess.CompletedProcess([], 1, b"", b"boom\n"),
        ]
        with tempfile.TemporaryDirectory(prefix="intra-test-") as td:
            kh_path = Path(td) / "known_hosts"
            out_buf = io.BytesIO()
            err_buf = io.BytesIO()
            with (
                mock.patch.object(deploy, "KNOWN_HOSTS_PATH", kh_path),
                mock.patch.object(deploy.subprocess, "run", side_effect=side_effects),
                mock.patch.object(deploy.sys, "stdout", types.SimpleNamespace(buffer=out_buf)),
                mock.patch.object(deploy.sys, "stderr", types.SimpleNamespace(buffer=err_buf)),
            ):
                with self.assertRaises(RuntimeError) as ctx:
                    deploy.ssh_sudo_script(cfg, "/tmp/askpass", script_text)
        self.assertIn("code 1", str(ctx.exception))
        self.assertIn(b"boom", err_buf.getvalue())


class TestRemoteSetupTemplateAndMain(unittest.TestCase):
    def test_render_remote_setup_script_verifies_sha_before_tar_and_cleans_in_trap(self):
        bundle_path = "/tmp/intraservice-bundle-0123456789abcdef01234567.tar.gz"
        bundle_sha = "a" * 64
        env_b64 = base64.b64encode(b"PORT=8080\n").decode("ascii")

        script = deploy.render_remote_setup_script(
            skip_backup=False,
            sync_env=True,
            lan_host="10.20.30.40",
            runtime_env_b64=env_b64,
            bundle_path=bundle_path,
            bundle_sha256=bundle_sha,
        )

        self.assertIn(f'BUNDLE_PATH="{bundle_path}"', script)
        self.assertIn(f'BUNDLE_SHA256="{bundle_sha}"', script)
        self.assertNotIn("/tmp/intraservice-bundle.tar.gz", script)
        self.assertIn("trap cleanup_tmp EXIT", script)

        symlink_guard = '[ ! -f "$BUNDLE_PATH" ] || [ -L "$BUNDLE_PATH" ]'
        self.assertIn(symlink_guard, script)

        guard_pos = script.index(symlink_guard)
        verify_pos = script.index('echo "${BUNDLE_SHA256}  ${BUNDLE_PATH}" | sha256sum -c -')
        tar_pos = script.index('tar -xzf "$BUNDLE_PATH" -C "$REL_DIR"')
        self.assertLess(guard_pos, verify_pos)
        self.assertLess(verify_pos, tar_pos)

    def test_render_remote_setup_script_sets_safe_umask_and_explicit_permissions(self):
        bundle_path = "/tmp/intraservice-bundle-0123456789abcdef01234567.tar.gz"
        bundle_sha = "b" * 64
        env_b64 = base64.b64encode(b"PORT=8080\n").decode("ascii")

        script = deploy.render_remote_setup_script(
            skip_backup=False,
            sync_env=True,
            lan_host="10.20.30.40",
            runtime_env_b64=env_b64,
            bundle_path=bundle_path,
            bundle_sha256=bundle_sha,
        )

        # Global umask must be 022 (never global umask 077) so dirs/units/nginx are readable.
        self.assertIsNone(
            re.search(r"(?m)^\s*umask\s+077\s*$", script),
            "remote setup script must not set global umask 077",
        )
        self.assertIsNotNone(re.search(r"(?m)^\s*umask\s+022\s*$", script))

        # umask 022 must precede mkdir -p "$REL_DIR" and explicit 0755 must cover release dirs.
        rel_mkdir_pos = script.index('mkdir -p "$REL_DIR"')
        umask_before_rel = script.rfind("umask 022", 0, rel_mkdir_pos)
        self.assertNotEqual(umask_before_rel, -1)
        self.assertIn(
            'chmod 0755 /opt/intraservice-mobile /opt/intraservice-mobile/releases "$REL_DIR"',
            script,
        )

        # Secret and backup temp files keep strict 0600 permissions + umask 077 creation.
        self.assertIn("umask 077 && mktemp /tmp/intraservice-runtime.env.XXXXXXXXXX", script)
        self.assertIn('chmod 600 "$RUNTIME_ENV_TMP"', script)
        self.assertIn('chmod 600 "$PREV_NGINX_BAK"', script)
        self.assertIn('chmod 600 "$PREV_NGINX_INC_BAK"', script)

        # Runtime env and DB backups keep strict 0640 permissions.
        self.assertIn("chmod 640 /etc/intraservice-mobile/server.env", script)
        self.assertIn('chmod 640 "$BACKUP_FILE"', script)

        # Systemd units, journald drop-in, and nginx configs must explicitly get mode 644.
        for path in (
            "/etc/systemd/system/intraservice-api.service",
            "/etc/systemd/system/intraservice-db-backup.service",
            "/etc/systemd/system/intraservice-db-backup.timer",
            "/etc/systemd/journald.conf.d/intraservice-mobile.conf",
            "/etc/nginx/nginx.common.inc",
            "/etc/nginx/sites-available/intraservice-mobile",
        ):
            self.assertIn(f"chmod 644 {path}", script)

        # Nginx site chmod 644 must run after sed -i so LAN_HOST substitution cannot alter mode.
        sed_pos = script.index("server_name intraservice-mobile\\.lantaservice\\.ru")
        nginx_chmod_after_sed = script.find(
            "chmod 644 /etc/nginx/sites-available/intraservice-mobile",
            sed_pos,
        )
        self.assertNotEqual(nginx_chmod_after_sed, -1)

    def test_render_remote_setup_script_prevents_self_referential_symlink_rollback(self):
        bundle_path = "/tmp/intraservice-bundle-0123456789abcdef01234567.tar.gz"
        bundle_sha = "c" * 64
        env_b64 = base64.b64encode(b"PORT=8080\n").decode("ascii")

        script = deploy.render_remote_setup_script(
            skip_backup=False,
            sync_env=False,
            lan_host="",
            runtime_env_b64=env_b64,
            bundle_path=bundle_path,
            bundle_sha256=bundle_sha,
        )

        # Must resolve previous targets only via symlink-checked helper, never raw readlink -f.
        self.assertIn("resolve_prev_target()", script)
        self.assertIn('if [ -L "$link_path" ]; then', script)
        self.assertIn('[ -n "$resolved" ] && [ "$resolved" != "$link_path" ] && [ -d "$resolved" ]', script)
        self.assertIn("PREV_APP=$(resolve_prev_target /opt/intraservice-mobile/app)", script)
        self.assertIn("PREV_SERVER=$(resolve_prev_target /opt/intraservice-mobile/server)", script)
        self.assertIn("PREV_PWA=$(resolve_prev_target /opt/intraservice-mobile/pwa)", script)
        self.assertNotIn("PREV_SERVER=$(readlink -f", script)

        # atomic_swap must preserve .prev-${TS} path as rollback target when moving a real directory.
        self.assertIn('local prev_backup="${link_path}.prev-${TS}"', script)
        self.assertIn('mv "$link_path" "$prev_backup"', script)
        self.assertIn('printf -v "$prev_var" \'%s\' "$prev_backup"', script)
        self.assertIn('atomic_swap /opt/intraservice-mobile/app "${REL_DIR}/server" PREV_APP', script)
        self.assertIn('atomic_swap /opt/intraservice-mobile/server "${REL_DIR}/server" PREV_SERVER', script)
        self.assertIn('atomic_swap /opt/intraservice-mobile/pwa "${REL_DIR}/pwa" PREV_PWA', script)

        # rollback_release must strictly guard every ln -sfn against self-referential symlinks.
        self.assertIn(
            'if [ -n "$PREV_APP" ] && [ "$PREV_APP" != "/opt/intraservice-mobile/app" ] && [ -d "$PREV_APP" ]; then',
            script,
        )
        self.assertIn(
            'if [ -n "$PREV_SERVER" ] && [ "$PREV_SERVER" != "/opt/intraservice-mobile/server" ] && [ -d "$PREV_SERVER" ]; then',
            script,
        )
        self.assertIn(
            'if [ -n "$PREV_PWA" ] && [ "$PREV_PWA" != "/opt/intraservice-mobile/pwa" ] && [ -d "$PREV_PWA" ]; then',
            script,
        )

    def test_render_remote_setup_script_rejects_invalid_bundle_path(self):
        valid_sha = "a" * 64
        valid_env_b64 = base64.b64encode(b"PORT=8080\n").decode("ascii")
        bad_paths = [
            "",
            "tmp/intraservice-bundle.tar.gz",
            "/tmp/bundle;id",
            "/tmp/bundle$(id).tar.gz",
            "/tmp/bundle with space.tar.gz",
            '/tmp/bundle"quote.tar.gz',
            "/tmp/bundle\nid",
            "/" + "a" * 201,
        ]
        for bad_path in bad_paths:
            with self.subTest(bundle_path=bad_path):
                with self.assertRaises(ValueError):
                    deploy.render_remote_setup_script(
                        skip_backup=False,
                        sync_env=False,
                        lan_host="",
                        runtime_env_b64=valid_env_b64,
                        bundle_path=bad_path,
                        bundle_sha256=valid_sha,
                    )

    def test_render_remote_setup_script_rejects_invalid_bundle_sha256(self):
        valid_path = "/tmp/intraservice-bundle-0123456789abcdef01234567.tar.gz"
        valid_env_b64 = base64.b64encode(b"PORT=8080\n").decode("ascii")
        bad_shas = [
            "",
            "a" * 63,
            "a" * 65,
            "A" * 64,
            "g" * 64,
            "a" * 63 + ";",
            "a" * 64 + "\n",
        ]
        for bad_sha in bad_shas:
            with self.subTest(bundle_sha256=bad_sha):
                with self.assertRaises(ValueError):
                    deploy.render_remote_setup_script(
                        skip_backup=False,
                        sync_env=False,
                        lan_host="",
                        runtime_env_b64=valid_env_b64,
                        bundle_path=valid_path,
                        bundle_sha256=bad_sha,
                    )

    def test_render_remote_setup_script_rejects_invalid_runtime_env_b64(self):
        valid_path = "/tmp/intraservice-bundle-0123456789abcdef01234567.tar.gz"
        valid_sha = "a" * 64
        bad_envs = [
            "",
            "abc;whoami",
            "abc$(id)",
            'abc"def',
            "abc def",
            "abc\ndef",
            "not_base64!",
        ]
        for bad_env in bad_envs:
            with self.subTest(runtime_env_b64=bad_env):
                with self.assertRaises(ValueError):
                    deploy.render_remote_setup_script(
                        skip_backup=False,
                        sync_env=False,
                        lan_host="",
                        runtime_env_b64=bad_env,
                        bundle_path=valid_path,
                        bundle_sha256=valid_sha,
                    )

    def test_main_uploads_randomized_bundle_and_keeps_all_secrets_out_of_argv(self):
        cfg = _base_cfg()
        bundle_bytes = b"fake-gzip-tar-content-for-main-test"
        expected_bundle_sha = hashlib.sha256(bundle_bytes).hexdigest()
        calls = []

        def fake_build_bundle(path: Path):
            path.write_bytes(bundle_bytes)

        def fake_run(cmd, **kwargs):
            calls.append((cmd, kwargs))
            payload = kwargs.get("input", b"")
            if len(calls) in (1, 2):
                digest = hashlib.sha256(payload).hexdigest()
                return subprocess.CompletedProcess(
                    args=cmd,
                    returncode=0,
                    stdout=f"{digest}  /tmp/uploaded\n".encode("utf-8"),
                    stderr=b"",
                )
            return subprocess.CompletedProcess(
                args=cmd,
                returncode=0,
                stdout=b"ok\n",
                stderr=b"",
            )

        with tempfile.TemporaryDirectory(prefix="intra-test-") as td:
            root = Path(td)
            env_file = root / "server.env"
            env_file.write_text(
                "\n".join(f"{k}={v}" for k, v in cfg.items()) + "\n",
                encoding="utf-8",
            )
            kh_path = root / "known_hosts"
            with (
                mock.patch.dict(os.environ, {"INTRASERVICE_SERVER_ENV": str(env_file)}),
                mock.patch.object(deploy, "KNOWN_HOSTS_PATH", kh_path),
                mock.patch.object(deploy, "build_bundle", side_effect=fake_build_bundle),
                mock.patch.object(deploy, "_resolve_ssh_binary", return_value=("ssh", False)),
                mock.patch.object(deploy.subprocess, "run", side_effect=fake_run),
                mock.patch.object(deploy.sys, "argv", ["deploy.py"]),
            ):
                deploy.main()

        self.assertEqual(len(calls), 3)
        bundle_upload_cmd = calls[0][0][-1]
        m_bundle = re.search(
            r"/tmp/intraservice-bundle-[0-9a-f]{24}\.tar\.gz",
            bundle_upload_cmd,
        )
        self.assertIsNotNone(m_bundle)
        uploaded_bundle_path = m_bundle.group(0)

        uploaded_setup_script = calls[1][1]["input"].decode("utf-8")
        self.assertIn(f'BUNDLE_PATH="{uploaded_bundle_path}"', uploaded_setup_script)
        self.assertIn(f'BUNDLE_SHA256="{expected_bundle_sha}"', uploaded_setup_script)

        secrets_to_hide = [
            cfg["SERVER_SSH_PASSWORD"],
            cfg["PORTAL_SESSION_SECRET"],
            cfg["PORTAL_ADMIN_PASSWORD"],
            cfg["PORTAL_TELEMETRY_KEY"],
        ]
        for idx, (cmd, _kwargs) in enumerate(calls):
            joined = " ".join(cmd)
            for secret in secrets_to_hide:
                self.assertNotIn(secret, joined, f"secret leaked into call {idx} argv")


if __name__ == "__main__":
    unittest.main()
