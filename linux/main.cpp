#include <gtk/gtk.h>
#include <gtk-layer-shell.h>
#include <webkit2/webkit2.h>
#include <libayatana-appindicator/app-indicator.h>
#include <glib-unix.h>
#include <libdbusmenu-gtk/parser.h>
#include <vector>
#include <algorithm>
#include <csignal>
#include <cstdlib>
#include <deque>
#include <string>
#include <utility>
#include "activity.hpp"
#include "settings.hpp"
#include "placement.hpp"

static std::string help() {
    return std::string("NesoMochi Cursor · 1.0.0 beta\n"
                       "  fuwa-cursor [--background] [--character ID] [--size 44..240]\n"
                       "              [--language auto|zh-CN|en] [--reduced-motion|--full-motion]\n"
                       "              [--motion-only|--mouse]\n"
                       "  fuwa-cursor --status | --pause | --resume | --quit | --version\n\n") +
           tr("  --language     查看当前界面语言，指定值时保存语言偏好\n"
              "  --background   启动人偶，不打开主界面\n"
              "  --motion-only  仅跟随指针位置，--mouse 恢复鼠标按键和滚轮\n"
              "  --doctor       检查依赖和显示环境\n"
              "  --self-test    使用模拟输入，返回 0 表示通过，2 表示缺少 WebGL 2\n"
              "  --hyprland     通过 SSH 连接本用户唯一的 Hyprland 会话时放在最前面\n",
              "  --language     Print the active UI language or save a language preference\n"
              "  --background   Start the companion without opening the main window\n"
              "  --motion-only  Track pointer position only. Use --mouse to restore buttons and wheel\n"
              "  --doctor       Check dependencies and display support\n"
              "  --self-test    Use simulated input. Exit 0 on success, 2 if WebGL 2 is unavailable\n"
              "  --hyprland     Put first to connect over SSH to your only Hyprland session\n");
}

static bool inputTest() {
    Sample s;
    Buttons b;
    b.event(EV_KEY, BTN_LEFT, 1);
    b.event(EV_KEY, BTN_LEFT, 0);
    b.event(EV_KEY, BTN_RIGHT, 1);
    b.event(EV_KEY, BTN_MIDDLE, 1);
    b.event(EV_REL, REL_WHEEL, 1);
    b.consume(s);
    if (s.buttons != 7 || s.wheel != -120) return false;
    s = {};
    b.highV = true;
    b.event(EV_REL, REL_WHEEL, -1);
    b.event(EV_REL, REL_WHEEL_HI_RES, -45);
    b.consume(s);
    return s.buttons == 6 && s.wheel == 45;
}

class Desktop {
    GtkApplication* app;
    GtkWindow* window = nullptr;
    WebKitWebView* web = nullptr;
    GtkWindow* mainWindow = nullptr;
    WebKitWebView* panel = nullptr;
    std::string config, rendererResult;
    struct Change {
        bool fromPage;
        std::string value;
        bool placement = false;
    };
    std::deque<Change> changes;
    Placement editor;
    std::string pendingEdit;
    bool panelReady = false, typing = false, fullscreen = false, pollPad = false;
    bool keycaps = false, capVisible = false, capPending = false, hideText = false, keyboardMode = false;
    bool pendingPulse = false, blockedCaps = false;
    gint64 nextCapCheck = 0;
    int pendingButtons = 0, pendingWheel = 0;
    bool inPreview = false, systemReduced = false, train = false, hideArrow = false, follows = true;
    static constexpr int singleSize = 472;
    Activity activity;
    Gamepad gamepad;
    std::string padFrame;
    AppIndicator* tray = nullptr;
    guint trayWatch = 0;
    GSource* timer = nullptr;
    int fps = 0;
    gint64 frameInterval = 16667;
    std::string lastAction;
    static constexpr gint64 coastTime = 1500000, idleRead = 33333;
    gint64 menuUntil = 0, nextRead = 0, activeUntil = 0;
    GtkWidget *openItem = nullptr, *toggle = nullptr, *reducedItem = nullptr, *quitItem = nullptr;
    GtkWidget *followItem = nullptr, *privacyItem = nullptr;
    GtkWidget *characterItem = nullptr, *sizeItem = nullptr, *languageItem = nullptr;
    GtkWidget* languageOptions[3]{};
    unsigned menuLanguage = G_MAXUINT;
    struct Character {
        std::string id, zh, en;
        const char* name() const { return tr(zh.c_str(), en.c_str()); }
        GtkWidget* choice = nullptr;
    };
    std::vector<Character> characters;
    std::string requested;
    size_t selected = 0;
    GtkWidget* sizes[5]{};
    GdkMonitor* monitor = nullptr;
    Pointer mouse;
    fs::path dir = fs::canonical("/proc/self/exe").parent_path();
    bool testing, paused = false, reduced = false, onlyPosition = false, reset = true;
    bool busy = false, loaded = false, stop = false, syncing = false;
    int size = 92, code = 0, lastLeft = G_MININT, lastTop = G_MININT;
    gint64 nextDraw = 0, startup = g_get_monotonic_time(), lastMove = 0, unavailableSince = 0;
    unsigned cycle = 0, sampleCycle = 0;
    Sample previous;
    GdkRectangle bounds{};

