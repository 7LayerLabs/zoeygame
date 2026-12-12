#!/usr/bin/python3 -I
"""Double-click next to Zoeys-Sparkle-Studio.html to test it on a nearby phone."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from ipaddress import IPv4Address, IPv4Network
from pathlib import Path
import secrets
import subprocess
import tempfile
import time

# Render the QR on this Mac. The game link never goes to a QR service.
QR = """
import CoreImage
import Foundation
let code = CIFilter(name:"CIQRCodeGenerator")!
code.setValue(Data(CommandLine.arguments[1].utf8), forKey:"inputMessage")
code.setValue("M", forKey:"inputCorrectionLevel")
let symbol = code.outputImage!
let image = symbol.composited(over:CIImage(color:.white))
    .cropped(to:symbol.extent.insetBy(dx:-4,dy:-4))
    .transformed(by:CGAffineTransform(scaleX:14,y:14))
try CIContext(options:[.useSoftwareRenderer:true]).writePNGRepresentation(
    of:image, to:URL(fileURLWithPath:CommandLine.arguments[2]), format:.RGBA8,
    colorSpace:CGColorSpaceCreateDeviceRGB())
"""


def lan_address():
    ports = subprocess.check_output(
        ["/usr/sbin/networksetup", "-listallhardwareports"], text=True)
    for group in sorted(ports.split("\n\n"), key=lambda g: "Wi-Fi" not in g):
        for line in group.splitlines():
            if not line.startswith("Device: en"):
                continue
            device = line.split()[-1]
            def address(*args):
                return subprocess.run(
                    ["/usr/sbin/ipconfig", args[0], device, *args[1:]],
                    stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True
                ).stdout.strip()
            host, mask = address("getifaddr"), address("getoption", "subnet_mask")
            if not host:
                continue
            ip = IPv4Address(host)
            if any(ip in IPv4Network(n) for n in ("10.0.0.0/8","172.16.0.0/12","192.168.0.0/16")):
                return host, IPv4Network((host,mask or "255.255.255.0"),strict=False)
    raise SystemExit("Connect the Mac and phone to the same home Wi-Fi, then open this again.")


class GameOnly(BaseHTTPRequestHandler):
    def do_GET(self):
        # There is no file mapping, directory listing or upload endpoint.
        if (self.path != self.server.route or
                self.headers.get("Host") != self.server.host or
                IPv4Address(self.client_address[0]) not in self.server.lan):
            return self.send_error(404)
        data = self.server.game
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)
        print("Game sent. Your phone can play on its own now.")

    def log_message(self, *args):
        pass


def open_code(url, folder):
    image = Path(folder) / "Scan to play Zoey.png"
    subprocess.run(["/usr/bin/swift", "-", url, str(image)], input=QR, text=True, check=True)
    subprocess.run(["/usr/bin/open", "-a", "Preview", str(image)], check=True)


def main():
    file = Path(__file__).with_name("Zoeys-Sparkle-Studio.html")
    if not file.is_file():
        raise SystemExit("Keep Zoeys-Sparkle-Studio.html beside this launcher, then open it again.")
    ip, lan = lan_address()
    # Keep the same origin across sessions so the phone can load its own saves.
    with ThreadingHTTPServer((ip, 53743), GameOnly) as app, tempfile.TemporaryDirectory() as folder:
        app.game = file.read_bytes()
        app.lan = lan
        app.host = ip + ":53743"
        app.route = "/" + secrets.token_urlsafe(18)
        url = "http://" + app.host + app.route
        print("\nZoey’s Sparkle Studio\n")
        print("Scan the picture with your phone camera on the same home Wi-Fi.")
        print("Only the game is shared. Press Control-C to stop, or wait 15 minutes.")
        print("\n" + url + "\n")
        try:
            open_code(url, folder)
        except subprocess.CalledProcessError:
            print("Use the link above to open the game on your phone.")
        deadline = time.monotonic() + 900
        app.timeout = 1
        while time.monotonic() < deadline:
            app.handle_request()


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("\nPhone link stopped.")
    except OSError as error:
        print("Could not start the phone link.", error)
