"""Run against the local test executable. No remote server is contacted."""
import base64
import os
import socket
import subprocess
import sys
import time

def handshake(origin):
    with socket.create_connection(("127.0.0.1",49273),timeout=5) as sock:
        key = base64.b64encode(os.urandom(16)).decode()
        sock.sendall(b"GET /s")
        time.sleep(.08)
        sock.sendall((f"im HTTP/1.1\r\nHost: 127.0.0.1:49273\r\nOrigin: {origin}\r\n"
                      f"Upgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: {key}\r\n"
                      "Sec-WebSocket-Version: 13\r\n\r\n").encode())
        return sock.makefile("rb").readline().split()[1]

if __name__ == "__main__":
    exe = sys.argv[1]
    subprocess.run([exe,"--self-test"],check=True)
    process = subprocess.Popen([exe],stdout=subprocess.PIPE,creationflags=getattr(subprocess,"CREATE_NO_WINDOW",0))
    try:
        if b"Logan Heights" not in process.stdout.readline():
            raise RuntimeError("Could not start loopback test")
        assert handshake("http://127.0.0.1:49273")==b"101"
        assert handshake("https://invalid.example")==b"403"
        print("Split handshake OK, foreign origin rejected")
    finally:
        process.terminate()
        process.wait(timeout=5)
