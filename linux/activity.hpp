#pragma once
#include "pointer.hpp"
#include <X11/Xatom.h>
#include <X11/XKBlib.h>
#include <X11/extensions/sync.h>
#include <SDL.h>
#include <algorithm>

struct XKeycap { const char* position; const char* code; const char* alias = nullptr; };

// Recognize one animation locally while WebKit is drawing. Keep only the
// progress and number of held switches. Never queue snapshots for replay.
class NumberBeat {
    int progress = 0, down = 0;
    gint64 deadline = 0;
    bool pending = false, waitRelease = false;
  public:
    void clear() { *this = {}; }
    bool active(gint64 now) const { return down > 0 || now <= deadline; }
    bool take() { bool result = pending; pending = false; return result; }
    void sample(gint64 now, bool six, bool seven, bool other, bool pulse) {
        const int count = int(six) + int(seven);
        const int previous = down;
        down = count;
        if (now > deadline || other || (!count && pulse && !previous)) progress = 0;
        if (!count) waitRelease = false;
        if (other || !count || waitRelease) return;
        const bool expectSix = !(progress % 2);
        if (count == 2) {
            // Both new in one snapshot have no observable order. With
            // one held, the other is a new, unambiguous rising edge.
            if (previous == 2) return;
            if (!previous || !progress) { progress = 0; return; }
        } else if (previous) {
            // Releasing one half of a chord cannot advance the sequence.
            if (previous == 2) {
                // The older key may outlive the newer one. Do not count
                // it a second time while waiting for both to be released.
                waitRelease = six == expectSix;
                return;
            }
            if (!progress || six != expectSix) return;
        } else if (six != expectSix) {
            progress = 0;
            if (!six) return;
        }
        deadline = now + 400000;
        if (++progress == 6) {
            pending = true;
            progress = 0;
        }
    }
};

