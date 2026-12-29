using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using System.Web.Script.Serialization;
using static Fuwa.UiText;

namespace Fuwa {
    sealed class Options {
        public readonly bool Test, Software, Background;
        public readonly Dictionary<string,object> Patch=new Dictionary<string,object>();
        public Options(string[] args) {
            for(int i=0;i<args.Length;i++) {
                string Value() {
                    if(i+1>=args.Length) throw new ArgumentException(args[i]+L(" 缺少参数。"," requires a value."));
                    return args[++i];
                }
                switch(args[i]) {
                    case "--self-test": Test=true; break;
                    case "--software": Software=true; break;
                    case "--background": Background=true; break;
                    case "--character": Patch["character"]=Value(); break;
                    case "--size":
                        int n;
                        if(!int.TryParse(Value(),out n)||n<44||n>240)
                            throw new ArgumentException(L("--size 需要 44 到 240 之间的整数。","Use an integer from 44 to 240 for --size."));
                        Patch["size"]=n; break;
                    case "--reduced-motion": Patch["reduced"]=true; break;
                    case "--full-motion": Patch["reduced"]=false; break;
                    default: throw new ArgumentException(L("未知启动参数 ","Unknown option ")+args[i]);
                }
            }
        }
    }

    // JavaScript owns defaults and normalization, including the nested bindings.
    // Retain the normalized JSON whole and expose only native-facing values.
    sealed class Settings {
        public static readonly JavaScriptSerializer Json=new JavaScriptSerializer {MaxJsonLength=131072,RecursionLimit=20};
        public static readonly string Home=Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"FuwaCursor");
        static readonly string file=Path.Combine(Home,"settings.json");
        public readonly string Raw, Character, CharacterJson, Language, Device;
        public readonly int Size, Fps;
        public readonly bool Reduced, Typing, Keycaps, Fullscreen, Game, TrainActive, DetectPad, Follow, HideOverText;
        // An explicit device preview takes precedence over automatic detection.
        // The keyboard preview never grants permission to observe typing.
        public bool WatchPad => Game ? Device!="keyboard" : DetectPad;
        public bool WatchTyping => Typing && (!Game || Device=="keyboard");
        public bool WatchKeycaps => WatchTyping && Keycaps;
        public static string Argument(object obj) {
            // Never concatenate a file or web message directly into a script.
            return Json.Serialize(obj).Replace("\u2028","\\u2028").Replace("\u2029","\\u2029");
        }
        public static Dictionary<string,object> Object(string raw) {
            var result=Json.DeserializeObject(raw) as Dictionary<string,object>;
            if(result==null)throw new InvalidDataException(L("设置需要 JSON 对象。","Settings must be a JSON object."));
            return result;
        }
        public Settings(string raw,string[][] choices) {
            var data=Object(raw);
            T Get<T>(string key) {
                object value;
                if(data.TryGetValue(key,out value)&&value is T typed)return typed;
                throw new InvalidDataException(L("设置项无效 ","Invalid setting ")+key);
            }
            Language=Get<string>("language");
            Character=Get<string>("character");
            Size=Get<int>("size");
            Fps=Get<int>("fps");
            if(Fps!=0 && Fps!=30 && Fps!=60 && Fps!=90 && Fps!=120 && Fps!=144 && Fps!=165 && Fps!=240)
                throw new InvalidDataException(L("帧率设置无效。","Invalid frame rate setting."));
            if(!Array.Exists(choices,c=>c[0]==Character)||Size<44||Size>240)
                throw new InvalidDataException(L("角色或尺寸无效。","Choose a valid character and size."));
            Reduced=Get<bool>("reduced");
            Typing=Get<bool>("typing");
            Keycaps=Get<bool>("keycaps");
            HideOverText=Get<string>("avoid")=="hide";
            Fullscreen=Get<bool>("fullscreen");
            Game=Get<bool>("game");
            Device=Get<string>("device");
            DetectPad=Get<bool>("detectPad");
            // Member order and spacing remain in Raw for the shared renderer.
            Follow=Get<bool>("follow");
            TrainActive=Get<bool>("train") && Follow && !Game;
            CharacterJson=Argument(Character);
            Raw=raw;
        }
        public static string Read() {
            if(!File.Exists(file))return null;
            if(new FileInfo(file).Length>Json.MaxJsonLength)throw new InvalidDataException(L("设置文件过大。","The settings file is too large."));
            var raw=File.ReadAllText(file,Encoding.UTF8);
            var data=Object(raw);
            if(data.TryGetValue("language",out var preference))UseLanguage(preference as string);
            return raw;
        }
        public void Write() {
            Directory.CreateDirectory(Home);
            var tmp=Path.Combine(Home,Path.GetRandomFileName());
            try {
                File.WriteAllText(tmp,Raw,new UTF8Encoding(false));
                if(File.Exists(file))File.Replace(tmp,file,null);
                else File.Move(tmp,file);
            } finally {
                if(File.Exists(tmp))File.Delete(tmp);
            }
        }
    }
}
