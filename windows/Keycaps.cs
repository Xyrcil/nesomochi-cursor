using System;
using System.Text;
using static Fuwa.UiText;

namespace Fuwa {
    // Follow Fuwa.keyboard.keys. The two extra physical switches fold onto
    // existing keycaps, even when both Windows keys or both Enters are held.
    sealed class Keycaps {
        static readonly string[] codes=(
            "Escape Digit1 Digit2 Digit3 Digit4 Digit5 Digit6 Digit7 Digit8 Digit9 Digit0 Minus Equal Backspace "+
            "Tab KeyQ KeyW KeyE KeyR KeyT KeyY KeyU KeyI KeyO KeyP BracketLeft BracketRight Backslash "+
            "CapsLock KeyA KeyS KeyD KeyF KeyG KeyH KeyJ KeyK KeyL Semicolon Quote Enter "+
            "ShiftLeft KeyZ KeyX KeyC KeyV KeyB KeyN KeyM Comma Period Slash ShiftRight ArrowUp "+
            "ControlLeft MetaLeft AltLeft Space AltRight ControlRight ArrowLeft ArrowDown ArrowRight").Split(' ');
        internal static readonly ushort[] Positions={
            0x01,0x02,0x03,0x04,0x05,0x06,0x07,0x08,0x09,0x0a,0x0b,0x0c,0x0d,0x0e,
            0x0f,0x10,0x11,0x12,0x13,0x14,0x15,0x16,0x17,0x18,0x19,0x1a,0x1b,0x2b,
            0x3a,0x1e,0x1f,0x20,0x21,0x22,0x23,0x24,0x25,0x26,0x27,0x28,0x1c,
            0x2a,0x2c,0x2d,0x2e,0x2f,0x30,0x31,0x32,0x33,0x34,0x35,0x36,0xe048,
            0x1d,0xe05b,0x38,0x39,0xe038,0xe01d,0xe04b,0xe050,0xe04d,
            0xe05c,0xe01c // Right Windows, numeric keypad Enter.
        };

        // Only visibility, pending anonymous activity and "any key held"
        // survive a frame. No key state, character or event list is retained.
        bool visible, pending;
        public bool Held {get;private set;}
        public bool Reset() {
            bool clear=visible || pending || Held;
            visible=pending=Held=false;
            return clear;
        }
        public void Shown(bool value) {
            visible=value;
            if(!visible)Held=false;
        }
        public string Frame(bool allowed,bool pulse,Func<string> sample) {
            if(!allowed) {Reset();return "null";}
            if(!visible) {
                pending=pulse;
                return pulse?"true":"null";
            }
            if(!pulse && !pending && !Held)return "[]";
            pending=false;
            string keys=sample();
            // A tap can finish entirely between frames. Do not invent a key
            // for it, and do not turn a known release into a second tap.
            bool missed=pulse && !Held && keys=="[]";
            Held=keys!="[]" && keys!="null";
            return missed?"true":keys;
        }
        public static string Snapshot(Func<int,bool> down) {
            StringBuilder keys=null;
            for(int i=0;i<codes.Length;i++) {
                if(!down(i) && !(codes[i]=="MetaLeft" && down(codes.Length)) &&
                    !(codes[i]=="Enter" && down(codes.Length+1)))continue;
                if(keys==null)keys=new StringBuilder("[");
                else keys.Append(',');
                keys.Append('"').Append(codes[i]).Append('"');
            }
            return keys==null?"[]":keys.Append(']').ToString();
        }
        public static void Check(string[] layout) {
            void Require(bool ok) {
                if(!ok)throw new InvalidOperationException(L("键帽映射检查失败。","Keycap mapping check failed."));
            }
            Require(layout!=null && layout.Length+2==Positions.Length && layout.Length==codes.Length);
            for(int i=0;i<codes.Length;i++)Require(layout[i]==codes[i]);
            string pair="[\"Enter\",\"MetaLeft\"]";
            Require(Snapshot(i=>Positions[i]==0xe05c || Positions[i]==0xe01c)==pair);
            Require(Snapshot(i=>Positions[i]==0xe05c || Positions[i]==0xe05b ||
                Positions[i]==0x1c || Positions[i]==0xe01c)==pair);
            var deck=new Keycaps();
            string Unavailable() {throw new InvalidOperationException(L("键帽未显示时请求了按键状态。","Requested key state while the keyboard was hidden."));}
            string Chord()=>Snapshot(i=>Positions[i]==0x1e || Positions[i]==0x19 || Positions[i]==0xe048);
            string chord="[\"KeyP\",\"KeyA\",\"ArrowUp\"]";
            Require(deck.Frame(false,true,Unavailable)=="null");
            Require(deck.Frame(true,true,Unavailable)=="true");
            deck.Shown(true);
            Require(deck.Frame(true,false,Chord)==chord && deck.Held);
            Require(deck.Frame(true,false,Chord)==chord);
            Require(deck.Frame(true,true,()=>Snapshot(i=>false))=="[]" && !deck.Held);
            Require(deck.Frame(true,true,()=>Snapshot(i=>false))=="true" && !deck.Held);
            Require(deck.Frame(true,false,Unavailable)=="[]");
            Require(deck.Frame(true,true,Chord)==chord && deck.Reset());
            Require(deck.Frame(true,false,Unavailable)=="null" && !deck.Held);
        }
    }
}
