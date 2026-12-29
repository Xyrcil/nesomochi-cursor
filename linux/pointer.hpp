#pragma once
#include <gdk/gdk.h>
#include <gdk/gdkwayland.h>
#include <gdk/gdkx.h>
#include <X11/extensions/XInput2.h>
#include <X11/extensions/Xfixes.h>
#include <libudev.h>
#include <linux/input.h>
#include <sys/ioctl.h>
#include <sys/socket.h>
#include <sys/un.h>
#include <array>
#include <cerrno>
#include <charconv>
#include <climits>
#include <cstdio>
#include <cstring>
#include <string_view>
#include <fcntl.h>
#include <map>
#include <string>
#include <unistd.h>

// Both the compositor and the renderer provide a comma-separated point.
static bool parsePoint(std::string_view text, int& x, int& y) {
    const char* end = text.data() + text.size();
    auto first = std::from_chars(text.data(), end, x);
    if (first.ec != std::errc{} || first.ptr == end || *first.ptr != ',') return false;
    const char* next = first.ptr + 1;
    if (next != end && *next == ' ') ++next;
    auto last = std::from_chars(next, end, y);
    return last.ec == std::errc{} && (last.ptr == end || (last.ptr + 1 == end && *last.ptr == '\n'));
}

// Coordinates are logical pixels. A quick down/up pair is held for a single
// painted frame, including when the WebKit process is busy with a previous frame.
struct Sample {
    int x = 0, y = 0, buttons = 0, wheel = 0, avoid = 0;
};
struct Buttons {
    int held = 0, pressed = 0, wheel = 0;
    bool highV = false, highH = false;
    void event(int type, int code, int value) {
        if (type == EV_KEY) {
            int bit = code == BTN_LEFT ? 1 : code == BTN_RIGHT ? 2 : code == BTN_MIDDLE ? 4 : 0;
            if (value == 1) {
                pressed |= bit;
                held |= bit;
            }
            if (!value) held &= ~bit;
        } else if (type == EV_REL) {
            if (code == REL_WHEEL_HI_RES) wheel -= value;
            if (code == REL_HWHEEL_HI_RES) wheel += value;
            if (code == REL_WHEEL && !highV) wheel -= 120 * value;
            if (code == REL_HWHEEL && !highH) wheel += 120 * value;
        }
    }
    void consume(Sample& s) {
        s.buttons |= held | pressed;
        s.wheel += wheel;
        wheel = pressed = 0;
    }
};

class Pointer {
    GdkDisplay* display = gdk_display_get_default();
    bool wayland = false, motionOnly = false;
    std::string socketPath;
    std::map<int, Buttons> devices;
    gint64 lastScan = 0;
    Display* xi = nullptr;
    int xiOpcode = 0, cursorEvent = -1, avoid = 0;
    bool supportsHide = false, arrowHidden = false, normalArrow = false;
    Buttons edges;

