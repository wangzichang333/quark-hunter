from __future__ import annotations

import ctypes
import logging
import os
import shutil
import subprocess
import sys
import threading
import time
import urllib.request
import webbrowser
from ctypes import wintypes
from pathlib import Path

APP_DIR = Path(__file__).resolve().parent
ROOT = APP_DIR.parent
DEPS = APP_DIR / "pydeps"
if DEPS.is_dir():
    sys.path.insert(0, str(DEPS))

LOCAL = Path(os.environ.get("LOCALAPPDATA") or Path.home())
LOG_DIR = LOCAL / "QuarkHunterWidget" / "logs"
LOG_DIR.mkdir(parents=True, exist_ok=True)
LOG_FILE = LOG_DIR / "widget.log"

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(message)s",
    handlers=[logging.FileHandler(LOG_FILE, encoding="utf-8")],
)
log = logging.getLogger("quark-hunter-widget")

HOST = "127.0.0.1"
PORT = 3232
BASE = f"http://{HOST}:{PORT}"
APP_TITLE = "QuarkHunterWidget"
BASE_WIDTH = 404
BASE_HEIGHT = 620
WINDOW_RADIUS = 27
WINDOW_OPACITY = 0.88

ERROR_TITLE = "夸克猎手"
SPI_GETWORKAREA = 0x0030
GWL_EXSTYLE = -20
WS_EX_TOOLWINDOW = 0x00000080
WS_EX_APPWINDOW = 0x00040000
WS_EX_LAYERED = 0x00080000
LWA_ALPHA = 0x00000002
HWND_TOPMOST = -1
SWP_NOSIZE = 0x0001
SWP_NOACTIVATE = 0x0010
SWP_FRAMECHANGED = 0x0020
DWM_WINDOW_CORNER_PREFERENCE = 33
DWM_WINDOW_CORNER_PREFERENCE_ROUND = 2
DWMWA_BORDER_COLOR = 34
DWMWA_COLOR_NONE = 0xFFFFFFFE
ACRYLIC_LIGHT_COLOR = 0xA8FFFFFF
ACRYLIC_DARK_COLOR = 0xBF141418

user32 = ctypes.windll.user32
gdi32 = ctypes.windll.gdi32
dwmapi = ctypes.windll.dwmapi
gdi32.CreateRoundRectRgn.restype = wintypes.HRGN
user32.SetWindowRgn.argtypes = [wintypes.HWND, wintypes.HRGN, wintypes.BOOL]


class ACCENTPOLICY(ctypes.Structure):
    _fields_ = [
        ("AccentState", ctypes.c_int),
        ("AccentFlags", ctypes.c_int),
        ("GradientColor", ctypes.c_uint),
        ("AnimationId", ctypes.c_int),
    ]


class WINCOMPATTRDATA(ctypes.Structure):
    _fields_ = [
        ("Attribute", ctypes.c_int),
        ("Data", ctypes.c_void_p),
        ("SizeOfData", ctypes.c_size_t),
    ]


class MARGINS(ctypes.Structure):
    _fields_ = [
        ("cxLeftWidth", ctypes.c_int),
        ("cxRightWidth", ctypes.c_int),
        ("cyTopHeight", ctypes.c_int),
        ("cyBottomHeight", ctypes.c_int),
    ]


def apply_acrylic(hwnd: int, theme: str) -> bool:
    """Ask DWM for a real, GPU-composited acrylic backdrop.

    The page behind WebView2 is transparent; CSS only tints the material and
    never fakes the blur. This is the same AccentPolicy path many desktop
    widgets use. It keeps working when the window is not focused.
    """
    color = ACRYLIC_DARK_COLOR if theme == "dark" else ACRYLIC_LIGHT_COLOR
    policy = ACCENTPOLICY(4, 2, color, 0)  # ACCENT_ENABLE_ACRYLICBLURBEHIND
    data = WINCOMPATTRDATA(19, ctypes.cast(ctypes.byref(policy), ctypes.c_void_p), ctypes.sizeof(policy))
    try:
        ok = bool(user32.SetWindowCompositionAttribute(hwnd, ctypes.byref(data)))
        if ok:
            log.info("acrylic applied theme=%s color=%s", theme, hex(color))
        else:
            log.warning("acrylic unavailable")
        return ok
    except Exception:
        log.exception("apply_acrylic failed")
        return False