// XSync reports keyboard activity independently of the pointer. The separate
// opt-in keycap display never subscribes to events or opens keyboard devices.
class Activity {
    GdkDisplay* display = gdk_display_get_default();
    Display* x = nullptr;
    XSyncCounter keyboard = None;
    Atom active = None, state = None, full = None;
    gint64 lastEvent = 0, nextKeyboard = 0, nextFullscreen = 0;
    bool fullscreen = false, regularWindow = false;
    // XKB physical positions stay the same when the user changes languages.
    // Only map switches that exist on the model in assets/keyboard.js.
    static constexpr XKeycap caps[] = {
        {"ESC", "Escape"}, {"AE01", "Digit1"}, {"AE02", "Digit2"}, {"AE03", "Digit3"},
        {"AE04", "Digit4"}, {"AE05", "Digit5"}, {"AE06", "Digit6"}, {"AE07", "Digit7"},
        {"AE08", "Digit8"}, {"AE09", "Digit9"}, {"AE10", "Digit0"}, {"AE11", "Minus"},
        {"AE12", "Equal"}, {"BKSP", "Backspace"},
        {"TAB", "Tab"}, {"AD01", "KeyQ"}, {"AD02", "KeyW"}, {"AD03", "KeyE"},
        {"AD04", "KeyR"}, {"AD05", "KeyT"}, {"AD06", "KeyY"}, {"AD07", "KeyU"},
        {"AD08", "KeyI"}, {"AD09", "KeyO"}, {"AD10", "KeyP"}, {"AD11", "BracketLeft"},
        {"AD12", "BracketRight"}, {"BKSL", "Backslash"},
        {"CAPS", "CapsLock"}, {"AC01", "KeyA"}, {"AC02", "KeyS"}, {"AC03", "KeyD"},
        {"AC04", "KeyF"}, {"AC05", "KeyG"}, {"AC06", "KeyH"}, {"AC07", "KeyJ"},
        {"AC08", "KeyK"}, {"AC09", "KeyL"}, {"AC10", "Semicolon"}, {"AC11", "Quote"},
        {"RTRN", "Enter", "KPEN"}, {"LFSH", "ShiftLeft"}, {"AB01", "KeyZ"}, {"AB02", "KeyX"},
        {"AB03", "KeyC"}, {"AB04", "KeyV"}, {"AB05", "KeyB"}, {"AB06", "KeyN"},
        {"AB07", "KeyM"}, {"AB08", "Comma"}, {"AB09", "Period"}, {"AB10", "Slash"},
        {"RTSH", "ShiftRight"}, {"UP", "ArrowUp"}, {"LCTL", "ControlLeft"}, {"LWIN", "MetaLeft", "RWIN"},
        {"LALT", "AltLeft"}, {"SPCE", "Space"}, {"RALT", "AltRight"}, {"RCTL", "ControlRight"},
        {"LEFT", "ArrowLeft"}, {"DOWN", "ArrowDown"}, {"RGHT", "ArrowRight"}
    };
    struct Switches { KeyCode primary, alternate; };
    std::array<Switches, std::size(caps)> positions{};
    bool mapped = false;
    void mapPositions() {
        auto* layout = XkbAllocKeyboard();
        if (!layout) return;
        layout->device_spec = XkbUseCoreKbd;
        gdk_x11_display_error_trap_push(display);
        auto ok = XkbGetNames(x, XkbKeyNamesMask, layout) == Success;
        if (!gdk_x11_display_error_trap_pop(display) && ok && layout->names && layout->names->keys) {
            for (int k = layout->min_key_code; k <= layout->max_key_code; k++) {
                const auto* name = layout->names->keys[k].name;
                for (size_t i = 0; i < positions.size(); i++) {
                    if (!strncmp(name, caps[i].position, XkbKeyNameLength))
                        positions[i].primary = k;
                    else if (caps[i].alias && !strncmp(name, caps[i].alias, XkbKeyNameLength))
                        positions[i].alternate = k;
                    else continue;
                    mapped = true;
                    break;
                }
            }
        }
        XkbFreeKeyboard(layout, XkbAllComponentsMask, True);
    }
    bool xFullscreen(bool checkPointer) {
        auto property = [&](Window w, Atom name, Atom type, unsigned long& count) -> unsigned long* {
            Atom actual;
            int bits;
            unsigned long rest;
            unsigned char* data = nullptr;
            if (XGetWindowProperty(x, w, name, 0, 64, False, type, &actual, &bits, &count, &rest,
                                   &data) != Success || actual != type || bits != 32) {
                if (data) XFree(data);
                return nullptr;
            }
            return reinterpret_cast<unsigned long*>(data);
        };
        // A window may disappear between the two requests.
        gdk_x11_display_error_trap_push(display);
        bool yes = false;
        regularWindow = false;
        unsigned long n;
        if (auto focus = property(DefaultRootWindow(x), active, XA_WINDOW, n)) {
            if (n && *focus) {
                if (auto flags = property(*focus, state, XA_ATOM, n)) {
                    yes = std::find(flags, flags + n, full) != flags + n;
                    XFree(flags);
                }
                if (checkPointer && !yes) {
                    // Exclude menus, grab surfaces, the root and unknown windows.
                    Window root, child;
                    int rx, ry, wx, wy;
                    unsigned mask;
                    XWindowAttributes attrs;
                    regularWindow =
                        XQueryPointer(x, DefaultRootWindow(x), &root, &child, &rx, &ry, &wx, &wy, &mask) &&
                        child && XGetWindowAttributes(x, child, &attrs) &&
                        !attrs.override_redirect && attrs.map_state == IsViewable;
                }
            }
            XFree(focus);
        }
        gdk_x11_display_error_trap_pop_ignored(display);
        return yes;
    }