    // Only the pointer position and, on request, a workspace state flag.
    bool query(const char* request, char* reply, size_t capacity, size_t& count) const {
        sockaddr_un addr{};
        if (socketPath.empty() || socketPath.size() >= sizeof(addr.sun_path)) return false;
        addr.sun_family = AF_UNIX;
        memcpy(addr.sun_path, socketPath.c_str(), socketPath.size() + 1);
        int fd = socket(AF_UNIX, SOCK_STREAM | SOCK_CLOEXEC, 0);
        if (fd < 0) return false;
        timeval tv{0, 24000};
        setsockopt(fd, SOL_SOCKET, SO_RCVTIMEO, &tv, sizeof(tv));
        setsockopt(fd, SOL_SOCKET, SO_SNDTIMEO, &tv, sizeof(tv));
        size_t len = strlen(request);
        bool ok = connect(fd, reinterpret_cast<sockaddr*>(&addr), sizeof(addr)) == 0 &&
                  send(fd, request, len, MSG_NOSIGNAL) == ssize_t(len);
        ssize_t n = ok ? recv(fd, reply, capacity, 0) : -1;
        close(fd);
        if (n <= 0) return false;
        count = size_t(n);
        return true;
    }
    // Restrict this fd at the kernel boundary. Only three mouse buttons and
    // regular/high-resolution wheel reports are needed. Never grab a device.
    template <size_t Count> static bool allow(int fd, unsigned type, std::initializer_list<unsigned> codes) {
        // evdev requires native-word multiples even for a 16-bit REL mask.
        constexpr size_t width = sizeof(unsigned long) * CHAR_BIT;
        std::array<unsigned long, (Count + width - 1) / width> bits{};
        for (auto c : codes)
            bits[c / width] |= (1ul << (c % width));
        input_mask mask{type, sizeof(bits), reinterpret_cast<uintptr_t>(bits.data())};
        return ioctl(fd, EVIOCSMASK, &mask) == 0;
    }
    void discover() {
        lastScan = g_get_monotonic_time();
        udev* u = udev_new();
        if (!u) return;
        udev_enumerate* e = udev_enumerate_new(u);
        udev_enumerate_add_match_subsystem(e, "input");
        udev_enumerate_add_match_sysname(e, "event*");
        udev_enumerate_scan_devices(e);
        udev_list_entry* it;
        udev_list_entry_foreach(it, udev_enumerate_get_list_entry(e)) {
            auto* dev = udev_device_new_from_syspath(u, udev_list_entry_get_name(it));
            if (!dev) continue;
            auto yes = [&](const char* key) {
                return g_strcmp0(udev_device_get_property_value(dev, key), "1") == 0;
            };
            auto path = udev_device_get_devnode(dev);
            if (path && !yes("ID_INPUT_KEYBOARD") &&
                (yes("ID_INPUT_MOUSE") || yes("ID_INPUT_TOUCHPAD") || yes("ID_INPUT_TRACKBALL"))) {
                auto known = names.find(path);
                if (known == names.end()) {
                    int fd = open(path, O_RDONLY | O_CLOEXEC | O_NONBLOCK);
                    if (fd >= 0) {
                        if (allow<KEY_CNT>(fd, EV_KEY, {BTN_LEFT, BTN_RIGHT, BTN_MIDDLE}) &&
                            allow<REL_CNT>(fd, EV_REL,
                                           {REL_WHEEL, REL_HWHEEL, REL_WHEEL_HI_RES, REL_HWHEEL_HI_RES}) &&
                            allow<EV_CNT>(fd, EV_SYN, {EV_KEY, EV_REL, EV_SYN})) {
                            unsigned long caps = 0;
                            ioctl(fd, EVIOCGBIT(EV_REL, sizeof(caps)), &caps);
                            auto& state = devices[fd];
                            state.highV = caps & (1UL << REL_WHEEL_HI_RES);
                            state.highH = caps & (1UL << REL_HWHEEL_HI_RES);
                            names[path] = fd;
                        } else
                            close(fd);
                    }
                }
            }
            udev_device_unref(dev);
        }
        udev_enumerate_unref(e);
        udev_unref(u);
    }
    std::map<std::string, int> names;
    void readWayland(Sample& s) {
        for (auto it = devices.begin(); it != devices.end();) {
            int fd = it->first;
            auto& state = it->second;
            input_event batch[64];
            ssize_t count;
            while ((count = ::read(fd, batch, sizeof(batch))) > 0) {
                size_t n = size_t(count) / sizeof(batch[0]);
                for (size_t i = 0; i < n; i++) {
                    auto& ev = batch[i];
                    if (ev.type == EV_SYN && ev.code == SYN_DROPPED)
                        state.held = state.pressed = 0;
                    else
                        state.event(ev.type, ev.code, ev.value);
                }
            }
            if (count == 0 || (count < 0 && errno != EAGAIN && errno != EINTR)) {
                for (auto name = names.begin(); name != names.end(); ++name) {
                    if (name->second == fd) {
                        names.erase(name);
                        break;
                    }
                }
                close(fd);
                it = devices.erase(it);
                continue;
            }
            state.consume(s);
            ++it;
        }
        if (g_get_monotonic_time() - lastScan > 5000000) discover();
    }
    void openXI() {
        // Use a dedicated XInput connection so the GTK toolkit's event mask
        // and other apps' mouse grabs stay intact.
        xi = XOpenDisplay(nullptr);
        int event, error, major = 2, minor = 1;
        if (!xi) return;
        if (!XQueryExtension(xi, "XInputExtension", &xiOpcode, &event, &error) ||
            XIQueryVersion(xi, &major, &minor) != Success) {
            XCloseDisplay(xi);
            xi = nullptr;
            return;
        }
        unsigned char bits[XIMaskLen(XI_LASTEVENT)] = {};
        XISetMask(bits, XI_RawButtonPress);
        XIEventMask mask{XIAllMasterDevices, sizeof(bits), bits};
        XISelectEvents(xi, DefaultRootWindow(xi), &mask, 1);
        // XFixes sends a cursor-name atom only on changes. It conveys no
        // window content and requires no pixel capture or text inspection.
        int cursorBase, fixesMajor = 4, fixesMinor = 0;
        if (XFixesQueryExtension(xi, &cursorBase, &error) &&
            XFixesQueryVersion(xi, &fixesMajor, &fixesMinor) && fixesMajor >= 2) {
            cursorEvent = cursorBase + XFixesCursorNotify;
            supportsHide = fixesMajor >= 4 && ScreenCount(xi) == 1;
            XFixesSelectCursorInput(xi, DefaultRootWindow(xi), XFixesDisplayCursorNotifyMask);
        }
        XFlush(xi);
    }
    void consumeXI(Sample& sample) {
        if (!xi) return;
        while (XPending(xi)) {
            XEvent e;
            XNextEvent(xi, &e);
            if (e.type == cursorEvent) {
                Atom name = reinterpret_cast<XFixesCursorNotifyEvent*>(&e)->cursor_name;
                char* atom = name == None ? nullptr : XGetAtomName(xi, name);
                avoid = 0;
                normalArrow = atom && (!strcmp(atom, "default") || !strcmp(atom, "arrow") ||
                                       !strcmp(atom, "left_ptr") || !strcmp(atom, "top_left_arrow"));
                if (atom) {
                    if (!strcmp(atom, "text") || !strcmp(atom, "vertical-text") || !strcmp(atom, "xterm") ||
                        !g_ascii_strcasecmp(atom, "ibeam"))
                        avoid = 1;
                    else if (!strcmp(atom, "context-menu"))
                        avoid = 2;
                    XFree(atom);
                }
                continue;
            }
            if (e.type != GenericEvent || e.xcookie.extension != xiOpcode || !XGetEventData(xi, &e.xcookie))
                continue;
            if (e.xcookie.evtype == XI_RawButtonPress) {
                auto* p = static_cast<XIRawEvent*>(e.xcookie.data);
                if (p->detail == 1) edges.pressed |= 1;
                if (p->detail == 2) edges.pressed |= 4;
                if (p->detail == 3) edges.pressed |= 2;
                if (p->detail == 4 || p->detail == 6) edges.wheel -= 120;
                if (p->detail == 5 || p->detail == 7) edges.wheel += 120;
            }
            XFreeEventData(xi, &e.xcookie);
        }
        edges.consume(sample);
        sample.avoid = avoid;
    }