    int steps[5] = {48, 68, 92, 128, 168};
    enum Phase { Init, Configure, Test, Frame } phase = Init;
    void finish(int status, const std::string& message) {
        if (stop) return;
        stop = true;
        editor.cancel();
        code = status;
        if (!message.empty()) fprintf(status ? stderr : stdout, "%s\n", message.c_str());
        mouse.stop();
        gamepad.close();
        removeMenu();
        g_application_quit(G_APPLICATION(app));
    }
    void fail(const std::string& reason) { finish(1, "NesoMochi Cursor: " + reason); }
    static void noInput(GtkWidget* widget, gpointer) {
        GdkWindow* native = gtk_widget_get_window(widget);
        if (!native) return;
        cairo_region_t* empty = cairo_region_create();
        gtk_widget_input_shape_combine_region(widget, empty);
        gdk_window_set_pass_through(native, TRUE);
        cairo_region_destroy(empty);
    }
    void place(int x, int y) {
        if (x == lastLeft && y == lastTop) return;
        lastLeft = x;
        lastTop = y;
        if (mouse.hypr()) {
            gtk_layer_set_margin(window, GTK_LAYER_SHELL_EDGE_LEFT, x);
            gtk_layer_set_margin(window, GTK_LAYER_SHELL_EDGE_TOP, y);
        } else
            gtk_window_move(window, x + bounds.x, y + bounds.y);
    }
    std::pair<int, int> panelSize() const {
        return {train ? bounds.width : singleSize, train ? bounds.height : singleSize};
    }
    void fitOverlay() {
        mouse.hideArrow(false);
        if (bounds.width <= 0 || bounds.height <= 0) return;
        // Keep one input-transparent layer. Entering WM fullscreen would
        // steal focus and could trigger the user's own fullscreen exclusion.
        if (train) place(0, 0);
        auto [w, h] = panelSize();
        auto* widget = GTK_WIDGET(window);
        int oldWidth, oldHeight;
        gtk_widget_get_size_request(widget, &oldWidth, &oldHeight);
        if (oldWidth == w && oldHeight == h) return;
        gtk_widget_set_opacity(widget, 0.0);
        gtk_widget_set_size_request(widget, w, h);
        gtk_window_resize(window, w, h);
    }
    gint64 startupDeadline() const { return startup + (testing ? 150 : 65) * G_USEC_PER_SEC; }
    gint64 displayInterval(int refresh) const {
        // GDK reports millihertz, including fractional rates such as 59.94 Hz.
        const int limit = (fps > 0 ? fps : 120) * 1000;
        const int rate = std::min(limit, refresh > 0 ? refresh : 60000);
        return (1000000000LL + rate - 1) / rate;
    }
    bool suspended() const { return paused || editor.active(); }
    bool watchNumbers() const {
        return typing && keycaps && activity.hasKeycaps() && capVisible && !blockedCaps &&
               !reset && !inPreview && (!busy || phase == Frame);
    }
    void schedule() {
        if (!timer || stop) return;
        gint64 due = nextRead;
        if (suspended() && loaded) due = -1;
        else if (!loaded || testing) due = startupDeadline();
        else if (busy) {
            // WebKit re-arms the source on completion. Keep input deadlines
            // independent of a long render or a deliberately low frame cap.
            const auto now = g_get_monotonic_time();
            due = now + (gamepad.json == "null" ? 100000 : std::max<gint64>(16667, frameInterval));
            if (hideArrow && lastMove + 200000 > now) due = std::min(due, lastMove + 200000);
        }
        if (due >= 0 && loaded && !testing && watchNumbers() && nextCapCheck)
            due = std::min(due, nextCapCheck);
        g_source_set_ready_time(timer, due);
    }
    void updatePolling() {
        if (!pollPad || suspended() || testing) {
            bool connected = gamepad.json != "null";
            gamepad.close();
            padFrame.clear();
            if (connected) sendPad();
        }
        schedule();
    }
    void clearKeycaps() {
        capVisible = capPending = false;
        blockedCaps = pendingPulse = false;
        nextCapCheck = 0;
        activity.numbers.clear();
        if (keycaps && loaded && !testing && !stop)
            invoke(web, "window.desktopClearKeycaps()", "", "");
    }
    void pause(bool on) {
        if (paused == on) return;
        paused = on;
        updateInput();
        updatePanel();
    }
    void updateInput() {
        cycle++;
        reset = true;
        activity.clear();
        pendingButtons = pendingWheel = 0;
        if (suspended()) {
            clearKeycaps();
            mouse.stop();
            gtk_widget_hide(GTK_WIDGET(window));
        } else {
            if (loaded) {
                const bool previousSupport = mouse.canHideArrow();
                mouse.start(onlyPosition);
                if (previousSupport != mouse.canHideArrow()) updatePanel();
            }
            nextDraw = nextRead = 0;
        }
        updatePolling();
        menuState();
    }
    void menuState() {
        if (!toggle) return;
        syncing = true;
        auto label = [](GtkWidget* item, const char* name) {
            gtk_menu_item_set_label(GTK_MENU_ITEM(item), name);
        };
        if (menuLanguage != tr.mode) {
            menuLanguage = tr.mode;
            label(openItem, tr("打开主界面", "Open Main Window"));
            label(followItem, tr("跟随鼠标", "Follow pointer"));
            label(privacyItem, tr("关闭实际键位显示", "Turn off actual keys"));
            label(reducedItem, tr("减少动态效果", "Reduce Motion"));
            label(quitItem, tr("退出 NesoMochi Cursor", "Quit NesoMochi Cursor"));
            label(languageItem, tr("语言", "Language"));
            label(languageOptions[0], tr("跟随系统", "Follow System"));
            for (auto& c : characters) label(c.choice, c.name());
        }
        label(toggle, paused ? tr("继续跟随", "Resume Following") : tr("暂停跟随", "Pause Following"));
        label(characterItem, (std::string(tr("角色 · ", "Character · ")) + characters[selected].name()).c_str());
        label(sizeItem, (std::string(tr("人偶大小 · ", "Size · ")) + std::to_string(size) + " px").c_str());
        gtk_widget_set_visible(privacyItem, keycaps);
        gtk_check_menu_item_set_active(GTK_CHECK_MENU_ITEM(followItem), follows);
        gtk_check_menu_item_set_active(GTK_CHECK_MENU_ITEM(languageOptions[tr.mode]), TRUE);
        gtk_check_menu_item_set_active(GTK_CHECK_MENU_ITEM(reducedItem), reduced);
        gtk_check_menu_item_set_active(GTK_CHECK_MENU_ITEM(characters[selected].choice), TRUE);
        for (int i = 0; i < 5; i++)
            gtk_check_menu_item_set_active(GTK_CHECK_MENU_ITEM(sizes[i]), steps[i] == size);
        syncing = false;
    }
    void removeMenu() {
        if (!tray) return;
        app_indicator_set_status(tray, APP_INDICATOR_STATUS_PASSIVE);
        g_clear_object(&tray);
        toggle = nullptr;
        menuLanguage = G_MAXUINT;
        menuUntil = 0;
    }
    void makeMenu() {
        if (tray || stop) return;
        auto* menu = gtk_menu_new();
        auto submenu = [&](GtkWidget*& parent) {
            parent = gtk_menu_item_new_with_label("");
            gtk_menu_shell_append(GTK_MENU_SHELL(menu), parent);
            auto* children = gtk_menu_new();
            gtk_menu_item_set_submenu(GTK_MENU_ITEM(parent), children);
            return children;
        };
        auto add = [&](GtkWidget* item, int id, GtkWidget* parent = nullptr) {
            gtk_menu_shell_append(GTK_MENU_SHELL(parent ? parent : menu), item);
            g_object_set_data(G_OBJECT(item), "entry", GINT_TO_POINTER(id));
            g_signal_connect(item, "activate", G_CALLBACK(+[](GtkWidget* i, Desktop* d) {
                                 if (d->syncing) return;
                                 d->menuUntil = 0;
                                 if (GTK_IS_RADIO_MENU_ITEM(i) &&
                                     !gtk_check_menu_item_get_active(GTK_CHECK_MENU_ITEM(i)))
                                     return;
                                 int id = GPOINTER_TO_INT(g_object_get_data(G_OBJECT(i), "entry"));
                                 if (id == 1) return d->pause(!d->paused);
                                 if (id == 2) return d->finish(0, "");
                                 if (id == 4) return d->openPanel();
                                 g_autoptr(JsonObject) patch = json_object_new();
                                 if (id == 3)
                                     json_object_set_boolean_member(patch, "reduced",
                                         gtk_check_menu_item_get_active(GTK_CHECK_MENU_ITEM(i)));
                                 if (id >= 5 && id < 8)
                                     json_object_set_string_member(patch, "language", Language::codes[id - 5]);
                                 if (id == 8) {
                                     json_object_set_boolean_member(patch, "follow",
                                         gtk_check_menu_item_get_active(GTK_CHECK_MENU_ITEM(i)));
                                     json_object_set_boolean_member(patch, "game", false);
                                 }
                                 if (id == 9) {
                                     d->clearKeycaps();
                                     d->keycaps = false;
                                     gtk_widget_hide(i);
                                     json_object_set_boolean_member(patch, "keycaps", false);
                                 }
                                 if (id >= 10 && id < 15)
                                     json_object_set_int_member(patch, "size", d->steps[id - 10]);
                                 if (id >= 20)
                                     json_object_set_string_member(patch, "character",
                                         d->characters[id - 20].id.c_str());
                                 d->queueChange(false, asJson(patch));
                             }),
                             this);
            return item;
        };
        auto separate = [&] { gtk_menu_shell_append(GTK_MENU_SHELL(menu), gtk_separator_menu_item_new()); };
        syncing = true;
        openItem = add(gtk_menu_item_new_with_label(""), 4);
        toggle = add(gtk_menu_item_new_with_label(""), 1);
        privacyItem = add(gtk_menu_item_new_with_label(""), 9);
        gtk_widget_set_no_show_all(privacyItem, TRUE);
        followItem = add(gtk_check_menu_item_new_with_label(""), 8);
        separate();
        auto* roles = submenu(characterItem);
        GSList* group = nullptr;
        int index = 0;
        for (auto& character : characters) {
            character.choice =
                add(gtk_radio_menu_item_new_with_label(group, character.name()), 20 + index++, roles);
            group = gtk_radio_menu_item_get_group(GTK_RADIO_MENU_ITEM(character.choice));
        }
        auto* sizeMenu = submenu(sizeItem);
        for (int i = 0; i < 5; ++i) {
            std::string label = std::to_string(steps[i]) + " px";
            sizes[i] = add(gtk_check_menu_item_new_with_label(label.c_str()), 10 + i, sizeMenu);
            gtk_check_menu_item_set_draw_as_radio(GTK_CHECK_MENU_ITEM(sizes[i]), TRUE);
        }
        auto* languages = submenu(languageItem);
        const char* names[] = {"", "简体中文", "English"};
        group = nullptr;
        for (int i = 0; i < 3; ++i) {
            languageOptions[i] = add(gtk_radio_menu_item_new_with_label(group, names[i]), 5 + i, languages);
            group = gtk_radio_menu_item_get_group(GTK_RADIO_MENU_ITEM(languageOptions[i]));
        }
        reducedItem = add(gtk_check_menu_item_new_with_label(""), 3);
        separate();
        quitItem = add(gtk_menu_item_new_with_label(""), 2);
        menuState();
        gtk_widget_show_all(menu);
        tray = APP_INDICATOR(g_object_new(APP_INDICATOR_TYPE, "id", "fuwa-cursor", "category",
                                          "ApplicationStatus", "icon-name", (dir / "fuwa.png").c_str(),
                                          nullptr));
        app_indicator_set_title(tray, "NesoMochi Cursor");
        app_indicator_set_menu(tray, GTK_MENU(menu));
        // XEmbed maps the menu locally. On Wayland the panel renders it via
        // D-Bus. Only listen to our own menu; some panels omit "closed".
        g_signal_connect(menu, "map", G_CALLBACK(+[](GtkWidget*, Desktop* d) { d->menuUntil = G_MAXINT64; }),
                         this);
        g_signal_connect(menu, "unmap", G_CALLBACK(+[](GtkWidget*, Desktop* d) { d->menuUntil = 0; }), this);
        // libdbusmenu caches individual GTK entries, not the GtkMenu itself.
        auto* first = dbusmenu_gtk_parse_get_cached_item(toggle);
        if (auto* root = first ? dbusmenu_menuitem_get_parent(first) : nullptr) {
            g_signal_connect(root, "about-to-show",
                             G_CALLBACK(+[](DbusmenuMenuitem*, Desktop* d) -> gboolean {
                                 d->menuUntil = g_get_monotonic_time() + 1800000;
                                 return FALSE;
                             }),
                             this);
            g_signal_connect(root, "event",
                             G_CALLBACK(+[](DbusmenuMenuitem*, const char* name, GVariant*, guint,
                                            Desktop* d) -> gboolean {
                                 if (!strcmp(name, DBUSMENU_MENUITEM_EVENT_OPENED))
                                     d->menuUntil = g_get_monotonic_time() + 10000000;
                                 if (!strcmp(name, DBUSMENU_MENUITEM_EVENT_CLOSED)) d->menuUntil = 0;
                                 return FALSE;
                             }),
                             this);
        }
        app_indicator_set_status(tray, APP_INDICATOR_STATUS_ACTIVE);
    }
    void updatePanel() {
        if (!panelReady || !loaded || stop) return;
        g_autoptr(JsonObject) caps = json_object_new();
        json_object_set_string_member(caps, "platform", "linux");
        json_object_set_string_member(caps, "locale", tr.locale.c_str());
        json_object_set_boolean_member(caps, "typing", !testing && activity.hasKeyboard());
        json_object_set_boolean_member(caps, "keycaps", !testing && activity.hasKeycaps());
        json_object_set_boolean_member(caps, "desktopEdit", !testing && Placement::supported(mouse.hypr()));
        json_object_set_boolean_member(caps, "desktopPause", !testing);
        json_object_set_boolean_member(caps, "paused", paused);
        json_object_set_boolean_member(caps, "fullscreen", !testing && activity.hasFullscreen());
        json_object_set_boolean_member(caps, "gamepad", !testing && gamepad.available());
        json_object_set_boolean_member(caps, "hideArrow",
                                       !testing && !onlyPosition && mouse.canHideArrow() && activity.hasFullscreen());
        if (testing) {
            // Check both explicit languages and then restore the desktop locale.
            static const char check[] = R"JS(
                const prefs = JSON.parse(raw), caps = JSON.parse(extra);
                for (const language of ["zh-CN", "en", "auto"]) {
                    window.fuwaDesktopLoad({...prefs, language}, caps);
                    if (language !== "auto" && document.documentElement.lang !== language)
                        throw Error("Language switch failed");
                }
                return window.fuwaDesktopCheck() + " / UI " + document.documentElement.lang;
            )JS";
            invoke(panel, check, config, asJson(caps), +[](GObject* obj, GAsyncResult* res, gpointer data) {
                auto* d = static_cast<Desktop*>(data);
                g_autoptr(GError) error = nullptr;
                g_autoptr(JSCValue) value = webkit_web_view_call_async_javascript_function_finish(
                    WEBKIT_WEB_VIEW(obj), res, &error);
                if (!value || !jsc_value_is_string(value))
                    return d->fail(error ? error->message :
                                   tr("主界面检查无返回值。", "The main window check returned no result."));
                g_autofree char* result = jsc_value_to_string(value);
                if (!g_str_has_prefix(result, "Fuwa UI ready")) return d->fail(result);
                if (!g_str_has_suffix(result, tr(" / UI zh-CN", " / UI en")))
                    return d->fail(tr("主界面语言未跟随系统。", "The UI did not follow the system language."));
                d->finish(0, d->rendererResult + " / " + result);
            }, this);
        } else {
            invoke(panel, "window.fuwaDesktopLoad(JSON.parse(raw), JSON.parse(extra));", config, asJson(caps));
            if (pollPad && !suspended() && gamepad.json != "null") sendPad();
        }
    }
    void sendPad() {
        if (panelReady) invoke(panel, "window.fuwaDesktopPad(JSON.parse(raw))", gamepad.json, "");
    }
    void saveStatus(bool saved) {
        if (panelReady)
            invoke(panel, "window.fuwaDesktopStatus(raw === '1')", saved ? "1" : "0", "");
    }
    void editEnded(const char* status) {
        if (panelReady) invoke(panel, "window.fuwaDesktopEditEnded(raw)", status, "");
    }
    void startEdit() {
        std::string target = std::exchange(pendingEdit, "");
        Sample point;
        if (!mainWindow || !panelReady || !Placement::supported(mouse.hypr()) ||
            !mouse.position(point)) return editEnded("error");
        auto* screen = gdk_display_get_monitor_at_point(gdk_display_get_default(), point.x, point.y);
        if (!screen) return editEnded("error");
        gtk_widget_hide(GTK_WIDGET(mainWindow));
        editor.open(app, screen, mouse.hypr(), dir / "overlay.html", std::move(target), config,
            [this](const char* status, std::string patch) {
                if (stop) return;
                updateInput();
                if (mainWindow) gtk_window_present(mainWindow);
                if (!patch.empty()) return queueChange(false, std::move(patch), true);
                updatePanel();
                editEnded(status);
            });
        if (editor.active()) updateInput();
    }
    void fromPage(WebKitUserContentManager* manager, JSCValue* value) {
        if (!panel || stop || webkit_web_view_get_user_content_manager(panel) != manager ||
            g_strcmp0(webkit_web_view_get_uri(panel), pageUri(panel)) || !jsc_value_is_string(value)) return;
        g_autofree char* message = jsc_value_to_string(value);
        g_autoptr(JsonNode) node = objectFromJson(message);
        if (!node) return;
        auto* request = json_node_get_object(node);
        auto* type = json_object_get_string_member_with_default(request, "type", "");
        if (!strcmp(type, "ready") && !panelReady) {
            panelReady = true;
            updatePanel();
        } else if (!testing && panelReady && loaded && !editor.active() && pendingEdit.empty()) {
            if (!strcmp(type, "save")) {
                auto* settings = json_object_get_member(request, "settings");
                if (!settings || !JSON_NODE_HOLDS_OBJECT(settings)) return saveStatus(false);
                queueChange(true, asJson(json_node_get_object(settings)));
            } else if (!strcmp(type, "togglePause")) {
                pause(!paused);
            } else if (!strcmp(type, "edit")) {
                std::string target = json_object_get_string_member_with_default(request, "target", "");
                if (target != "pet" && target != "keyboard" && target != "pad") return editEnded("error");
                // Let a pending preference save finish before taking the editor snapshot.
                pendingEdit = std::move(target);
                applyNext();
            }
        }
    }
    void openPanel() {
        mouse.hideArrow(false);
        if (editor.active()) return editor.cancel();
        if (mainWindow) {
            if (!testing) gtk_window_present(mainWindow);
            return;
        }
        mainWindow = GTK_WINDOW(testing ? gtk_offscreen_window_new() : gtk_application_window_new(app));
        gtk_window_set_title(mainWindow, "NesoMochi Cursor");
        gtk_window_set_default_size(mainWindow, 1100, 760);
        gtk_widget_set_size_request(GTK_WIDGET(mainWindow), 720, 530);
        gtk_window_set_icon_from_file(mainWindow, (dir / "fuwa.png").c_str(), nullptr);
        panel = localPage(dir / "index.html");
        auto* manager = webkit_web_view_get_user_content_manager(panel);
        g_signal_connect(manager, "script-message-received::fuwa",
                         G_CALLBACK(+[](WebKitUserContentManager* m, WebKitJavascriptResult* result, Desktop* d) {
                             d->fromPage(m, webkit_javascript_result_get_js_value(result));
                         }), this);
        if (!webkit_user_content_manager_register_script_message_handler(manager, "fuwa"))
            return fail(tr("无法初始化主界面。", "Cannot initialize the main window."));
        g_signal_connect(mainWindow, "destroy", G_CALLBACK(+[](GtkWidget*, Desktop* d) {
            d->panelReady = false;
            d->mainWindow = nullptr;
            d->panel = nullptr;
            d->pendingEdit.clear();
            d->editor.cancel();
            d->updatePolling();
        }), this);
        g_signal_connect(panel, "load-changed", G_CALLBACK(+[](WebKitWebView*, WebKitLoadEvent ev, Desktop* d) {
            if (ev == WEBKIT_LOAD_STARTED) d->panelReady = false;
        }), this);
        g_signal_connect(panel, "load-failed",
                         G_CALLBACK(+[](WebKitWebView*, WebKitLoadEvent, const char*, GError* error,
                                        Desktop* d) -> gboolean {
                             if (d->testing) d->fail(error->message);
                             else g_printerr("%s\n", tr("无法加载本地主界面。",
                                                       "Cannot load the local main window."));
                             return TRUE;
                         }), this);
        gtk_container_add(GTK_CONTAINER(mainWindow), GTK_WIDGET(panel));
        gtk_widget_show_all(GTK_WIDGET(mainWindow));
        webkit_web_view_load_uri(panel, pageUri(panel));
        updatePolling();
    }
    bool hoveringPanel() const {
        if (!mainWindow || (!hideArrow && !gtk_window_is_active(mainWindow))) return false;
        auto* pointer = gdk_seat_get_pointer(gdk_display_get_default_seat(gdk_display_get_default()));
        if (!pointer) return false;
        auto* hovered = gdk_device_get_window_at_position(pointer, nullptr, nullptr);
        return hovered && gdk_window_get_toplevel(hovered) == gtk_widget_get_window(GTK_WIDGET(mainWindow));
    }

    // The overlay normalizes every source with the shared schema. Serialize
    // requests with frames, so tray patches preserve all JS-owned settings.
    void queueChange(bool fromPage, std::string value, bool placement = false) {
        if (fromPage && changes.size() > 1 && changes.back().fromPage)
            changes.back().value = std::move(value);
        else
            changes.push_back({fromPage, std::move(value), placement});
        applyNext();
    }
    void applyNext() {
        if (stop || busy || characters.empty()) return;
        if (changes.empty()) {
            if (!pendingEdit.empty()) startEdit();
            return;
        }
        mouse.hideArrow(false);
        clearKeycaps();
        auto& change = changes.front();
        busy = true;
        phase = Configure;
        invoke(web, "return JSON.stringify(desktopConfigure(raw || null, extra || null));",
               change.fromPage ? change.value : config, change.fromPage ? "" : change.value,
               completed, this);
    }
    void configured(const std::string& normalized) {
        g_autoptr(JsonNode) root = objectFromJson(normalized.c_str());
        if (!root || changes.empty()) return fail(tr("设置格式无效。", "Invalid settings format."));
        auto* settings = json_node_get_object(root);
        const bool placed = changes.front().placement;
        if (placed && !saveConfig(normalized)) {
            // Re-apply the original config to the renderer after a failed save.
            changes.front() = {false, ""};
            saveStatus(false);
            return editEnded("error");
        }
        tr.load(settings);
        auto nextSize = json_object_get_int_member_with_default(settings, "size", 0);
        if (!select(json_object_get_string_member_with_default(settings, "character", "")) ||
            nextSize < 44 || nextSize > 240)
            return fail(tr("角色或尺寸无效。", "Invalid character or size."));
        size = int(nextSize);
        fps = int(json_object_get_int_member_with_default(settings, "fps", 0));
        reduced = json_object_get_boolean_member_with_default(settings, "reduced", false);
        fullscreen = json_object_get_boolean_member_with_default(settings, "fullscreen", false);
        const bool game = json_object_get_boolean_member_with_default(settings, "game", false);
        const bool keyboard = !strcmp(json_object_get_string_member_with_default(settings, "device", "pad"),
                                      "keyboard");
        keyboardMode = game && keyboard;
        pollPad = game ? !keyboard : json_object_get_boolean_member_with_default(settings, "detectPad", true);
        typing = (!game || keyboard) && json_object_get_boolean_member_with_default(settings, "typing", false);
        keycaps = json_object_get_boolean_member_with_default(settings, "keycaps", false);
        hideText = !strcmp(json_object_get_string_member_with_default(settings, "avoid", "smart"), "hide");
        padFrame.clear();
        follows = !game && json_object_get_boolean_member_with_default(settings, "follow", true);
        train = follows && json_object_get_boolean_member_with_default(settings, "train", false);
        hideArrow = follows && json_object_get_boolean_member_with_default(settings, "paw", false) &&
                    json_object_get_boolean_member_with_default(settings, "hideArrow", false);
        activity.clear();
        config = normalized;
        bool fromPage = changes.front().fromPage;
        bool persist = !testing && !changes.front().value.empty();
        changes.pop_front();
        if (testing) return evaluate(Test, "checkRenderer()");
        fitOverlay();
        if (!loaded) {
            loaded = true;
            activity.detect();
            if (!paused) mouse.start(onlyPosition);
            setupTray();
        }
        if (persist) saveStatus(placed || saveConfig(config));
        if (!fromPage) updatePanel();
        if (placed) editEnded("saved");
        reset = true;
        cycle++;
        nextDraw = nextRead = 0;
        menuState();
        updatePolling();
    }
    bool select(const std::string& id) {
        auto p = std::find_if(characters.begin(), characters.end(),
                              [&](const Character& c) { return c.id == id; });
        if (p == characters.end()) return false;
        selected = static_cast<size_t>(p - characters.begin());
        return true;
    }
    static std::string field(JSCValue* value, const char* property) {
        auto* text = jsc_value_object_get_property(value, property);
        char* data = jsc_value_is_string(text) ? jsc_value_to_string(text) : nullptr;
        std::string result = data ? data : "";
        g_free(data);
        g_object_unref(text);
        return result;
    }
    void setupTray() {
        if (!mouse.hypr())
            makeMenu();
        else {
            // Without an SNI host libayatana falls back to an XEmbed icon,
            // which cannot be displayed on a native Wayland connection.
            trayWatch = g_bus_watch_name(
                G_BUS_TYPE_SESSION, "org.kde.StatusNotifierWatcher", G_BUS_NAME_WATCHER_FLAGS_NONE,
                +[](GDBusConnection*, const char*, const char*, gpointer d) {
                    static_cast<Desktop*>(d)->makeMenu();
                },
                +[](GDBusConnection*, const char*, gpointer d) {
                    static_cast<Desktop*>(d)->removeMenu();
                },
                this, nullptr);
        }
        if (mouse.mode() == "motion-only" && !onlyPosition)
            g_printerr("%s\n", tr("没有可用的鼠标按键来源，目前仅跟随位置。可用 --status 检查。",
                                 "Mouse buttons are unavailable. Tracking position only. Check --status."));
    }
    void received(JSCValue* value) {
        // The model registry is the sole owner of character IDs and menu labels.
        if (phase == Init && jsc_value_is_array(value)) {
            for (unsigned i = 0;; i++) {
                auto* item = jsc_value_object_get_property_at_index(value, i);
                if (!jsc_value_is_object(item)) {
                    g_object_unref(item);
                    break;
                }
                Character c{field(item, "0"), field(item, "1"), field(item, "2")};
                g_object_unref(item);
                if (c.id.empty() || c.zh.empty() || c.en.empty())
                    return fail(tr("模型缺少标识或名称。", "A model is missing its ID or name."));
                characters.push_back(c);
            }
            if (characters.empty()) return fail(tr("未找到任何可用的 3D 角色。", "No 3D characters found."));
            if (!requested.empty() && !select(requested))
                return finish(64, tr("NesoMochi Cursor: 未知角色 ", "NesoMochi Cursor: Unknown character ") +
                                      requested);
            return;
        }
        char* raw = jsc_value_to_string(value);
        std::string reply = raw ? raw : "";
        g_free(raw);
        if (reply == "NO_WEBGL")
            return finish(2, tr("NesoMochi Cursor: 需要 WebGL 2，当前图形环境无法绘制 3D 模型。",
                                "NesoMochi Cursor: WebGL 2 is required to draw 3D models."));
        if (reply.rfind("ERROR ", 0) == 0) return fail(reply);
        if (phase == Init) return fail(tr("无法加载模型列表。", "Cannot load the model list."));
        if (phase == Configure) return configured(reply);
        if (phase == Test) {
            auto* native = gtk_widget_get_window(GTK_WIDGET(window));
            if (!native || !gdk_window_get_pass_through(native) || gtk_window_get_accept_focus(window) ||
                !inputTest())
                return fail(tr("透明窗口或输入转换检查失败。",
                               "Overlay transparency or mouse input conversion check failed."));
            if (reply.rfind("3D ready", 0) != 0) return fail(reply);
            rendererResult = std::string(mouse.hypr() ? "Wayland" : "X11") +
                             " / WebKitGTK / click-through / mouse conversion / " + reply;
            loaded = true;
            return openPanel();
        }
        if (sampleCycle != cycle || suspended()) return;
        capVisible = !reply.empty() && reply.back() == '*';
        if (capVisible) reply.pop_back();
        else {
            activity.numbers.clear();
            pendingPulse = false;
        }
        const bool visiblePaw = !reply.empty() && reply.back() == '!';
        if (visiblePaw) reply.pop_back();
        int x, y;
        const auto comma = reply.find(',');
        if (comma == std::string::npos || !parsePoint(std::string_view(reply).substr(comma + 1), x, y))
            return fail(tr("无效的绘制返回值。", "Invalid frame result."));
        const auto action = std::string_view(reply).substr(0, comma);
        place(x, y);
        if (!gtk_widget_get_visible(GTK_WIDGET(window))) gtk_widget_show_all(GTK_WIDGET(window));
        gtk_widget_set_opacity(GTK_WIDGET(window), 1.0);
        const auto now = g_get_monotonic_time();
        mouse.hideArrow(hideArrow && visiblePaw && now >= menuUntil && now - lastMove < 200000 &&
                        gtk_widget_get_mapped(GTK_WIDGET(window)) && !inPreview);
        // Let the whole train finish a delayed action and settle before
        // slowing down. A quiet connected controller is not activity.
        if (action != lastAction) {
            lastAction = action;
            activeUntil = lastMove + coastTime;
        }
        if (lastMove >= activeUntil) {
            const bool resting = action == "idle" || action == "sit" || action == "think" ||
                                 action == "game" || action == "type" || action == "sleep";
            if (resting) {
                const auto probe = std::max(frameInterval, idleRead);
                const gint64 interval = action == "sleep" ? 100000 : train ? 66666 : idleRead;
                nextRead = lastMove + probe;
                nextDraw = lastMove + std::max(frameInterval, interval);
            }
        }
    }
    static void completed(GObject* obj, GAsyncResult* result, gpointer data) {
        auto* self = static_cast<Desktop*>(data);
        GError* error = nullptr;
        auto* value = self->phase == Configure || self->phase == Frame
                          ? webkit_web_view_call_async_javascript_function_finish(WEBKIT_WEB_VIEW(obj), result, &error)
                          : webkit_web_view_evaluate_javascript_finish(WEBKIT_WEB_VIEW(obj), result, &error);
        self->busy = false;
        if (error) {
            const char* stage = self->phase == Frame ? "frame" : self->phase == Test ? "self-test" : "init";
            self->fail(std::string(stage) + " / " + error->message);
            g_error_free(error);
            return;
        }
        if (!value) return self->fail(tr("WebKit 没有返回结果。", "WebKit returned no result."));
        if (!self->stop) self->received(value);
        g_object_unref(value);
        self->applyNext();
        self->schedule();
    }
    void evaluate(Phase p, const char* command) {
        busy = true;
        phase = p;
        sampleCycle = cycle;
        std::string js =
            std::string("(()=>{try{return (") + command + ")}catch(e){return 'ERROR '+e.message}})()";
        webkit_web_view_evaluate_javascript(web, js.c_str(), -1, nullptr, nullptr, nullptr, completed, this);
    }
    bool allowKeyboard(const Sample& s, bool full) const {
        return typing && !(mainWindow && gtk_window_is_active(mainWindow)) && !(fullscreen && full) &&
               s.avoid != 2 && !(hideText && s.avoid == 1) && (keyboardMode || (!s.buttons && !s.wheel)) &&
               !(s.buttons & 2) && gtk_widget_get_mapped(GTK_WIDGET(window));
    }
    // While a render is pending, wake from the anonymous XSync timer first.
    // During a gesture sample just the current switches, without building
    // a keycap array or retaining keys to send to WebKit on a later frame.
    void probeNumbers(gint64 now) {
        if (!watchNumbers() || now < nextCapCheck) return;
        nextCapCheck = now + idleRead;
        const auto block = [&] {
            blockedCaps = true;
            pendingPulse = false;
            activity.numbers.clear();
        };
        if (now < menuUntil || now - lastMove > 350000 || gamepad.inUse() ||
            (mainWindow && gtk_window_is_active(mainWindow)) || !gtk_widget_get_mapped(GTK_WIDGET(window)) ||
            gtk_widget_get_opacity(GTK_WIDGET(window)) <= 0) return block();
        const bool pulse = activity.keyboardPulse(now, true);
        if (!activity.hasKeycaps()) { updatePanel(); return block(); }
        if (!pulse && !activity.numbers.active(now)) return;
        Sample s;
        if (!mouse.sample(s)) return block();
        // XInput drains edges on read. Preserve every button and wheel delta
        // for the next normal pointer sample even if this check must abort.
        pendingButtons |= s.buttons;
        pendingWheel += s.wheel;
        const bool checkArrow = hideArrow && mouse.replacingArrow();
        if (!allowKeyboard(s, fullscreen && activity.isFullscreen(mouse, now, checkArrow, true))) return block();
        const bool down = activity.currentCaps(now, pulse);
        if (!activity.hasKeycaps()) { updatePanel(); return block(); }
        pendingPulse |= pulse || down;
        if (activity.numbers.active(now)) nextCapCheck = now + 16667;
    }
    // A pulse wakes a hidden pet without projecting any keys. Only a fresh
    // snapshot taken at render time is sent to the visible keyboard.
    std::string keyboardFrame(gint64 now, bool pulse, bool allowed) {
        const bool continuing = capPending;
        capPending = false;
        const bool woke = std::exchange(pendingPulse, false) || pulse;
        if (!allowed || !activity.hasKeyboard()) {
            activity.numbers.clear();
            return "null";
        }
        if (!keycaps) return pulse ? "true" : "false";
        if (!activity.hasKeycaps()) return "null";
        if (!capVisible) {
            capPending = pulse;
            return pulse ? "true" : "null";
        }
        if (!continuing && !woke && !activity.numbers.active(now)) return "[]";
        std::string current;
        capPending = activity.currentCaps(now, pulse, &current);
        if (!activity.hasKeycaps()) { updatePanel(); return "null"; }
        // A tap can land entirely between frames. Do not synthesize a
        // second tap on release of a held key or after an anonymous wake.
        if (woke && !continuing && current == "[]") return "true";
        return current;
    }
    void tick() {
        const gint64 now = g_get_monotonic_time();
        // The software-rendered self-test exercises every model and both
        // languages. Keep the shorter startup deadline for normal use.
        if ((!loaded || testing) && now >= startupDeadline())
            return fail(testing ? tr("离屏自测超时。", "The offscreen self-test timed out.")
                                : tr("等待本地 WebKit 渲染超时。", "Timed out waiting for WebKit to render."));
        if (!loaded || stop || testing || suspended()) return;
        // A stalled WebKit frame must never leave a user without a cursor.
        if (now - lastMove >= 200000 || now < menuUntil) mouse.hideArrow(false);
        const bool tryPad = pollPad && gamepad.available();
        bool padChanged = tryPad && gamepad.poll(now);
        if (tryPad && !gamepad.available()) {
            g_printerr("%s\n", tr("无法启用系统手柄接口。", "Cannot initialize gamepad input."));
            updatePanel();
        }
        if (padChanged) {
            sendPad();
            // Keep the first edge across a busy WebKit frame. A disconnect
            // always supersedes pending input.
            if (padFrame.empty() || gamepad.json == "null") padFrame = gamepad.json;
        }
        if (busy || now < nextRead) return probeNumbers(now);
        bool overPanel = hoveringPanel();
        bool preview = overPanel && gtk_window_is_active(mainWindow);
        if (overPanel) mouse.hideArrow(false);
        if (preview != inPreview) {
            inPreview = preview;
            reset = true;
            clearKeycaps();
            activity.clear();
            if (preview) gtk_widget_set_opacity(GTK_WIDGET(window), 0.0);
        }
        if (preview) {
            mouse.drain();
            pendingButtons = pendingWheel = 0;
            padFrame.clear();
            nextRead = now + (padChanged ? frameInterval : std::max(frameInterval, idleRead));
            reset = false;
            return;
        }
        Sample s;
        if (!mouse.sample(s)) {
            mouse.hideArrow(false);
            nextRead = now + idleRead;
            if (!unavailableSince) {
                unavailableSince = now;
                clearKeycaps();
            }
            if (now - unavailableSince > 2000000)
                return fail(tr("无法获取指针位置，请在当前 Hyprland 或 X11 图形会话中启动。",
                               "Cannot locate the pointer. Launch from a Hyprland or X11 desktop."));
            return;
        }
        unavailableSince = 0;
        s.buttons |= std::exchange(pendingButtons, 0);
        s.wheel += std::exchange(pendingWheel, 0);
        if (now < menuUntil) s.avoid = 2;
        bool replace = hideArrow && mouse.replacingArrow() && !overPanel && !s.avoid && !(s.buttons & 2);
        bool full = (fullscreen || replace) && activity.isFullscreen(mouse, now, replace);
        replace = replace && !full && activity.overRegularWindow();
        if (!replace) mouse.hideArrow(false);
        const bool allowed = !blockedCaps && allowKeyboard(s, full) && !gamepad.inUse();
        const bool hasKeyboard = activity.hasKeyboard();
        const bool pulse = activity.keyboardPulse(now, allowed);
        if (hasKeyboard && !activity.hasKeyboard()) updatePanel();
        const bool changed = reset || pulse || pendingPulse || blockedCaps || capPending || !padFrame.empty() || s.buttons ||
                             s.x != previous.x || s.y != previous.y ||
                             s.buttons != previous.buttons || s.avoid != previous.avoid || s.wheel;
        if (!changed && now < nextDraw) {
            nextRead = std::min(nextDraw, now + std::max(frameInterval, idleRead));
            return;
        }
        GdkDisplay* display = gdk_display_get_default();
        auto* current = gdk_display_get_monitor_at_point(display, s.x, s.y);
        if (!current) {
            mouse.hideArrow(false);
            nextRead = now + idleRead;
            return;
        }
        frameInterval = displayInterval(gdk_monitor_get_refresh_rate(current));
        GdkRectangle rect;
        gdk_monitor_get_geometry(current, &rect);
        if (current != monitor || !gdk_rectangle_equal(&rect, &bounds)) {
            if (mouse.hypr()) gtk_layer_set_monitor(window, current);
            monitor = current;
            bounds = rect;
            lastLeft = lastTop = G_MININT;
            fitOverlay();
            reset = true;
        }
        previous = s;
        lastMove = now;
        if (changed || reset) activeUntil = now + coastTime;
        // Keep fractional frame deadlines without accumulating timer jitter.
        // Discard missed frames instead of issuing a burst of catch-up draws.
        const auto late = now - nextRead;
        nextRead = (late >= 0 && late < frameInterval / 4 ? nextRead : now) + frameInterval;
        nextDraw = 0;
        // Build a numeric JS literal independent of the system decimal locale.
        // A resize may reach WebKit one frame later than the GTK window.
        auto [panelWidth, panelHeight] = panelSize();
        // Re-send the current state while a button is held. JS owns the
        // inactivity timeout and can return to the original train or anchor.
        const auto& pad = padFrame.empty() ? gamepad.json : padFrame;
        char t[G_ASCII_DTOSTR_BUF_SIZE];
        g_ascii_dtostr(t, sizeof(t), double(now - startup) / 1000000);
        const auto caps = keyboardFrame(now, pulse, allowed && !reset && gtk_widget_get_opacity(GTK_WIDGET(window)) > 0);
        const bool native67 = activity.numbers.take();
        nextCapCheck = now + (activity.numbers.active(now) ? 16667 : idleRead);
        blockedCaps = false;
        if (caps == "null") capVisible = false;
        g_autofree char* args = g_strdup_printf(
            "[%s,%d,%d,%d,%d,%d,%d,%zu,%d,%d,%d,%d,%s,%s,%s,%d,%d,%s]", t, s.x - bounds.x, s.y - bounds.y,
            bounds.width, bounds.height, s.buttons, s.wheel, selected, size, reduced || systemReduced, reset,
            s.avoid, caps.c_str(), full ? "true" : "false", pad.c_str(), panelWidth, panelHeight,
            native67 ? "true" : "false");
        if (!padFrame.empty()) {
            if (padFrame == gamepad.json) padFrame.clear();
            else padFrame = gamepad.json;
        }
        reset = false;
        busy = true;
        phase = Frame;
        sampleCycle = cycle;
        invoke(web, R"JS(
            const args = JSON.parse(raw);
            args[7] = Fuwa.characters[args[7]].id;
            return drawSample(...args).join(',') +
                (extra === "1" && desktopCanHideArrow() ? "!" : "") +
                (desktopKeycapsVisible() ? "*" : "");
        )JS", args, replace ? "1" : "0", completed, this);
    }
    void create() {
        if (!testing && !mouse.available())
            return fail(tr("桌面跟随需要 Hyprland 原生 Wayland 或独立的 X11 会话。",
                           "Desktop tracking requires native Hyprland or an X11 session."));
        if (!testing && mouse.hypr() && !gtk_layer_is_supported())
            return fail(tr("此会话没有提供 Layer Shell。", "This session does not support Layer Shell."));
        auto* screen = gdk_screen_get_default();
        auto* visual = gdk_screen_get_rgba_visual(screen);
        if (!visual || (!mouse.hypr() && !testing && !gdk_screen_is_composited(screen)))
            return fail(tr("需要支持透明窗口的合成器。",
                           "A compositor with transparent window support is required."));
        window = GTK_WINDOW(testing ? gtk_offscreen_window_new() :
                            gtk_window_new(mouse.hypr() ? GTK_WINDOW_TOPLEVEL : GTK_WINDOW_POPUP));
        gtk_window_set_application(window, app);
        gtk_window_set_title(window, "NesoMochi Cursor");
        auto* widget = GTK_WIDGET(window);
        gtk_widget_set_visual(widget, visual);
        gtk_widget_set_app_paintable(widget, TRUE);
        gtk_widget_set_opacity(widget, 0.0);
        gtk_window_set_accept_focus(window, FALSE);
        gtk_window_set_focus_on_map(window, FALSE);
        gtk_window_set_decorated(window, FALSE);
        gtk_window_set_skip_pager_hint(window, TRUE);
        gtk_window_set_skip_taskbar_hint(window, TRUE);
        gtk_window_set_default_size(window, singleSize, singleSize);
        gtk_widget_set_size_request(widget, singleSize, singleSize);
        g_signal_connect(widget, "realize", G_CALLBACK(noInput), nullptr);
        g_signal_connect(widget, "map", G_CALLBACK(noInput), nullptr);
        g_signal_connect(widget, "unmap", G_CALLBACK(+[](GtkWidget*, Desktop* d) {
            d->mouse.hideArrow(false);
            if (!d->suspended()) d->clearKeycaps();
        }), this);
        g_signal_connect(widget, "size-allocate", G_CALLBACK(+[](GtkWidget* w, GtkAllocation*, gpointer) {
            noInput(w, nullptr);
        }), nullptr);
        if (!testing && mouse.hypr()) {
            gtk_layer_init_for_window(window);
            gtk_layer_set_namespace(window, "fuwa-cursor");
            // A monitor change recreates the Wayland layer surface. Pick the
            // initial output before mapping so the first WebKit frame stays valid.
            GdkDisplay* display = gdk_display_get_default();
            monitor = gdk_display_get_monitor(display, 0);
            if (monitor) {
                gtk_layer_set_monitor(window, monitor);
                gdk_monitor_get_geometry(monitor, &bounds);
            }
            gtk_layer_set_layer(window, GTK_LAYER_SHELL_LAYER_OVERLAY);
            gtk_layer_set_keyboard_mode(window, GTK_LAYER_SHELL_KEYBOARD_MODE_NONE);
            gtk_layer_set_exclusive_zone(window, -1);
            gtk_layer_set_anchor(window, GTK_LAYER_SHELL_EDGE_TOP, TRUE);
            gtk_layer_set_anchor(window, GTK_LAYER_SHELL_EDGE_LEFT, TRUE);
        } else if (!testing) {
            gtk_window_set_keep_above(window, TRUE);
            gtk_window_stick(window);
        }
        web = localPage(dir / "overlay.html");
        GdkRGBA clear{0, 0, 0, 0};
        webkit_web_view_set_background_color(web, &clear);
        gtk_widget_set_can_focus(GTK_WIDGET(web), FALSE);
        gtk_container_add(GTK_CONTAINER(window), GTK_WIDGET(web));
        g_signal_connect(web, "load-changed", G_CALLBACK(+[](WebKitWebView*, WebKitLoadEvent ev, Desktop* d) {
                             if (ev == WEBKIT_LOAD_FINISHED && !d->stop)
                                 d->evaluate(Init, "Fuwa.plush.init()?desktopChoices():'NO_WEBGL'");
                         }),
                         this);
        g_signal_connect(web, "load-failed",
                         G_CALLBACK(+[](WebKitWebView*, WebKitLoadEvent, const char*, GError* err,
                                        Desktop* d) -> gboolean {
                             d->fail(err->message);
                             return TRUE;
                         }),
                         this);
        g_signal_connect(web, "web-process-terminated",
                         G_CALLBACK(+[](WebKitWebView*, WebKitWebProcessTerminationReason, Desktop* d) {
                             d->fail(tr("本地 WebKit 进程已停止。", "The WebKit process stopped."));
                         }),
                         this);
        gtk_widget_show_all(widget);
        webkit_web_view_load_uri(web, pageUri(web));
        startup = g_get_monotonic_time();
        schedule();
    }
    int command(GApplicationCommandLine* line) {
        int argc;
        char** argv = g_application_command_line_get_arguments(line, &argc);
        std::vector<std::string> args(argv + 1, argv + argc);
        g_strfreev(argv);
        if (args.size() == 1) {
            const auto& arg = args.front();
            if (arg == "--status") {
                if (!window) {
                    g_application_command_line_print(line, "%s\n", tr("未运行", "stopped"));
                    return 3;
                }
                std::string mode = mouse.mode();
                if (paused) mode = tr("输入已停用", "input off");
                else if (mode == "motion-only") mode = tr("仅位置 (motion-only)", "motion-only");
                else if (mode == "buttons only") mode = tr("仅鼠标按键", "buttons only");
                else if (mode == "mouse + wheel") mode = tr("鼠标和滚轮", "mouse + wheel");
                g_application_command_line_print(
                    line, "%s | %s | %s | %s %d px | %s | %s | %s\n",
                    paused ? tr("已暂停", "paused") : tr("运行中", "running"),
                    mouse.hypr() ? "Hyprland" : "X11", loaded ? "3D" : tr("加载中", "loading"),
                    loaded ? characters[selected].id.c_str() : "-", size, mode.c_str(),
                    reduced || systemReduced ? tr("减少动态效果", "reduced motion") : tr("完整动画", "full motion"),
                    loaded ? characters[selected].name() : "-");
                return 0;
            }
            if (arg == "--quit" || arg == "--pause" || arg == "--resume") {
                if (!window) {
                    g_application_command_line_print(line, "%s\n", tr("未运行", "stopped"));
                    return 3;
                }
                if (arg == "--quit")
                    finish(0, "");
                else
                    pause(arg == "--pause");
                return 0;
            }
        }
        g_autoptr(JsonObject) patch = json_object_new();
        bool newOnly = onlyPosition, background = false;
        auto bad = [&] {
            g_application_command_line_printerr(line, "%s", help().c_str());
            return 64;
        };
        for (size_t i = 0; i < args.size(); ++i) {
            const auto& arg = args[i];
            if (testing && arg == "--self-test") continue;
            if (arg == "--language" && i + 1 < args.size()) {
                const auto& value = args[++i];
                if (std::find(std::begin(Language::codes), std::end(Language::codes), value) ==
                    std::end(Language::codes)) return bad();
                json_object_set_string_member(patch, "language", value.c_str());
            } else if (arg == "--character" && i + 1 < args.size()) {
                auto& id = args[++i];
                if (id.empty()) return bad();
                if (!characters.empty()) {
                    if (std::none_of(characters.begin(), characters.end(),
                                     [&](const Character& c) { return c.id == id; })) return bad();
                } else requested = id;
                json_object_set_string_member(patch, "character", id.c_str());
            } else if (arg == "--size" && i + 1 < args.size()) {
                auto& v = args[++i];
                int n;
                auto result = std::from_chars(v.data(), v.data() + v.size(), n);
                if (result.ec != std::errc{} || result.ptr != v.data() + v.size() || n < 44 || n > 240)
                    return bad();
                json_object_set_int_member(patch, "size", n);
            } else if (arg == "--reduced-motion" || arg == "--full-motion")
                json_object_set_boolean_member(patch, "reduced", arg == "--reduced-motion");
            else if (arg == "--background")
                background = true;
            else if (arg == "--motion-only")
                newOnly = true;
            else if (arg == "--mouse")
                newOnly = false;
            else return bad();
        }
        bool first = !window;
        bool changed = json_object_get_size(patch) != 0;
        const bool modeChanged = onlyPosition != newOnly;
        if (modeChanged && loaded && !suspended()) mouse.start(newOnly);
        onlyPosition = newOnly;
        if (first && json_object_has_member(patch, "language")) tr.load(patch);
        if (first || changed) queueChange(false, changed ? asJson(patch) : "");
        else if (modeChanged) updatePanel();
        if (first) create();
        if (!stop && !testing && !background && (first || args.empty())) openPanel();
        return code;
    }

  public:
    Desktop(bool test, std::string initial) : config(std::move(initial)), testing(test) {
        auto flags = G_APPLICATION_HANDLES_COMMAND_LINE;
        if (test) flags = GApplicationFlags(flags | G_APPLICATION_NON_UNIQUE);
        app = gtk_application_new("org.fuwacursor.Desktop", flags);
        gboolean animations = TRUE;
        g_object_get(gtk_settings_get_default(), "gtk-enable-animations", &animations, nullptr);
        systemReduced = !animations;
        g_signal_connect(gtk_settings_get_default(), "notify::gtk-enable-animations",
                         G_CALLBACK(+[](GtkSettings* s, GParamSpec*, Desktop* d) {
                             gboolean enabled = TRUE;
                             g_object_get(s, "gtk-enable-animations", &enabled, nullptr);
                             d->systemReduced = !enabled;
                         }), this);
        g_signal_connect(app, "command-line",
                         G_CALLBACK(+[](GApplication*, GApplicationCommandLine* line, Desktop* d) -> int {
                             return d->command(line);
                         }),
                         this);
    }
    int run(int argc, char** argv) {
        // One monotonic deadline for the desktop layer, with no fixed-rate
        // timer running during self-test, a blocked frame, or a pause.
        static GSourceFuncs source = {
            nullptr, nullptr,
            +[](GSource*, GSourceFunc callback, gpointer data) { return callback(data); },
            nullptr, nullptr, nullptr};
        timer = g_source_new(&source, sizeof(GSource));
        g_source_set_callback(timer, +[](gpointer data) -> gboolean {
            auto* d = static_cast<Desktop*>(data);
            d->tick();
            d->schedule();
            return G_SOURCE_CONTINUE;
        }, this, nullptr);
        g_source_attach(timer, nullptr);
        for (int sig : {SIGTERM, SIGINT})
            g_unix_signal_add(
                sig,
                +[](gpointer d) -> gboolean {
                    static_cast<Desktop*>(d)->finish(0, "");
                    return G_SOURCE_REMOVE;
                },
                this);
        int result = g_application_run(G_APPLICATION(app), argc, argv);
        g_source_destroy(timer);
        g_source_unref(timer);
        timer = nullptr;
        if (trayWatch) g_bus_unwatch_name(trayWatch);
        removeMenu();
        g_object_unref(app);
        return code ? code : result;
    }
};