def apply_glass_frame(hwnd: int) -> None:
    try:
        margins = MARGINS(-1, -1, -1, -1)
        dwmapi.DwmExtendFrameIntoClientArea(hwnd, ctypes.byref(margins))
    except Exception:
        log.exception("extend frame failed")
    try:
        preference = ctypes.c_int(DWM_WINDOW_CORNER_PREFERENCE_ROUND)
        dwmapi.DwmSetWindowAttribute(
            hwnd,
            DWM_WINDOW_CORNER_PREFERENCE,
            ctypes.byref(preference),
            ctypes.sizeof(preference),
        )
        border_color = ctypes.c_uint(DWMWA_COLOR_NONE)
        dwmapi.DwmSetWindowAttribute(
            hwnd,
            DWMWA_BORDER_COLOR,
            ctypes.byref(border_color),
            ctypes.sizeof(border_color),
        )
    except Exception:
        log.exception("glass frame attributes failed")


# pywebview/WinForms already handles Windows DPI virtualization. Scaling the
# configured dimensions here would make WebView2 render a larger surface than
# the native window and clip the right side of the widget.
import pyperclip  # noqa: E402
import webview  # noqa: E402
from PIL import Image  # noqa: E402
from pystray import Icon, Menu, MenuItem  # noqa: E402


def work_area() -> wintypes.RECT:
    rect = wintypes.RECT()
    user32.SystemParametersInfoW(SPI_GETWORKAREA, 0, ctypes.byref(rect), 0)
    return rect


def screen_scale() -> float:
    # Keep dimensions in Windows' logical coordinate space, matching the
    # coordinates returned by SPI_GETWORKAREA and pywebview's window sizing.
    return 1.0


def find_hwnd() -> int:
    return int(user32.FindWindowW(None, APP_TITLE))


def health_ok() -> bool:
    try:
        with urllib.request.urlopen(f"{BASE}/api/health", timeout=1.2) as response:
            return response.status == 200
    except Exception:
        return False


def find_node() -> str | None:
    configured = os.environ.get("QH_NODE")
    if configured and Path(configured).exists():
        return configured
    # DSH's bundled Python sits next to the bundled Node runtime.
    candidates = [Path(sys.executable).resolve().parent.parent / "node" / "bin" / "node.exe"]
    found = shutil.which("node")
    if found:
        candidates.append(Path(found))
    for candidate in candidates:
        if candidate and Path(candidate).exists():
            return str(candidate)
    return None


def message_box(text: str, *, error: bool = True) -> None:
    try:
        user32.MessageBoxW(0, str(text), ERROR_TITLE, 0x10 if error else 0x40)
    except Exception:
        log.error("message_box failed: %s", text)


_instance_mutex = None


def acquire_single_instance() -> bool:
    global _instance_mutex
    try:
        kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
        _instance_mutex = kernel32.CreateMutexW(None, False, "Local\\QuarkHunterWidget")
        if ctypes.get_last_error() == 183:
            hwnd = find_hwnd()
            if hwnd:
                user32.ShowWindow(hwnd, 5)
                user32.SetForegroundWindow(hwnd)
            return False
    except Exception:
        log.exception("single-instance check failed")
    return True