  public:
    Pointer() {
        wayland = GDK_IS_WAYLAND_DISPLAY(display);
        auto sig = g_getenv("HYPRLAND_INSTANCE_SIGNATURE");
        if (wayland && sig && *sig && !strchr(sig, '/'))
            socketPath = std::string(g_get_user_runtime_dir()) + "/hypr/" + sig + "/.socket.sock";
    }
    bool hypr() const { return wayland; }
    bool canHideArrow() const { return supportsHide && !motionOnly; }
    bool replacingArrow() const { return xi && canHideArrow() && normalArrow; }
    void hideArrow(bool on) {
        // XFixes counts requests per client and screen. Balance transitions
        // on the dedicated X connection, which also releases them on exit.
        on = on && replacingArrow();
        if (!xi || on == arrowHidden) return;
        if (on) XFixesHideCursor(xi, DefaultRootWindow(xi));
        else XFixesShowCursor(xi, DefaultRootWindow(xi));
        XFlush(xi);
        arrowHidden = on;
    }
    bool workspaceFullscreen() const {
        // Hyprland places this boolean before last-window metadata. Inspect
        // only that field, never deserialize, log or retain the workspace.
        char prefix[512];
        size_t n;
        if (!query("j/activeworkspace", prefix, sizeof(prefix), n)) return false;
        std::string_view data(prefix, n);
        constexpr std::string_view key = "\"hasfullscreen\"";
        auto p = data.find(key);
        if (p == data.npos) return false;
        p = data.find_first_not_of(" \t\n\r:", p + key.size());
        return p != data.npos && data.substr(p, 4) == "true";
    }
    bool available() const {
        return wayland ? !socketPath.empty() && access(socketPath.c_str(), F_OK) == 0
                       : GDK_IS_X11_DISPLAY(display) && !g_getenv("WAYLAND_DISPLAY");
    }
    std::string mode() const {
        if (motionOnly) return "motion-only";
        if (wayland) return devices.empty() ? "motion-only" : "mouse + wheel";
        return xi ? "XInput2" : "buttons only";
    }
    void start(bool justPosition) {
        stop();
        supportsHide = false;
        motionOnly = justPosition;
        if (!motionOnly) {
            if (wayland)
                discover();
            else
                openXI();
        }
    }
    void stop() {
        for (auto& d : devices)
            close(d.first);
        devices.clear();
        names.clear();
        hideArrow(false);
        normalArrow = false;
        if (xi) XCloseDisplay(xi);
        xi = nullptr;
        edges = {};
        cursorEvent = -1;
        avoid = 0;
    }
    void drain() {
        // Drop button/wheel edges handled by the preview without requesting
        // global pointer coordinates from the compositor.
        if (motionOnly) return;
        Sample ignored;
        if (wayland) readWayland(ignored);
        else consumeXI(ignored);
    }
    // Placement needs the monitor under the pointer even when following
    // is paused. Never start button or wheel monitoring just to locate it.
    bool position(Sample& s) const {
        s = {};
        if (wayland) {
            char reply[96];
            size_t n;
            return query("/cursorpos", reply, sizeof(reply), n) && parsePoint({reply, n}, s.x, s.y);
        }
        auto* mouse = gdk_seat_get_pointer(gdk_display_get_default_seat(display));
        if (!mouse) return false;
        gdk_device_get_position(mouse, nullptr, &s.x, &s.y);
        return true;
    }
    bool sample(Sample& s) {
        if (!position(s)) return false;
        if (motionOnly) return true;
        if (wayland) readWayland(s);
        else {
            GdkModifierType mask;
            auto* mouse = gdk_seat_get_pointer(gdk_display_get_default_seat(display));
            gdk_device_get_state(mouse, gdk_get_default_root_window(), nullptr, &mask);
            s.buttons = (mask & GDK_BUTTON1_MASK ? 1 : 0) | (mask & GDK_BUTTON3_MASK ? 2 : 0) |
                        (mask & GDK_BUTTON2_MASK ? 4 : 0);
            consumeXI(s);
        }
        return true;
    }
    ~Pointer() { stop(); }
};
