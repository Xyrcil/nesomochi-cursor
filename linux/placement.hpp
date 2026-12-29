#pragma once
#include "settings.hpp"
#include <gtk-layer-shell.h>
#include <cmath>
#include <functional>
#include <utility>

// A short-lived, interactive page. The regular desktop overlay stays
// click-through throughout, even if the editor fails to load or crashes.
class Placement {
    using Done = std::function<void(const char*, std::string)>;
    GtkWindow* window = nullptr;
    WebKitWebView* view = nullptr;
    std::string target, input;
    Done done;
    guint timeout = 0;
    bool ready = false;

    void end(const char* result, std::string patch = {}) {
        if (!window) return;
        auto* widget = GTK_WIDGET(std::exchange(window, nullptr));
        view = nullptr;
        ready = false;
        if (timeout) g_source_remove(std::exchange(timeout, 0));
        if (!gtk_widget_in_destruction(widget)) gtk_widget_destroy(widget);
        auto callback = std::move(done);
        callback(result, std::move(patch));
    }
    static bool coordinate(JsonObject* request, const char* name, double& out) {
        auto* v = json_object_get_member(request, name);
        if (!v || (json_node_get_value_type(v) != G_TYPE_DOUBLE &&
                   json_node_get_value_type(v) != G_TYPE_INT64)) return false;
        out = json_node_get_double(v);
        return std::isfinite(out) && out >= 0 && out <= 1;
    }
    void message(WebKitUserContentManager* source, JSCValue* value) {
        if (!ready || !view || webkit_web_view_get_user_content_manager(view) != source ||
            g_strcmp0(webkit_web_view_get_uri(view), pageUri(view)) || !jsc_value_is_string(value)) return;
        g_autofree char* text = jsc_value_to_string(value);
        g_autoptr(JsonNode) node = objectFromJson(text);
        if (!node) return end("error");
        auto* request = json_node_get_object(node);
        auto* type = json_object_get_string_member_with_default(request, "type", "");
        if (!strcmp(type, "cancel")) return cancel();
        double x, y;
        if (strcmp(type, "placed") || target != json_object_get_string_member_with_default(request, "target", "") ||
            !coordinate(request, "x", x) || !coordinate(request, "y", y)) return end("error");
        g_autoptr(JsonObject) patch = json_object_new();
        auto* point = json_object_new();
        json_object_set_double_member(point, "x", x);
        json_object_set_double_member(point, "y", y);
        if (target == "pet") {
            json_object_set_boolean_member(patch, "game", false);
            json_object_set_boolean_member(patch, "follow", false);
        } else json_object_set_boolean_member(point, "fixed", true);
        json_object_set_object_member(patch, (target + "Placement").c_str(), point);
        end("saved", asJson(patch));
    }
    void initialize() {
        if (ready || g_strcmp0(webkit_web_view_get_uri(view), pageUri(view))) return end("error");
        invoke(view, R"JS(
            const [target, language] = extra.split(",");
            return desktopEditStart(JSON.parse(raw), target, language);
        )JS", input, target + tr(",zh-CN", ",en"), +[](GObject* obj, GAsyncResult* result, gpointer data) {
            auto* e = static_cast<Placement*>(data);
            g_autoptr(GError) error = nullptr;
            g_autoptr(JSCValue) started = webkit_web_view_call_async_javascript_function_finish(
                WEBKIT_WEB_VIEW(obj), result, &error);
            if (e->view != WEBKIT_WEB_VIEW(obj)) return;
            if (!started || !jsc_value_is_boolean(started) || !jsc_value_to_boolean(started))
                return e->end("error");
            auto* widget = GTK_WIDGET(e->window);
            auto* native = gtk_widget_get_window(widget);
            if (!native || !gtk_widget_get_mapped(widget)) return e->end("error");
            g_source_remove(std::exchange(e->timeout, 0));
            e->ready = true;
            gtk_widget_set_opacity(widget, 1);
            gdk_window_set_pass_through(native, FALSE);
            if (!gtk_layer_is_layer_window(e->window)) gtk_window_present(e->window);
            gtk_widget_grab_focus(GTK_WIDGET(e->view));
        }, this);
    }

  public:
    bool active() const { return window != nullptr; }
    void cancel() { end("cancel"); }
    static bool supported(bool wayland) {
        return wayland ? gtk_layer_is_supported() && gtk_layer_get_protocol_version() >= 4
                       : gdk_screen_is_composited(gdk_screen_get_default());
    }
    void open(GtkApplication* app, GdkMonitor* screen, bool wayland, const fs::path& page,
              std::string selected, const std::string& config, Done callback) {
        target = std::move(selected);
        input = config;
        done = std::move(callback);
        window = GTK_WINDOW(gtk_window_new(GTK_WINDOW_TOPLEVEL));
        auto* widget = GTK_WIDGET(window);
        gtk_window_set_application(window, app);
        gtk_window_set_title(window, tr("在桌面上调整", "Position on desktop"));
        gtk_window_set_decorated(window, FALSE);
        gtk_window_set_focus_on_map(window, FALSE);
        gtk_window_set_skip_taskbar_hint(window, TRUE);
        gtk_window_set_skip_pager_hint(window, TRUE);
        gtk_widget_set_visual(widget, gdk_screen_get_rgba_visual(gdk_screen_get_default()));
        gtk_widget_set_app_paintable(widget, TRUE);
        gtk_widget_set_opacity(widget, 0);
        GdkRectangle rect;
        gdk_monitor_get_geometry(screen, &rect);
        gtk_window_set_default_size(window, rect.width, rect.height);
        if (wayland) {
            gtk_layer_init_for_window(window);
            gtk_layer_set_namespace(window, "nesomochi-position");
            gtk_layer_set_layer(window, GTK_LAYER_SHELL_LAYER_OVERLAY);
            gtk_layer_set_monitor(window, screen);
            gtk_layer_set_exclusive_zone(window, -1);
            gtk_layer_set_keyboard_mode(window, GTK_LAYER_SHELL_KEYBOARD_MODE_ON_DEMAND);
            for (auto edge : {GTK_LAYER_SHELL_EDGE_LEFT, GTK_LAYER_SHELL_EDGE_TOP,
                              GTK_LAYER_SHELL_EDGE_RIGHT, GTK_LAYER_SHELL_EDGE_BOTTOM})
                gtk_layer_set_anchor(window, edge, TRUE);
        } else {
            gtk_window_move(window, rect.x, rect.y);
            gtk_window_set_keep_above(window, TRUE);
            gtk_window_fullscreen(window);
        }
        view = localPage(page);
        GdkRGBA clear{};
        webkit_web_view_set_background_color(view, &clear);
        gtk_container_add(GTK_CONTAINER(widget), GTK_WIDGET(view));
        auto* manager = webkit_web_view_get_user_content_manager(view);
        g_signal_connect(manager, "script-message-received::fuwa",
            G_CALLBACK(+[](WebKitUserContentManager* m, WebKitJavascriptResult* result, Placement* e) {
                e->message(m, webkit_javascript_result_get_js_value(result));
            }), this);
        if (!webkit_user_content_manager_register_script_message_handler(manager, "fuwa")) return end("error");
        g_signal_connect(view, "load-changed", G_CALLBACK(+[](WebKitWebView* page, WebKitLoadEvent ev, Placement* e) {
            if (e->view == page && ev == WEBKIT_LOAD_FINISHED) e->initialize();
        }), this);
        g_signal_connect(view, "load-failed", G_CALLBACK(+[](WebKitWebView* page, WebKitLoadEvent,
                          const char*, GError*, Placement* e) -> gboolean {
            if (e->view == page) e->end("error");
            return TRUE;
        }), this);
        g_signal_connect(view, "web-process-terminated",
            G_CALLBACK(+[](WebKitWebView* page, WebKitWebProcessTerminationReason, Placement* e) {
                if (e->view == page) e->end("error");
            }), this);
        g_signal_connect(widget, "destroy", G_CALLBACK(+[](GtkWidget* w, Placement* e) {
            if (e->window == GTK_WINDOW(w)) e->cancel();
        }), this);
        g_signal_connect(widget, "focus-out-event",
            G_CALLBACK(+[](GtkWidget* w, GdkEventFocus*, Placement* e) -> gboolean {
                // Presenting WebKit on X11 can emit a focus-out/focus-in
                // pair in one dispatch. Check the settled toplevel instead.
                if (e->ready) g_idle_add_full(G_PRIORITY_DEFAULT_IDLE, +[](gpointer data) -> gboolean {
                    auto* w = GTK_WIDGET(data);
                    if (gtk_widget_get_mapped(w) && !gtk_window_is_active(GTK_WINDOW(w))) gtk_widget_destroy(w);
                    return G_SOURCE_REMOVE;
                }, g_object_ref(w), g_object_unref);
                return FALSE;
            }), this);
        g_signal_connect(widget, "key-press-event",
            G_CALLBACK(+[](GtkWidget*, GdkEventKey* ev, Placement* e) -> gboolean {
                if (ev->keyval != GDK_KEY_Escape) return FALSE;
                e->cancel();
                return TRUE;
            }), this);
        g_signal_connect_object(gdk_screen_get_default(), "monitors-changed",
                                G_CALLBACK(gtk_widget_destroy), widget, G_CONNECT_SWAPPED);
        g_signal_connect_object(screen, "notify::geometry", G_CALLBACK(gtk_widget_destroy), widget,
                                G_CONNECT_SWAPPED);
        timeout = g_timeout_add_seconds(15, +[](gpointer data) -> gboolean {
            auto* e = static_cast<Placement*>(data);
            e->timeout = 0;
            e->end("error");
            return G_SOURCE_REMOVE;
        }, this);
        // Neither a slow WebKit launch nor a failed load can leave an
        // invisible surface intercepting the user's clicks.
        gtk_widget_show_all(widget);
        gdk_window_set_pass_through(gtk_widget_get_window(widget), TRUE);
        webkit_web_view_load_uri(view, pageUri(view));
    }
};
