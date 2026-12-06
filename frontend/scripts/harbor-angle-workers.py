"""Private scheduler samples for the optional Linux ANGLE trace."""
import json
import os
import sys
import time
from pathlib import Path


def thread_snapshot(process):
    start = time.monotonic_ns() // 1000
    tasks = {}
    for task in (process / "task").iterdir():
        try:
            runtime, delay, _ = (int(n) for n in (task / "schedstat").read_text().split())
            tasks[task.name] = [(task / "comm").read_text().strip(), runtime, delay]
        except (FileNotFoundError, ProcessLookupError):
            continue
    return dict(pid=int(process.name), start=start, end=time.monotonic_ns() // 1000, tasks=tasks)


def find_gpu(binary):
    for process in Path("/proc").iterdir():
        if not process.name.isdecimal():
            continue
        try:
            if os.readlink(process / "exe") == binary and b"--type=gpu-process" in (process / "cmdline").read_bytes().split(b"\0"):
                return process
        except (PermissionError, FileNotFoundError, ProcessLookupError):
            continue
    return None


if __name__ == "__main__":
    binary = os.path.realpath(sys.argv[1])
    process = None
    with open(sys.argv[2], "w", buffering=1) as stream:
        while True:
            if process is None:
                process = find_gpu(binary)
            if process is not None:
                try:
                    print(json.dumps(thread_snapshot(process), separators=(",", ":")), file=stream)
                except (FileNotFoundError, ProcessLookupError):
                    process = None
            time.sleep(0.025 if process is not None else 0.15)