  public:
    NumberBeat numbers;
    void detect() {
        if (!GDK_IS_X11_DISPLAY(display)) return;
        x = gdk_x11_display_get_xdisplay(display);
        active = XInternAtom(x, "_NET_ACTIVE_WINDOW", True);
        state = XInternAtom(x, "_NET_WM_STATE", True);
        full = XInternAtom(x, "_NET_WM_STATE_FULLSCREEN", True);
        int major, minor, n;
        auto* device = gdk_seat_get_keyboard(gdk_display_get_default_seat(display));
        if (!device || !XSyncInitialize(x, &major, &minor)) return;
        auto name = "DEVICEIDLETIME " + std::to_string(gdk_x11_device_get_id(device));
        auto* counters = XSyncListSystemCounters(x, &n);
        if (counters) {
            for (int i = 0; i < n; ++i)
                if (name == counters[i].name) keyboard = counters[i].counter;
            XSyncFreeSystemCounterList(counters);
        }
        if (hasKeyboard()) mapPositions();
    }
    bool hasKeyboard() const { return keyboard != None; }
    bool hasKeycaps() const { return hasKeyboard() && mapped; }
    // The only live key state is this frame's stack-local bitmap. Output is
    // always in model order, independent of press order, with no text conversion.
    bool currentCaps(gint64 now, bool pulse, std::string* frame = nullptr) {
        if (!hasKeycaps()) return false;
        char state[32]{};
        gdk_x11_display_error_trap_push(display);
        auto ok = XQueryKeymap(x, state);
        if (gdk_x11_display_error_trap_pop(display) || !ok) {
            mapped = false;
            numbers.clear();
            return false;
        }
        if (frame) *frame = "[";
        bool six = false, seven = false, other = false;
        auto held = [&](KeyCode bit) { return bit && (state[bit / 8] & (1 << (bit % 8))); };
        for (size_t i = 0; i < positions.size(); i++) {
            const auto [primary, alternate] = positions[i];
            if (!held(primary) && !held(alternate)) continue;
            const std::string_view code = caps[i].code;
            if (code == "Digit6") six = true;
            else if (code == "Digit7") seven = true;
            else other = true;
            if (frame) {
                if (frame->size() > 1) *frame += ',';
                *frame += '"';
                *frame += code;
                *frame += '"';
            }
        }
        // XSync also resets on key-up. A released snapshot can arrive before
        // the next timer poll; do not replay that release as a second tap.
        if (!six && !seven && !other) lastEvent = g_get_monotonic_time() / 1000;
        if (frame) *frame += ']';
        numbers.sample(now, six, seven, other, pulse);
        return six || seven || other;
    }
    bool hasFullscreen() const { return !x || (active && state && full); }
    void clear() {
        numbers.clear();
        lastEvent = nextKeyboard = nextFullscreen = 0;
        fullscreen = regularWindow = false;
    }
    bool keyboardPulse(gint64 now, bool enabled) {
        if (!enabled) {
            lastEvent = nextKeyboard = 0;
            return false;
        }
        if (!hasKeyboard() || now < nextKeyboard) return false;
        nextKeyboard = now + 30000;
        XSyncValue value;
        gdk_x11_display_error_trap_push(display);
        auto ok = XSyncQueryCounter(x, keyboard, &value);
        if (gdk_x11_display_error_trap_pop(display) || !ok) {
            keyboard = None;
            return false;
        }
        // Only a *recent* reset of this counter can produce a pulse. Discard
        // the very first sample on opt-in, resume and after a long pause.
        gint64 idle = (gint64(XSyncValueHigh32(value)) << 32) + XSyncValueLow32(value);
        gint64 event = now / 1000 - idle;
        bool pulse = lastEvent && idle < 130 && event > lastEvent + 6;
        lastEvent = event;
        return pulse;
    }
    bool overRegularWindow() const { return regularWindow; }
    bool isFullscreen(const Pointer& mouse, gint64 now, bool checkPointer = false, bool force = false) {
        if (hasFullscreen() && (force || now >= nextFullscreen)) {
            nextFullscreen = now + (checkPointer ? 120000 : 350000);
            fullscreen = x ? xFullscreen(checkPointer) : mouse.workspaceFullscreen();
        }
        return fullscreen;
    }
};

// Only open SDL's controller subsystem when the selected mode needs it.
// Unattached devices are scanned at most once per second.
class Gamepad {
    bool started = false, failed = false;
    SDL_GameController* pad = nullptr;
    gint64 nextScan = 0;
    std::array<int, 21> last{};

