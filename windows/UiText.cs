using System;
using System.Globalization;

namespace Fuwa {
    static class UiText {
        // Keep the original Windows display language for "auto", even if
        // the user overrides the language in this app and switches back.
        public static readonly string SystemLocale=CultureInfo.CurrentUICulture.Name;
        public static bool Chinese {get; private set;}=IsChinese("auto",SystemLocale);
        public static bool IsChinese(string preference,string locale) {
            return preference=="zh-CN" || (preference!="en" && locale.StartsWith("zh",StringComparison.OrdinalIgnoreCase));
        }
        public static void UseLanguage(string preference) {
            Chinese=IsChinese(preference,SystemLocale);
        }
        public static string L(string zh,string en) => Chinese?zh:en;
        public static string CharacterName(string[] row) => L(row[1],row[2]);
    }
}
