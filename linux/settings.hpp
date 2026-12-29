#pragma once
#include <algorithm>
#include <filesystem>
#include <fstream>
#include <string>
#include <json-glib/json-glib.h>
#include <webkit2/webkit2.h>

namespace fs = std::filesystem;
constexpr size_t settingsLimit = 65536;

// GLib uses the desktop's message locale, including LANGUAGE preference
// lists. Keep it separate from the app's override so "auto" is reversible.
struct Language {
    static constexpr const char* codes[] = {"auto", "zh-CN", "en"};
    std::string locale = g_get_language_names()[0];
    unsigned mode = 0;
    Language() {
        locale = locale.substr(0, locale.find_first_of(".@"));
        std::replace(locale.begin(), locale.end(), '_', '-');
        if (locale.empty() || locale == "C" || locale == "POSIX") locale = "en";
    }
    void load(JsonObject* settings) {
        auto* selected = json_object_get_string_member_with_default(settings, "language", "auto");
        mode = !strcmp(selected, codes[1]) ? 1 : !strcmp(selected, codes[2]) ? 2 : 0;
    }
    bool chinese() const {
        return mode == 1 || (!mode && !g_ascii_strncasecmp(locale.c_str(), "zh", 2));
    }
    const char* operator()(const char* zh, const char* en) const { return chinese() ? zh : en; }
};
static Language tr;

static JsonNode* objectFromJson(const char* text) {
    if (!text || strlen(text) > settingsLimit) return nullptr;
    auto* root = json_from_string(text, nullptr);
    if (root && !JSON_NODE_HOLDS_OBJECT(root)) {
        json_node_unref(root);
        return nullptr;
    }
    return root;
}

static std::string asJson(JsonObject* object) {
    g_autoptr(JsonNode) node = json_node_new(JSON_NODE_OBJECT);
    json_node_set_object(node, object);
    g_autofree char* text = json_to_string(node, FALSE);
    return text;
}

static fs::path configPath() {
    return fs::path(g_get_user_config_dir()) / "fuwa-cursor" / "settings.json";
}

static std::string readConfig() {
    std::ifstream input(configPath(), std::ios::binary);
    if (!input) return {};
    std::string raw(settingsLimit + 1, '\0');
    input.read(raw.data(), raw.size());
    raw.resize(input.gcount());
    if (raw.size() <= settingsLimit && raw.find('\0') == raw.npos) {
        g_autoptr(JsonNode) root = objectFromJson(raw.c_str());
        if (root) {
            tr.load(json_node_get_object(root));
            return raw;
        }
    }
    g_printerr("%s\n", tr("无法识别现有设置，将使用默认值。", "Cannot read settings. Using defaults."));
    return {};
}

static bool saveConfig(const std::string& normalized) {
    const auto path = configPath();
    bool ok = g_mkdir_with_parents(path.parent_path().c_str(), 0700) == 0 &&
              g_file_set_contents_full(path.c_str(), normalized.c_str(), normalized.size(),
                                       G_FILE_SET_CONTENTS_CONSISTENT, 0600, nullptr);
    if (!ok) g_printerr("%s\n", tr("无法保存设置，请检查配置目录的写入权限。",
                                   "Cannot save settings. Check the configuration directory permissions."));
    return ok;
}

// Native strings stay as data, including user-defined bindings and CLI input.
static void invoke(WebKitWebView* view, const char* function, const std::string& raw,
                   const std::string& extra, GAsyncReadyCallback done = nullptr, gpointer data = nullptr) {
    GVariantDict args;
    g_variant_dict_init(&args, nullptr);
    g_variant_dict_insert(&args, "raw", "s", raw.c_str());
    g_variant_dict_insert(&args, "extra", "s", extra.c_str());
    g_autoptr(GVariant) values = g_variant_ref_sink(g_variant_dict_end(&args));
    webkit_web_view_call_async_javascript_function(view, function, -1, values, nullptr, nullptr, nullptr,
                                                   done, data);
}

// Separate ephemeral contexts. The panel and placement editor use their own
// handlers. No page can spawn windows, load child frames or fetch remote data.
static WebKitWebView* localPage(const fs::path& path) {
    auto* context = webkit_web_context_new_ephemeral();
    auto* view = WEBKIT_WEB_VIEW(g_object_new(
        WEBKIT_TYPE_WEB_VIEW, "web-context", context, "default-content-security-policy",
        "default-src 'none'; base-uri 'none'; object-src 'none'; frame-src 'none';"
        " form-action 'none'; connect-src 'none'; script-src 'self';"
        " style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:", nullptr));
    g_object_unref(context);
    auto* settings = webkit_web_view_get_settings(view);
    webkit_settings_set_enable_webgl(settings, TRUE);
    webkit_settings_set_hardware_acceleration_policy(settings, WEBKIT_HARDWARE_ACCELERATION_POLICY_ALWAYS);
    webkit_settings_set_enable_developer_extras(settings, FALSE);
    webkit_settings_set_allow_file_access_from_file_urls(settings, FALSE);
    webkit_settings_set_allow_universal_access_from_file_urls(settings, FALSE);
    webkit_settings_set_javascript_can_open_windows_automatically(settings, FALSE);
    auto* uri = g_filename_to_uri(path.c_str(), nullptr, nullptr);
    g_object_set_data_full(G_OBJECT(view), "fuwa-uri", uri, g_free);
    g_signal_connect(view, "decide-policy", G_CALLBACK(+[](WebKitWebView*, WebKitPolicyDecision* decision,
                                                   WebKitPolicyDecisionType type, const char* uri) -> gboolean {
        if (type == WEBKIT_POLICY_DECISION_TYPE_RESPONSE) return FALSE;
        if (type == WEBKIT_POLICY_DECISION_TYPE_NAVIGATION_ACTION) {
            auto* action = webkit_navigation_policy_decision_get_navigation_action(
                WEBKIT_NAVIGATION_POLICY_DECISION(decision));
            const char* destination = webkit_uri_request_get_uri(webkit_navigation_action_get_request(action));
            if (!g_strcmp0(destination, uri)) return FALSE;
        }
        webkit_policy_decision_ignore(decision);
        return TRUE;
    }), uri);
    g_signal_connect(view, "permission-request",
                     G_CALLBACK(+[](WebKitWebView*, WebKitPermissionRequest* request, gpointer) -> gboolean {
                         webkit_permission_request_deny(request);
                         return TRUE;
                     }), nullptr);
    return view;
}

static const char* pageUri(WebKitWebView* view) {
    return static_cast<const char*>(g_object_get_data(G_OBJECT(view), "fuwa-uri"));
}