  public:
    std::string json = "null";
    bool available() const { return !failed; }
    bool inUse() const {
        if (json == "null") return false;
        for (size_t i = 0; i < last.size(); ++i)
            if (std::abs(last[i]) > (i < 4 ? 115 : 45)) return true;
        return false;
    }
    void close() {
        if (pad) SDL_GameControllerClose(pad);
        pad = nullptr;
        if (started) SDL_QuitSubSystem(SDL_INIT_GAMECONTROLLER);
        started = false;
        nextScan = 0;
        json = "null";
    }
    ~Gamepad() { close(); }
    bool poll(gint64 now) {
        if (failed || (!pad && now < nextScan)) return false;
        if (!started) {
            SDL_SetHint(SDL_HINT_JOYSTICK_ALLOW_BACKGROUND_EVENTS, "1");
            if (SDL_InitSubSystem(SDL_INIT_GAMECONTROLLER) != 0) {
                failed = true;
                return false;
            }
            SDL_GameControllerEventState(SDL_IGNORE);
            SDL_JoystickEventState(SDL_IGNORE);
            started = true;
        }
        SDL_GameControllerUpdate();
        if (pad && !SDL_GameControllerGetAttached(pad)) {
            SDL_GameControllerClose(pad);
            pad = nullptr;
            json = "null";
            nextScan = 0;
            return true;
        }
        if (!pad) {
            nextScan = now + 1000000;
            int count = SDL_NumJoysticks();
            for (int i = 0; i < count && !pad; i++)
                if (SDL_IsGameController(i)) pad = SDL_GameControllerOpen(i);
            if (!pad) return false;
        }
        auto axis = [&](SDL_GameControllerAxis a) {
            int raw = SDL_GameControllerGetAxis(pad, a);
            return raw * 1000 / (raw < 0 ? 32768 : 32767);
        };
        auto button = [&](SDL_GameControllerButton b) {
            return SDL_GameControllerGetButton(pad, b) ? 1000 : 0;
        };
        const std::array<int, 21> values{
            axis(SDL_CONTROLLER_AXIS_LEFTX),        axis(SDL_CONTROLLER_AXIS_LEFTY),
            axis(SDL_CONTROLLER_AXIS_RIGHTX),       axis(SDL_CONTROLLER_AXIS_RIGHTY),
            button(SDL_CONTROLLER_BUTTON_A),        button(SDL_CONTROLLER_BUTTON_B),
            button(SDL_CONTROLLER_BUTTON_X),        button(SDL_CONTROLLER_BUTTON_Y),
            button(SDL_CONTROLLER_BUTTON_LEFTSHOULDER), button(SDL_CONTROLLER_BUTTON_RIGHTSHOULDER),
            std::max(0, axis(SDL_CONTROLLER_AXIS_TRIGGERLEFT)),
            std::max(0, axis(SDL_CONTROLLER_AXIS_TRIGGERRIGHT)),
            button(SDL_CONTROLLER_BUTTON_BACK),     button(SDL_CONTROLLER_BUTTON_START),
            button(SDL_CONTROLLER_BUTTON_LEFTSTICK), button(SDL_CONTROLLER_BUTTON_RIGHTSTICK),
            button(SDL_CONTROLLER_BUTTON_DPAD_UP),   button(SDL_CONTROLLER_BUTTON_DPAD_DOWN),
            button(SDL_CONTROLLER_BUTTON_DPAD_LEFT), button(SDL_CONTROLLER_BUTTON_DPAD_RIGHT),
            button(SDL_CONTROLLER_BUTTON_GUIDE)};
        if (values == last && json != "null") return false;
        last = values;
        json = "[";
        for (int v : values) {
            char text[G_ASCII_DTOSTR_BUF_SIZE];
            if (json.size() > 1) json += ',';
            json += g_ascii_formatd(text, sizeof(text), "%.3f", v / 1000.0);
        }
        json += "]";
        return true;
    }
};