int main(int argc, char** argv) {
    if (argc == 2 && !strcmp(argv[1], "--version")) {
        puts("NesoMochi Cursor 1.0.0-beta");
        return 0;
    }
    bool testing = argc == 2 && !strcmp(argv[1], "--self-test");
    std::string config = testing ? "" : readConfig();
    if (argc == 2 && !strcmp(argv[1], "--language")) {
        puts(tr("zh-CN", "en"));
        return 0;
    }
    if (argc == 2 && (!strcmp(argv[1], "--help") || !strcmp(argv[1], "-h"))) {
        fputs(help().c_str(), stdout);
        return 0;
    }
    // Keep WebGL 2, but use shared memory for this small overlay's final
    // presentation. DMA-BUF failed on both nested Wayland and software X11.
    // This only applies to this process and respects an explicit override.
    g_set_application_name("NesoMochi Cursor");
    g_setenv("WEBKIT_DISABLE_DMABUF_RENDERER", "1", FALSE);
    if (!gtk_init_check(nullptr, nullptr)) {
        fputs(tr("NesoMochi Cursor 需要图形会话。请在 Hyprland 或 X11 的终端中运行，SSH 可用 --hyprland "
                 "连接当前用户的唯一会话。\n",
                 "NesoMochi Cursor needs a graphical session. Start it from Hyprland or X11. "
                 "Over SSH, use --hyprland to connect to your only Hyprland session.\n"),
              stderr);
        return 1;
    }
    return Desktop(testing, std::move(config)).run(argc, argv);
}
