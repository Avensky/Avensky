#!/usr/bin/env python3
"""Install and select the reviewed garage-connected room on Avensky private staging."""
import argparse
import os
import subprocess
import sys
from pathlib import Path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--install", action="store_true", help="install the approved room and activate it")
    mode.add_argument("--rollback", action="store_true", help="restore the saved staging selection")
    parser.add_argument("--archive", type=Path, help="use an already downloaded copy of the approved ZIP")
    args = parser.parse_args()
    if args.archive is not None and args.rollback:
        parser.error("--archive can only be used with --install")
    if os.geteuid() != 0:
        parser.exit(1, "Use the staging operator's root shell or sudo.\n")
    os.umask(0o077)
    directory = Path(__file__).resolve().parent
    if not sys.flags.isolated:
        os.execv(sys.executable, [sys.executable, "-I", str(directory / "activate.py"), *sys.argv[1:]])
    for path in [directory, *directory.parents, *(directory / name for name in
                 ("activate.py", "switch.py", "fetch_install.py"))]:
        stat = path.lstat()
        if path.is_symlink() or stat.st_uid != 0 or stat.st_mode & 0o022:
            parser.exit(1, "Extract the helper into a private root-owned directory under /root.\n")
    if args.install:
        sys.path.insert(0, str(directory))
        from fetch_install import fetch_install
        fetch_install(local_zip=args.archive)
    subprocess.run([sys.executable, "-I", str(directory / "switch.py"),
                    "--apply" if args.install else "--rollback"], check=True)
    if args.install:
        print("To undo this map selection, run:")
        print(f"python3 -I {directory / 'activate.py'} --rollback")


if __name__ == "__main__":
    try:
        main()
    except subprocess.CalledProcessError as error:
        sys.exit(error.returncode)
    except (OSError, RuntimeError, ValueError) as error:
        sys.exit(str(error))