def start_server() -> subprocess.Popen | None:
    if health_ok():
        return None
    node = find_node()
    server = ROOT / "src" / "server.mjs"
    if not node or not server.exists():
        message_box("找不到本地搜索服务。\n\n请确认已完整解压项目，并安装 Node.js。")
        raise SystemExit(1)

    log_path = LOG_DIR / "server.log"
    log_file = open(log_path, "a", encoding="utf-8", errors="replace")
    creationflags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
    environment = os.environ.copy()
    environment["PORT"] = str(PORT)
    environment["HOST"] = HOST
    environment.pop("ELECTRON_RUN_AS_NODE", None)
    process = subprocess.Popen(
        [node, str(server), "--no-open"],
        cwd=str(ROOT),
        env=environment,
        stdout=log_file,
        stderr=log_file,
        creationflags=creationflags,
    )
    deadline = time.time() + 20
    while time.time() < deadline:
        if health_ok():
            return process
        if process.poll() is not None:
            break
        time.sleep(0.25)
    message_box("本地搜索服务启动失败，请检查 logs/server.log。")
    try:
        process.terminate()
    except Exception:
        pass
    raise SystemExit(1)


class Api:
    def __init__(self) -> None:
        self._window: webview.Window | None = None
        self._pinned = True
        self._visible = True
        self._quitting = False
        self._tray: Icon | None = None
        self._theme = "light"
        self._acrylic = False

    def setTheme(self, theme: str) -> str:
        value = "dark" if str(theme or "").lower() == "dark" else "light"
        self._theme = value
        hwnd = find_hwnd()
        if hwnd:
            self._refresh_acrylic(hwnd)
        return value

    def _refresh_acrylic(self, hwnd: int) -> bool:
        self._acrylic = apply_acrylic(hwnd, self._theme)
        return self._acrylic

    def hide(self) -> bool:
        if self._window is None:
            return False
        self._visible = False
        try:
            self._window.hide()
        except Exception:
            log.exception("hide failed")
        return True

    def show(self) -> bool:
        if self._window is None:
            return False
        self._visible = True
        try:
            self._window.show()
            self._window.on_top = self._pinned
        except Exception:
            log.exception("show failed")
        return True

    def _window_visible(self) -> bool:
        hwnd = find_hwnd()
        if hwnd:
            return bool(user32.IsWindowVisible(hwnd))
        return bool(self._visible)

    def getState(self) -> dict:
        return {"pinned": bool(self._pinned), "visible": self._window_visible()}

    def togglePin(self) -> bool:
        self._pinned = not self._pinned
        if self._window is not None:
            try:
                self._window.on_top = self._pinned
            except Exception:
                log.exception("togglePin failed")
        if self._tray is not None:
            try:
                self._tray.update_menu()
            except Exception:
                pass
        return self._pinned

    def openFull(self, url: str) -> bool:
        target = str(url or "")
        if target.startswith(BASE):
            webbrowser.open(target)
            return True
        return False

    def readClipboard(self) -> str:
        try:
            return pyperclip.paste() or ""
        except Exception:
            return ""

    def writeClipboard(self, text: str) -> bool:
        try:
            pyperclip.copy(str(text or ""))
            return True
        except Exception:
            return False

    def _on_closing(self) -> bool:
        if self._quitting:
            return True
        self.hide()
        return False

    def _set_pin(self, value: bool) -> None:
        if self._pinned != bool(value):
            self.togglePin()

    def _place_on_right(self) -> None:
        scale = screen_scale()
        width = round(BASE_WIDTH * scale)
        height = round(BASE_HEIGHT * scale)
        area = work_area()
        hwnd = find_hwnd()
        if hwnd:
            rect = wintypes.RECT()
            user32.GetWindowRect(hwnd, ctypes.byref(rect))
            width = rect.right - rect.left or width
            height = rect.bottom - rect.top or height
            x = max(area.left, area.right - width - round(12 * scale))
            y = max(area.top, area.top + ((area.bottom - area.top) - height) // 2)
            user32.SetWindowPos(hwnd, HWND_TOPMOST, int(x), int(y), 0, 0, SWP_NOSIZE | SWP_NOACTIVATE)
            return
        if self._window is not None:
            x = max(area.left, area.right - width - round(12 * scale))
            y = max(area.top, area.top + ((area.bottom - area.top) - height) // 2)
            try:
                self._window.move(int(x), int(y))
            except Exception:
                pass

    def _style_window(self) -> None:
        hwnd = find_hwnd()
        log.info("style_window hwnd=%s", hwnd)
        if not hwnd:
            return
        try:
            style = user32.GetWindowLongW(hwnd, GWL_EXSTYLE)
            log.info("style before %s", hex(style))
            # Acrylic needs an ordinary (non-layered) top-level window. The
            # page itself is transparent; native DWM supplies the blur.
            style = (style & ~WS_EX_APPWINDOW & ~WS_EX_LAYERED) | WS_EX_TOOLWINDOW
            user32.SetWindowLongW(hwnd, GWL_EXSTYLE, style)
            apply_glass_frame(hwnd)
            if self._refresh_acrylic(hwnd):
                # DWM can draw its own hairline after Acrylic is attached.
                try:
                    border_color = ctypes.c_uint(DWMWA_COLOR_NONE)
                    dwmapi.DwmSetWindowAttribute(
                        hwnd,
                        DWMWA_BORDER_COLOR,
                        ctypes.byref(border_color),
                        ctypes.sizeof(border_color),
                    )
                except Exception:
                    pass
            else:
                # Older Windows builds: preserve a translucent, rounded
                # fallback instead of failing to translucent nothing.
                style |= WS_EX_LAYERED
                user32.SetWindowLongW(hwnd, GWL_EXSTYLE, style)
                alpha = max(0, min(255, round(WINDOW_OPACITY * 255)))
                if not user32.SetLayeredWindowAttributes(hwnd, 0, alpha, LWA_ALPHA):
                    log.warning("SetLayeredWindowAttributes failed: %s", ctypes.get_last_error())
                self._apply_window_shape(hwnd)
            log.info("style after %s", hex(user32.GetWindowLongW(hwnd, GWL_EXSTYLE)))
            user32.SetWindowPos(hwnd, HWND_TOPMOST, 0, 0, 0, 0, SWP_NOSIZE | SWP_NOACTIVATE | SWP_FRAMECHANGED)
        except Exception:
            log.exception("style_window failed")
        self._place_on_right()

    def _apply_window_shape(self, hwnd: int) -> None:
        try:
            rect = wintypes.RECT()
            user32.GetWindowRect(hwnd, ctypes.byref(rect))
            width = max(1, rect.right - rect.left)
            height = max(1, rect.bottom - rect.top)
            try:
                dpi = user32.GetDpiForWindow(hwnd)
            except Exception:
                dpi = 96
            radius = max(8, round(WINDOW_RADIUS * max(1.0, dpi / 96.0)))
            diameter = radius * 2
            region = gdi32.CreateRoundRectRgn(0, 0, width + 1, height + 1, diameter, diameter)
            if region:
                if not user32.SetWindowRgn(hwnd, region, True):
                    gdi32.DeleteObject(region)
                    log.warning("SetWindowRgn failed")
            else:
                log.warning("CreateRoundRectRgn failed")
            log.info("window shape %sx%s radius=%s dpi=%s", width, height, radius, dpi)
        except Exception:
            log.exception("window shape failed")

    def _after_start(self) -> None:
        log.info("after_start")
        deadline = time.time() + 8
        while time.time() < deadline:
            if find_hwnd():
                break
            time.sleep(0.2)
        log.info("after_start hwnd=%s", find_hwnd())
        self._place_on_right()
        self._style_window()
        if self._tray is not None:
            try:
                self._tray.update_menu()
            except Exception:
                pass
        if os.environ.get("QH_WIDGET_PROBE") == "1":
            time.sleep(2)
            self._log_layout()

    def _log_layout(self) -> None:
        if self._window is None:
            return
        script = """JSON.stringify({
          w: innerWidth, h: innerHeight, dpr: devicePixelRatio,
          bodyClass: document.body.className,
          shell: (() => { const r = document.querySelector('.widget-shell').getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; })(),
          widget: (() => { const r = document.querySelector('.widget').getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; })(),
          controls: (() => { const r = document.querySelector('.window-controls').getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; })(),
          search: (() => { const r = document.querySelector('.search').getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; })()
        })"""
        try:
            log.info("layout %s", self._window.evaluate_js(script))
        except Exception:
            log.exception("layout probe failed")

    def _build_tray(self) -> None:
        icon_path = APP_DIR / "assets" / "icon-64.png"
        try:
            image = Image.open(icon_path).convert("RGBA")
            image = image.resize((32, 32), Image.LANCZOS)
        except Exception:
            image = Image.new("RGBA", (32, 32), (10, 132, 255, 255))

        menu = Menu(
            MenuItem("显示 / 隐藏", self._toggle_visible, default=True),
            MenuItem("贴到桌面右侧", self._place_on_right),
            MenuItem(
                "始终置顶",
                lambda _item: self.togglePin(),
                checked=lambda _item: self._pinned,
            ),
            MenuItem("打开完整页面", lambda _item: self.openFull(f"{BASE}/")),
            MenuItem("退出", self._quit),
        )
        self._tray = Icon("quark-hunter", image, "夸克猎手", menu)
        threading.Thread(target=self._run_tray, daemon=True).start()

    def _toggle_visible(self, *_args) -> None:
        if self._window_visible():
            self.hide()
        else:
            self.show()

    def _run_tray(self) -> None:
        try:
            assert self._tray is not None
            self._tray.run_detached()
        except Exception:
            log.exception("tray failed")
            self._tray = None

    def _quit(self, *_args) -> None:
        self._quitting = True
        if self._tray is not None:
            try:
                self._tray.stop()
            except Exception:
                pass
        if self._window is not None:
            try:
                self._window.destroy()
            except Exception:
                pass

    def _start_tray(self) -> None:
        self._build_tray()

    def _boot(self) -> None:
        self._start_tray()
        threading.Thread(target=self._after_start, daemon=True).start()


def create_window(api: Api) -> webview.Window:
    width = BASE_WIDTH
    height = BASE_HEIGHT
    area = work_area()
    x = max(area.left, area.right - width - 12)
    y = max(area.top, area.top + ((area.bottom - area.top) - height) // 2)
    query = os.environ.get("QH_WIDGET_QUERY", "").strip()
    for argument in sys.argv[1:]:
        if argument.startswith("--q=") and not query:
            query = argument[4:].strip()
    page = f"{BASE}/widget"
    if query:
        from urllib.parse import quote
        page += f"?q={quote(query)}"
    webview.settings["ALLOW_DOWNLOADS"] = False
    webview.settings["OPEN_EXTERNAL_LINKS_IN_BROWSER"] = True
    window = webview.create_window(
        APP_TITLE,
        page,
        js_api=api,
        width=width,
        height=height,
        x=x,
        y=y,
        frameless=True,
        easy_drag=True,
        on_top=True,
        transparent=True,
        background_color="#000000",
        resizable=False,
        fullscreen=False,
        focus=True,
        shadow=False,
        text_select=False,
        zoomable=False,
        min_size=(300, 520),
    )
    return window


def main() -> int:
    log.info("starting widget")
    if not acquire_single_instance():
        log.info("another widget instance is already running")
        return 0
    server_process = start_server()
    api = Api()
    window = create_window(api)
    api._window = window
    try:
        window.events.closing += api._on_closing
        window.events.closed += lambda: log.info("window closed")
    except Exception:
        log.exception("event binding failed")

    storage = LOCAL / "QuarkHunterWidget" / "webview"
    storage.mkdir(parents=True, exist_ok=True)
    try:
        webview.start(api._boot,
            gui="edgechromium",
            debug=os.environ.get("QH_WIDGET_DEBUG") == "1",
            private_mode=False,
            storage_path=str(storage),
            icon=str(APP_DIR / "assets" / "icon.ico"),
        )
    finally:
        api._quitting = True
        if api._tray is not None:
            try:
                api._tray.stop()
            except Exception:
                pass
        if server_process is not None:
            try:
                server_process.terminate()
                server_process.wait(timeout=3)
            except Exception:
                try:
                    server_process.kill()
                except Exception:
                    pass
        log.info("widget exited")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except SystemExit:
        raise
    except Exception:
        log.exception("fatal error")
        message_box(f"夸克猎手启动失败：\n\n{LOG_DIR}\\widget.log")
        raise SystemExit(1)
